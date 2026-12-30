import type { Exercise } from '../types';
import { DEFAULT_INCREMENT } from '../data/exercises';
import { e1rm, type ExerciseSession } from './stats';

/*
 * Progressive overload-engine: dubbele progressie met RIR-autoregulatie.
 *
 * 1. Werk binnen een herhalingsbereik (bv. 8–12). Zolang je de bovengrens niet
 *    haalt, blijft het gewicht gelijk en krijgen alle sets hetzelfde doel: je
 *    laagste set van vorige keer + 1. Haalde je het vorige doel niet op alle sets,
 *    dan blijft dat doel staan. Progressie in herhalingen levert vergelijkbare
 *    spier- en krachtwinst op als progressie in gewicht (Plotkin et al., 2022).
 *    Deed je minder sets dan gepland, of ging je tijdens de oefening omlaag in
 *    gewicht, dan was het werk op dit gewicht nog niet compleet: de engine houdt vast.
 * 2. Haal je op alle werksets de bovengrens zonder tot falen te gaan, dan gaat
 *    het gewicht omhoog met ~2,5% (bovenlichaam) of ~5% (onderlichaam), minimaal
 *    één gewichtsstap. Het doelaantal herhalingen op het nieuwe gewicht wordt
 *    geschat met de Epley-relatie (binnen het bereik). Dit volgt het ACSM
 *    position stand (2009): verhoog 2–10% zodra je 1–2 herhalingen boven het doel
 *    haalt.
 * 3. Ging het veel makkelijker dan gepland (2+ herhalingen boven de bovengrens),
 *    dan rekent de engine via de geschatte 1RM (Epley) terug naar een gewicht
 *    dat past bij de ondergrens + beoogde RIR, met een maximum van +10%.
 * 4. Inspanning wordt gemeten met RPE/RIR (Zourdos et al., 2016; Helms et al.,
 *    2016). Werksets rond 1–3 herhalingen in reserve geven een goede
 *    prikkel/vermoeidheid-verhouding; bij RPE ≥ 9,5 blijft de belasting gelijk.
 *    Zonder RPE kun je een oefening als "zwaar" markeren; dat telt hetzelfde.
 * 5. Geen vooruitgang in herhalingen over 3 sessies op hetzelfde gewicht, of
 *    twee sessies onder de ondergrens: deload van ~10% en daarna opnieuw opbouwen.
 *    Bij lage gewichten rondt 90% vaak af op hetzelfde gewicht (6 kg → 5,4 → 6).
 *    Dan gaat de engine één gewichtsstap omlaag als dat hooguit ~20% lichter is;
 *    is de stap groter (6 → 4 kg), dan wordt het een volume-deload: zelfde gewicht,
 *    ongeveer de helft van de sets, op de ondergrens. Na een deload begint de telling
 *    voor stagnatie opnieuw, zodat hij niet elke sessie terugkomt.
 * 6. Langer dan 4 weken niet gedaan: start op ~90% om weer in te komen.
 */

export type ProgressionAction = 'first' | 'increase' | 'reps' | 'hold' | 'deload' | 'return';

export interface SetTarget {
  weight: number | null;
  reps: number;
}

export interface Suggestion {
  action: ProgressionAction;
  targets: SetTarget[];
  explanation: string;
}

export interface ProgressionOptions {
  targetRir: number;
  /** Gewenst aantal werksets; standaard het aantal van de vorige keer. */
  sets?: number;
  repMin?: number;
  repMax?: number;
  /**
   * Geplande RPE uit een programma. Een programma kan bewust tot falen plannen
   * (laatste set RPE 10); dan telt alleen RPE die hoger uitvalt dan gepland als "te zwaar".
   */
  /** Doel-RPE (midden van een bereik); `label` is de tekst uit de planning, bv. "7–8, laatste set 9". */
  plannedRpe?: { early: number; last: number; label?: string };
  /** Zelf gekozen om vast te houden in plaats van te verhogen. */
  hold?: boolean;
  now?: number;
}

const DAY = 86_400_000;
const LONG_BREAK_DAYS = 28;
const STALL_SESSIONS = 3;
/** Grootste gewichtsdaling die nog als deload of terugkeer telt (de stap 10 → 8 kg is precies 20%). */
const MAX_DROP = 0.2;

/**
 * ~90% van het gewicht, afgerond op de gewichtsstap. Rondt dat af op hetzelfde (of een
 * hoger) gewicht, dan één stap omlaag, maar alleen als dat hooguit MAX_DROP lichter is.
 * Geeft null als lichter niet zinvol kan: dan moet de deload via volume.
 */
export function lighterWeight(weight: number, step: number): number | null {
  const ninety = roundTo(weight * 0.9, step);
  if (ninety < weight - 0.01) return ninety;
  const oneStep = roundTo(weight - step, step);
  return oneStep > 0 && oneStep >= weight * (1 - MAX_DROP) - 0.01 ? oneStep : null;
}

export function roundTo(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(2));
}

function fmt(kg: number): string {
  return `${Number(kg.toFixed(2)).toString().replace('.', ',')} kg`;
}

function reserve(rir: number): string {
  return `${fmtRpe(rir)} ${rir === 1 ? 'herhaling' : 'herhalingen'}`;
}

function fmtRpe(n: number): string {
  return Number(n.toFixed(1)).toString().replace('.', ',');
}

function same(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.01;
}

function repeat(n: number, t: SetTarget): SetTarget[] {
  return Array.from({ length: n }, () => ({ ...t }));
}

/** Gemiddelde RPE van sets waar RPE is ingevuld, anders null. */
function averageRpe(session: ExerciseSession, weight: number): number | null {
  const rpes = session.sets
    .filter((s) => same(s.weight ?? 0, weight) && s.rpe != null)
    .map((s) => s.rpe as number);
  return rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
}

/** Werksets zonder dropsets: die zijn bewust lichter en zeggen niets over het werkgewicht. */
function straightSets(session: ExerciseSession) {
  const straight = session.sets.filter((s) => s.type !== 'drop');
  return straight.some((s) => same(s.weight ?? 0, session.topWeight)) ? straight : session.sets;
}

function topSets(session: ExerciseSession) {
  return straightSets(session).filter((s) => same(s.weight ?? 0, session.topWeight));
}

/** Werksets waarvoor je lichter moest gaan dan je zwaarste gewicht. */
function lighterSets(session: ExerciseSession) {
  return straightSets(session).filter((s) => (s.weight ?? 0) < session.topWeight - 0.01);
}

export function suggestProgression(
  exercise: Exercise,
  history: ExerciseSession[],
  opts: ProgressionOptions,
): Suggestion {
  const repMin = opts.repMin ?? exercise.repMin;
  const repMax = Math.max(opts.repMax ?? exercise.repMax, repMin);
  const planned = opts.plannedRpe;
  const targetRpe = planned?.early ?? 10 - opts.targetRir;
  const rir = 10 - targetRpe;
  const effortHint = planned
    ? planned.label
      ? `Doel-RPE ${planned.label}.`
      : planned.last !== planned.early
      ? `Doel-RPE ${fmtRpe(planned.early)}, laatste set ${fmtRpe(planned.last)}.`
      : `Doel-RPE ${fmtRpe(planned.early)}.`
    : `Stop met ~${reserve(rir)} in reserve.`;
  const now = opts.now ?? Date.now();
  const step = exercise.increment ?? DEFAULT_INCREMENT[exercise.equipment];
  const pct = exercise.lowerBody ? 0.05 : 0.025;

  const last = history[history.length - 1];
  if (!last) {
    return {
      action: 'first',
      targets: repeat(opts.sets ?? 3, { weight: null, reps: repMin }),
      explanation:
        `Eerste keer: kies een gewicht waarmee je ${repMin}–${repMax} herhalingen haalt ` +
        `met nog ~${reserve(rir)} in reserve (RPE ${fmtRpe(targetRpe)}). Begin liever iets te licht.`,
    };
  }

  const W = last.topWeight;
  const top = topSets(last);
  const setCount = opts.sets ?? Math.max(top.length, 1);
  const reps = top.map((s) => s.reps ?? 0);
  const minReps = Math.min(...reps);
  const rpe = averageRpe(last, W);
  // Zonder planning: RPE ≥ 9,5 is te zwaar om te verhogen. Met planning: een set die
  // minstens 1 punt zwaarder voelde dan gepland.
  const rpeTooHard = planned
    ? top.some((s, i) => s.rpe != null && s.rpe >= (i === top.length - 1 ? planned.last : planned.early) + 1)
    : rpe != null && rpe >= 9.5;
  const tooHard = rpeTooHard || !!last.hard || !!opts.hold;
  // Het doel van vorige keer telt alleen als het op hetzelfde gewicht was.
  const prevTarget = last.target?.weight != null && same(last.target.weight, W) ? last.target.reps : null;
  const bodyweightOnly = W <= 0;
  // Het werk op dit gewicht is pas compleet als je alle geplande sets erop deed.
  // Bij een deload schrapt de engine zelf sets, dus dan telt een lager aantal niet.
  const lighterDone = lighterSets(last);
  const planCount = last.plannedSets ?? top.length;
  const missing = !last.deload && top.length + lighterDone.length < planCount;
  const complete = !missing && !lighterDone.length;

  // Terugkeer na een lange pauze.
  const daysSince = (now - last.date) / DAY;
  if (daysSince > LONG_BREAK_DAYS) {
    const lighter = bodyweightOnly ? null : lighterWeight(W, step);
    const weight = bodyweightOnly ? 0 : lighter ?? W;
    return {
      action: 'return',
      targets: repeat(setCount, { weight, reps: repMin }),
      explanation:
        `Je hebt deze oefening ${Math.round(daysSince)} dagen niet gedaan. ` +
        (bodyweightOnly
          ? 'Start op ~90%'
          : lighter != null
            ? `Start op ~${Math.round((weight / W) * 100)}% (${fmt(weight)})`
            : `Start op ${fmt(W)} (een stap lichter is te veel), op ${repMin} herhalingen met ruim reserve,`) +
        ` en bouw de komende sessies weer op; kracht komt na een pauze snel terug.`,
    };
  }

  // Stagnatie of achteruitgang op hetzelfde gewicht → deload.
  // De reeks stopt bij een ander gewicht of bij een deload: daarna begint de telling opnieuw.
  const streak: ExerciseSession[] = [];
  for (let i = history.length - 1; i >= 0 && same(history[i].topWeight, W) && !history[i].deload; i--) streak.unshift(history[i]);
  // Op gelijk gewicht is het gemiddelde aantal herhalingen per werkset de maat voor vooruitgang,
  // zodat ook winst in de latere sets (8,7,7 → 8,8,7) meetelt.
  const meanReps = (s: ExerciseSession) => {
    const r = topSets(s).map((x) => x.reps ?? 0);
    return r.reduce((a, b) => a + b, 0) / r.length;
  };
  const stalled =
    streak.length >= STALL_SESSIONS &&
    meanReps(streak[streak.length - 1]) <= Math.max(...streak.slice(-STALL_SESSIONS, -1).map(meanReps)) + 0.01 &&
    (minReps < repMax || lighterDone.length > 0);
  const failedTwice =
    streak.length >= 2 &&
    streak.slice(-2).every((s) => Math.min(...topSets(s).map((x) => x.reps ?? 0)) < repMin);

  if (!bodyweightOnly && (stalled || failedTwice)) {
    const reason = failedTwice
      ? `Twee sessies achter elkaar onder de ${repMin} herhalingen op ${fmt(W)}.`
      : `Geen vooruitgang in herhalingen over ${STALL_SESSIONS} sessies op ${fmt(W)}.`;
    const weight = lighterWeight(W, step);
    if (weight != null) {
      return {
        action: 'deload',
        targets: repeat(setCount, { weight, reps: Math.min(repMin + 2, repMax) }),
        explanation:
          `${reason} Deload naar ~${Math.round((weight / W) * 100)}% (${fmt(weight)}) om vermoeidheid kwijt te raken, ` +
          `daarna weer opbouwen.`,
      };
    }
    // Eén gewichtsstap is hier te grote sprong (bv. 6 → 4 kg): deload via volume.
    const sets = Math.max(1, Math.ceil(setCount / 2));
    return {
      action: 'deload',
      targets: repeat(sets, { weight: W, reps: repMin }),
      explanation:
        `${reason} Een stap lichter (${fmt(Math.max(0, W - step))}) is hier te grote sprong, dus deload via volume: ` +
        `zelfde gewicht, ${sets} ${sets === 1 ? 'set' : 'sets'} van ${repMin} herhalingen met ruim reserve. ` +
        `Daarna weer opbouwen.`,
    };
  }

  // Bovengrens gehaald op alle werksets → gewicht omhoog.
  if (complete && minReps >= repMax && !tooHard) {
    if (bodyweightOnly) {
      return {
        action: 'increase',
        targets: repeat(setCount, { weight: step, reps: repMin }),
        explanation:
          `Alle sets op ${repMax}+ herhalingen. Voeg gewicht toe (bv. ${fmt(step)} aan een dipriem) ` +
          `of kies een zwaardere variant, en begin weer bij ${repMin} herhalingen.`,
      };
    }
    let weight = roundTo(W + Math.max(step, W * pct), step);
    const actual = Math.round(((weight - W) / W) * 100);
    const minimalStep = step > W * pct;
    let why =
      `Alle werksets op ${repMax}+ herhalingen: +${fmt(weight - W)} ` +
      (minimalStep ? `(kleinste gewichtsstap, ~${actual}%).` : `(${exercise.lowerBody ? '~5%' : '~2,5%'}).`);
    const overshoot = minReps >= repMax + 2 && (rpe == null || rpe <= targetRpe);
    if (overshoot) {
      // Terugrekenen vanuit geschatte 1RM naar ondergrens + RIR, maximaal +10%.
      const est = Math.max(...top.map((s) => e1rm(W, s.reps ?? 0)));
      const fromE1rm = Math.min(est / (1 + (repMin + rir) / 30), W * 1.1);
      const jump = roundTo(fromE1rm, step);
      if (jump > weight) {
        weight = jump;
        why = `Ruim boven het bereik (${minReps}+ herhalingen): via je geschatte 1RM naar ${fmt(weight)} (max. +10%).`;
      }
    }
    // Doelherhalingen op het nieuwe gewicht schatten via Epley, binnen het bereik en met ruimte om te groeien.
    const est = Math.max(...top.map((s) => e1rm(W, s.reps ?? 0)));
    const predicted = Math.floor(30 * (est / weight - 1) + 1e-9);
    const targetReps = Math.max(repMin, Math.min(predicted, repMax - 1));
    return {
      action: 'increase',
      targets: repeat(setCount, { weight, reps: targetReps }),
      explanation: `${why} Doel: ${targetReps} herhalingen per set (geschat via je 1RM), daarna weer opbouwen richting ${repMax}.${planned ? ` ${effortHint}` : ''}`,
    };
  }

  // Zwaar en onder de ondergrens → vasthouden.
  if (minReps < repMin) {
    return {
      action: 'hold',
      targets: repeat(setCount, { weight: W, reps: repMin }),
      explanation:
        `Vorige keer zakte je onder de ${repMin} herhalingen op ${fmt(W)}. Zelfde gewicht; ` +
        `probeer alle sets op minimaal ${repMin} te krijgen.`,
    };
  }

  // Binnen het bereik: één doel voor alle sets, gebaseerd op de zwakste set.
  // Haalde je het doel van vorige keer niet op alle sets, dan blijft dat doel staan.
  const weightText = bodyweightOnly ? 'lichaamsgewicht' : fmt(W);
  const floor = prevTarget ?? 0;
  if (!complete) {
    // Bij lichtere sets schat Epley hoeveel herhalingen de zwakste daarvan op het werkgewicht waard is.
    const equivalent = lighterDone.map((s) => Math.floor(30 * (e1rm(s.weight ?? 0, s.reps ?? 0) / W - 1) + 1e-9));
    const goal = Math.max(repMin, Math.min(repMax, lighterDone.length ? Math.min(minReps, ...equivalent) : Math.max(minReps, floor)));
    const why = lighterDone.length
      ? `Vorige keer deed je ${top.length} van de ${top.length + lighterDone.length} sets op ${fmt(W)} en de rest lichter.`
      : `Vorige keer deed je ${top.length} van de ${planCount} geplande sets.`;
    return {
      action: 'hold',
      targets: repeat(setCount, { weight: W, reps: goal }),
      explanation:
        `${why} Zelfde gewicht (${weightText}): probeer nu alle ${setCount} sets op ${goal} herhalingen te krijgen. ` +
        `Lukt dat, dan bouwt de app verder op. ${effortHint}`,
    };
  }
  if (tooHard) {
    const holdReps = Math.min(Math.max(minReps, floor), repMax);
    const why = opts.hold
      ? 'Je koos ervoor vast te houden.'
      : rpeTooHard
        ? `Vorige keer was zwaarder dan gepland (gem. RPE ${fmtRpe(rpe ?? 10)}).`
        : 'Je markeerde deze oefening vorige keer als zwaar.';
    return {
      action: 'hold',
      targets: repeat(setCount, { weight: W, reps: holdReps }),
      explanation: `${why} Zelfde gewicht (${weightText}) en ${holdReps} herhalingen per set. ${effortHint}`,
    };
  }
  if (prevTarget != null && minReps < prevTarget) {
    const goal = Math.min(prevTarget, repMax);
    return {
      action: 'hold',
      targets: repeat(setCount, { weight: W, reps: goal }),
      explanation:
        `Vorige keer haalde je niet op alle sets ${goal} herhalingen. Zelfde gewicht (${weightText}) en doel: ` +
        `probeer nu alle sets op ${goal} te krijgen. ${effortHint}`,
    };
  }
  const goal = Math.min(minReps + 1, repMax);
  return {
    action: 'reps',
    targets: repeat(setCount, { weight: W, reps: goal }),
    explanation:
      `Zelfde gewicht (${weightText}), alle sets op ${goal} herhalingen (je laagste set +1) ` +
      `richting ${repMax}. ${effortHint}`,
  };
}

export const REFERENCES = [
  {
    short: 'ACSM, 2009',
    title: 'Progression models in resistance training for healthy adults',
    source: 'Medicine & Science in Sports & Exercise, 41(3), 687–708',
    url: 'https://doi.org/10.1249/MSS.0b013e3181915670',
  },
  {
    short: 'Plotkin et al., 2022',
    title: 'Progressive overload without progressing load? The effects of load or repetition progression on muscular adaptations',
    source: 'PeerJ, 10, e14142',
    url: 'https://doi.org/10.7717/peerj.14142',
  },
  {
    short: 'Zourdos et al., 2016',
    title: 'Novel resistance training–specific rating of perceived exertion scale measuring repetitions in reserve',
    source: 'Journal of Strength and Conditioning Research, 30(1), 267–275',
    url: 'https://doi.org/10.1519/JSC.0000000000001049',
  },
  {
    short: 'Helms et al., 2016',
    title: 'Application of the repetitions in reserve-based rating of perceived exertion scale for resistance training',
    source: 'Strength and Conditioning Journal, 38(4), 42–49',
    url: 'https://doi.org/10.1519/SSC.0000000000000218',
  },
  {
    short: 'Schoenfeld et al., 2017',
    title: 'Dose-response relationship between weekly resistance training volume and increases in muscle mass',
    source: 'Journal of Sports Sciences, 35(11), 1073–1082',
    url: 'https://doi.org/10.1080/02640414.2016.1210197',
  },
];
