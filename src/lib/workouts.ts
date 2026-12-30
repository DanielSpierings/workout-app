import { db, getSettings, uid } from '../db';
import type { Exercise, ExercisePlan, Template, TemplateExercise, Workout, WorkoutExercise, WorkoutSet } from '../types';
import { warmupCount, warmupSet } from './training';
import { plannedRpe } from './plan';
import { suggestProgression } from './progression';
import { exerciseSessions, isWorkingSet, type ExerciseSession } from './stats';

export async function getActiveWorkout(): Promise<Workout | undefined> {
  return db.workouts.filter((w) => !w.endedAt).first();
}

async function finishedWorkouts(): Promise<Workout[]> {
  return db.workouts.filter((w) => !!w.endedAt).toArray();
}

/**
 * Geschiedenis van een oefening voor de progressie. Binnen een template heeft elke oefening
 * een eigen geheugen: de leg press in Full Body #1 (andere RPE of reps) telt niet mee voor
 * die in Full Body #2. Zonder template telt alle geschiedenis.
 * `elsewhere` is de laatste sessie buiten deze template, als startpunt voor de eerste keer.
 */
export function historyFor(
  workouts: Workout[],
  exerciseId: string,
  templateId?: string,
): { sessions: ExerciseSession[]; elsewhere?: ExerciseSession & { workoutName: string } } {
  const all = exerciseSessions(workouts, exerciseId);
  if (!templateId) return { sessions: all };
  const inTemplate = new Set(workouts.filter((w) => w.templateId === templateId).map((w) => w.id));
  const sessions = all.filter((s) => inTemplate.has(s.workoutId));
  if (sessions.length || !all.length) return { sessions };
  const last = all[all.length - 1];
  const workoutName = workouts.find((w) => w.id === last.workoutId)?.name ?? 'een andere workout';
  return { sessions, elsewhere: { ...last, workoutName } };
}

/**
 * Bouwt een oefenblok met sets die al zijn ingevuld volgens de progressie-engine.
 * Met `hold` kiest de engine voor vasthouden in plaats van verhogen.
 * Met `templateId` kijkt de engine alleen naar eerdere keren in diezelfde template.
 */
export async function buildExercise(
  exercise: Exercise,
  plan?: ExercisePlan,
  history?: Workout[],
  hold = false,
  templateId?: string,
): Promise<WorkoutExercise> {
  // Hooguit één automatische opwarmset; die rekent mee zodra het werkgewicht bekend is.
  const withPlan = (block: WorkoutExercise): WorkoutExercise => {
    const working = block.sets.filter((x) => x.type !== 'warmup');
    const bodyweight = exercise.equipment === 'bodyweight' && !working.some((x) => (x.weight ?? 0) > 0);
    const warmups = warmupCount(exercise, plan) && !bodyweight ? [warmupSet(working[0]?.weight ?? null, exercise)] : [];
    return { ...block, ...(plan ? { plan: { ...plan } } : {}), sets: [...warmups, ...working] };
  };
  const settings = await getSettings();
  const { sessions, elsewhere } = historyFor(history ?? (await finishedWorkouts()), exercise.id, templateId);
  const last = sessions[sessions.length - 1] ?? elsewhere;
  const repMin = plan?.repMin ?? exercise.repMin;
  const repMax = plan?.repMax ?? exercise.repMax;

  if (!settings.progressionEnabled) {
    const sets: WorkoutSet[] = last
      ? last.sets.map((s) => ({ weight: s.weight, reps: s.reps, type: s.type, done: false }))
      : Array.from({ length: plan?.sets ?? 3 }, () => ({ weight: null, reps: null, type: 'normal', done: false }));
    return withPlan({ exerciseId: exercise.id, sets });
  }

  // Eerste keer in deze template, maar wel eerder gedaan in een andere: begin op dat gewicht
  // aan de ondergrens van dit bereik. Herhalingen en RPE van daar tellen hier niet mee.
  if (!sessions.length && elsewhere && elsewhere.topWeight > 0) {
    const weight = elsewhere.topWeight;
    const target = { weight, reps: repMin };
    const kgText = `${Number(weight.toFixed(2)).toString().replace('.', ',')} kg`;
    const explanation =
      `Eerste keer in deze template. Startgewicht uit ${elsewhere.workoutName} (${kgText}); ` +
      `begin op ${repMin} herhalingen en pas het gewicht aan als dat niet past bij de doel-RPE hier. ` +
      `Vanaf nu bouwt deze oefening hier een eigen geschiedenis op.`;
    return withPlan({
      exerciseId: exercise.id,
      suggestion: `first|${explanation}|${targetSummary([target], repMin, repMax)}`,
      target,
      sets: Array.from({ length: plan?.sets ?? Math.max(elsewhere.sets.length, 1) }, () => ({ weight, reps: repMin, type: 'normal' as const, done: false })),
    });
  }

  const s = suggestProgression(exercise, sessions, {
    targetRir: settings.targetRir,
    sets: plan?.sets,
    repMin: plan?.repMin,
    repMax: plan?.repMax,
    plannedRpe: plannedRpe(plan),
    hold,
  });
  return withPlan({
    exerciseId: exercise.id,
    suggestion: `${s.action}|${s.explanation}|${targetSummary(s.targets, repMin, repMax)}`,
    ...(s.targets[0] ? { target: { ...s.targets[0] } } : {}),
    ...(hold ? { held: true } : {}),
    sets: s.targets.map((t) => ({ weight: t.weight, reps: t.reps, type: 'normal', done: false })),
  });
}

export interface Advice {
  key: string;
  /** Leeg voor een workout zonder template. */
  template?: string;
  action: string;
  explanation: string;
  summary: string;
}

/** Het advies zoals je het bij de volgende workout krijgt: per template, want elke template heeft een eigen geheugen. */
export async function nextAdvice(exerciseId: string): Promise<Advice[]> {
  const exercise = await db.exercises.get(exerciseId);
  if (!exercise) return [];
  const history = await finishedWorkouts();
  const plans: { template?: Template; plan?: TemplateExercise }[] = [];
  for (const template of await db.templates.orderBy('name').toArray()) {
    const plan = template.exercises.find((e) => e.exerciseId === exerciseId);
    if (plan) plans.push({ template, plan });
  }
  if (!plans.length) plans.push({});
  const out: Advice[] = [];
  for (const { template, plan } of plans) {
    const block = await buildExercise(exercise, plan, history, false, template?.id);
    const [action, explanation, summary] = block.suggestion?.split('|') ?? [];
    if (action) out.push({ key: template?.id ?? '', template: template?.name, action, explanation, summary });
  }
  return out;
}

/** Korte samenvatting van het advies, bv. "82,5 kg × 7" of "100 kg × 9/8/8". */
export function targetSummary(targets: { weight: number | null; reps: number }[], repMin: number, repMax: number): string {
  const first = targets[0];
  if (!first) return '';
  const reps = [...new Set(targets.map((t) => t.reps))].length === 1 ? String(first.reps) : targets.map((t) => t.reps).join('/');
  if (first.weight == null) return `${repMin}–${repMax} herhalingen`;
  const w = Number(first.weight.toFixed(2)).toString().replace('.', ',');
  return first.weight > 0 ? `${w} kg × ${reps}` : `${reps} herhalingen`;
}

export interface WorkoutPlan {
  name: string;
  templateId?: string;
  exercises: TemplateExercise[];
}

export async function startWorkout(template?: Template): Promise<Workout> {
  return startPlan(template ? { name: template.name, templateId: template.id, exercises: template.exercises } : undefined);
}

export async function startPlan(plan?: WorkoutPlan): Promise<Workout> {
  const active = await getActiveWorkout();
  if (active) return active;
  const history = await finishedWorkouts();
  const exercises: WorkoutExercise[] = [];
  for (const te of plan?.exercises ?? []) {
    const ex = await db.exercises.get(te.exerciseId);
    if (ex) exercises.push(await buildExercise(ex, te, history, false, plan?.templateId));
  }
  const w: Workout = {
    id: uid(),
    name: plan?.name ?? workoutNameForNow(),
    templateId: plan?.templateId,
    startedAt: Date.now(),
    exercises,
    source: 'app',
  };
  await db.workouts.add(w);
  return w;
}

/** Start een nieuwe workout met dezelfde oefeningen als een eerdere workout. */
export function repeatWorkout(prev: Workout): Promise<Workout> {
  return startPlan({
    name: prev.name,
    templateId: prev.templateId,
    exercises: prev.exercises.map((e) => ({ ...e.plan, exerciseId: e.exerciseId, sets: Math.max(e.sets.filter(isWorkingSet).length, 1) })),
  });
}

function workoutNameForNow(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Ochtendworkout' : h < 18 ? 'Middagworkout' : 'Avondworkout';
}

const FORGOTTEN_MS = 60 * 60_000;

/** Eindtijd: nu, tenzij je langer dan een uur geleden je laatste set afvinkte. Dan was je vergeten af te ronden. */
export function endTime(w: Workout, now = Date.now()): number {
  const last = Math.max(0, ...w.exercises.flatMap((e) => e.sets.map((s) => (s.done && s.doneAt) || 0)));
  return last > w.startedAt && now - last > FORGOTTEN_MS ? last : now;
}

/** Afgeronde versie: niet-afgevinkte sets vallen weg, lege oefeningen ook. Null als er niets overblijft. */
export function closeWorkout(w: Workout, now = Date.now()): Workout | null {
  const exercises = w.exercises
    .map((e) => ({
      ...e,
      ...(e.plan ? {} : { plannedSets: e.sets.filter((s) => s.type !== 'warmup').length }),
      sets: e.sets.filter((s) => s.done && ((s.reps ?? 0) > 0 || (s.weight ?? 0) > 0)),
    }))
    .filter((e) => e.sets.length);
  return exercises.length ? { ...w, exercises, endedAt: endTime(w, now) } : null;
}

export async function finishWorkout(w: Workout): Promise<Workout | null> {
  const done = closeWorkout(w);
  if (done) await db.workouts.put(done);
  else await db.workouts.delete(w.id);
  return done;
}

/** Controleert een achteraf gewijzigde workout; lege oefeningen vallen weg. */
export function correctWorkout(w: Workout, byId: Map<string, Exercise>, now = Date.now()): { workout: Workout } | { error: string } {
  const exercises = w.exercises.filter((e) => e.sets.length);
  if (!exercises.length) return { error: 'Er zijn geen sets over. Verwijder dan de hele workout.' };
  const noWeight = (e: WorkoutExercise) => !['bodyweight', 'other'].includes(byId.get(e.exerciseId)?.equipment ?? '');
  for (const e of exercises) {
    if (e.sets.some((s) => !((s.reps ?? 0) > 0) || (s.weight == null && noWeight(e)))) {
      return { error: `Vul bij ${byId.get(e.exerciseId)?.name ?? 'elke oefening'} overal gewicht en herhalingen in, of verwijder de set.` };
    }
  }
  if (w.startedAt > now) return { error: 'De begintijd ligt in de toekomst.' };
  if (!w.endedAt || w.endedAt <= w.startedAt) return { error: 'Vul een duur in van minstens 1 minuut.' };
  return {
    workout: {
      ...w,
      name: w.name.trim() || 'Workout',
      notes: w.notes?.trim() || undefined,
      exercises: exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, weight: s.weight ?? 0 })) })),
    },
  };
}

const byName = (a: Template, b: Template) => a.name.localeCompare(b.name, 'nl', { numeric: true });

/** Templates van een programma op volgorde van naam (Full Body #1, #2, #3). */
export const inOrder = (list: Template[]): Template[] => [...list].sort(byName);

const ROTATION_MS = 28 * 86_400_000;

/**
 * De template die aan de beurt is. In een programma is dat de volgende na de laatste die je deed;
 * bij losse templates degene die je het langst geleden deed, uit wat je de laatste vier weken gebruikte.
 */
export function nextTemplate(templates: Template[], workouts: Workout[], now = Date.now()): Template | undefined {
  const byId = new Map(templates.map((t) => [t.id, t]));
  const done = workouts.filter((w) => w.endedAt && w.templateId && byId.has(w.templateId)).sort((a, b) => b.startedAt - a.startedAt);
  if (!done.length) {
    const program = inOrder(templates).find((t) => t.program)?.program;
    return inOrder(program ? templates.filter((t) => t.program === program) : templates)[0];
  }
  const last = byId.get(done[0].templateId!)!;
  if (last.program) {
    const list = inOrder(templates.filter((t) => t.program === last.program));
    return list[(list.findIndex((t) => t.id === last.id) + 1) % list.length];
  }
  const recent = [...new Set(done.filter((w) => now - w.startedAt < ROTATION_MS && !byId.get(w.templateId!)!.program).map((w) => w.templateId!))];
  return byId.get(recent.at(-1) ?? last.id);
}

/** Maakt een nieuwe template van een workout, met de planning die de oefeningen al hadden. */
export function templateFromWorkout(w: Workout, id = uid()): Template {
  return {
    id,
    name: w.name,
    updatedAt: Date.now(),
    exercises: w.exercises.map((e) => ({
      ...e.plan,
      exerciseId: e.exerciseId,
      sets: Math.max(e.sets.filter((s) => s.type !== 'warmup').length, 1),
    })),
  };
}

/**
 * Oefeningen die in de workout zijn toegevoegd maar nog niet in de template staan.
 * Bijwerken voegt alleen deze toe: een onvolledige workout mag de template
 * (zoals een geïmporteerd programma) nooit inkorten.
 */
export function addedExercises(w: Workout, template: Template): TemplateExercise[] {
  const known = new Set(template.exercises.map((e) => e.exerciseId));
  return templateFromWorkout(w, template.id).exercises.filter((e) => !known.has(e.exerciseId));
}
