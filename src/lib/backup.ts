import { db, withDefaults } from '../db';
import type { BodyEntry, DayLog, Exercise, Meal, NutritionGoals, Settings, Template, Workout } from '../types';
import { toCsv } from './csv';
import { dayKey, dayNumber } from './nutrition';
import { importStrongCsv } from './strongImport';
import { closeWorkout } from './workouts';

export interface Backup {
  app: 'workout-app';
  version: 1;
  exportedAt: string;
  exercises: Exercise[];
  workouts: Workout[];
  templates: Template[];
  /** Voeding en gewicht; ontbreekt in back-ups van vóór versie 0.3. */
  meals?: Meal[];
  days?: DayLog[];
  body?: BodyEntry[];
  goals?: NutritionGoals[];
  /** Ontbreekt in back-ups van vóór versie 0.3.2. */
  settings?: Settings;
}

export async function exportBackup(): Promise<Backup> {
  const [exercises, workouts, templates, meals, days, body, goals, settings] = await Promise.all([
    db.exercises.toArray(),
    db.workouts.toArray(),
    db.templates.toArray(),
    db.meals.toArray(),
    db.days.toArray(),
    db.body.toArray(),
    db.goals.toArray(),
    db.settings.get('settings'),
  ]);
  return { app: 'workout-app', version: 1, exportedAt: new Date().toISOString(), exercises, workouts, templates, meals, days, body, goals, ...(settings ? { settings } : {}) };
}

export async function restoreBackup(b: Backup): Promise<void> {
  if (b.app !== 'workout-app') throw new Error('Dit is geen back-up van deze app.');
  await db.transaction('rw', [db.exercises, db.workouts, db.templates, db.meals, db.days, db.body, db.goals, db.settings], async () => {
    const local = await db.workouts.toArray();
    const active = local.some((w) => !w.endedAt);
    const known = new Set(local.map((w) => w.id));
    await db.exercises.bulkPut(b.exercises);
    // Er kan maar één workout tegelijk open staan. Een open workout uit de back-up vervangt dus
    // nooit een workout op dit toestel; zijn afgevinkte sets komen in de geschiedenis.
    await db.workouts.bulkPut(b.workouts.flatMap((w) => {
      if (w.endedAt || !(active || known.has(w.id))) return [w];
      const closed = known.has(w.id) ? null : closeWorkout(w, Date.parse(b.exportedAt) || w.startedAt);
      return closed ? [closed] : [];
    }));
    await db.templates.bulkPut(b.templates);
    await db.meals.bulkPut(b.meals ?? []);
    await db.days.bulkPut(b.days ?? []);
    await db.body.bulkPut(b.body ?? []);
    await db.goals.bulkPut(b.goals ?? []);
    const settings = b.settings ?? (await db.settings.get('settings'));
    await db.settings.put(withDefaults({ ...settings, lastBackupAt: Date.parse(b.exportedAt) || settings?.lastBackupAt }));
  });
}

export const BACKUP_DAYS = 14;

/** Hele dagen sinds de laatste back-up, of null als er nog geen bekend is. */
export const daysSinceBackup = (last: number | undefined, now = Date.now()): number | null =>
  last == null ? null : Math.max(0, dayNumber(dayKey(new Date(now))) - dayNumber(dayKey(new Date(last))));

/**
 * Maakt een back-up via het deelmenu (iCloud, Bestanden, AirDrop); kan dat niet, dan als download.
 * Geeft false als je het deelmenu sluit zonder te bewaren.
 */
export async function saveBackup(): Promise<boolean> {
  const name = `workout-backup-${dayKey()}.json`;
  const json = JSON.stringify(await exportBackup());
  const file = new File([json], name, { type: 'application/json' });
  let shared = false;
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      shared = true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  if (!shared) download(name, json, 'application/json');
  await db.settings.put(withDefaults({ ...(await db.settings.get('settings')), lastBackupAt: Date.now() }));
  return true;
}

/** Importeert een Strong-export; workouts die al bestaan (zelfde start en naam) worden overgeslagen. */
export async function importStrong(text: string): Promise<{ added: number; duplicates: number; newExercises: number; skippedRows: number }> {
  const existing = await db.exercises.toArray();
  const result = importStrongCsv(text, existing, () => crypto.randomUUID());
  const current = await db.workouts.toArray();
  const seen = new Set(current.map((w) => `${w.startedAt}|${w.name}`));
  const fresh = result.workouts.filter((w) => !seen.has(`${w.startedAt}|${w.name}`));
  await db.transaction('rw', db.exercises, db.workouts, async () => {
    await db.exercises.bulkPut(result.newExercises);
    await db.workouts.bulkAdd(fresh);
  });
  return {
    added: fresh.length,
    duplicates: result.workouts.length - fresh.length,
    newExercises: result.newExercises.length,
    skippedRows: result.skippedRows,
  };
}

export async function exportCsv(): Promise<string> {
  const [exercises, workouts] = await Promise.all([db.exercises.toArray(), db.workouts.orderBy('startedAt').toArray()]);
  const names = new Map(exercises.map((e) => [e.id, e.name]));
  const rows: (string | number | null | undefined)[][] = [
    ['Date', 'Workout Name', 'Duration (sec)', 'Exercise Name', 'Set Order', 'Weight (kg)', 'Reps', 'RPE', 'Notes', 'Workout Notes'],
  ];
  const pad = (n: number) => String(n).padStart(2, '0');
  for (const w of workouts) {
    if (!w.endedAt) continue;
    const d = new Date(w.startedAt);
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    const dur = Math.round((w.endedAt - w.startedAt) / 1000);
    for (const e of w.exercises) {
      let n = 0;
      for (const s of e.sets) {
        if (!s.done) continue;
        const order = s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : String(++n);
        rows.push([date, w.name, dur, names.get(e.exerciseId) ?? e.exerciseId, order, s.weight, s.reps, s.rpe, e.notes, w.notes]);
      }
    }
  }
  return toCsv(rows);
}

export function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
