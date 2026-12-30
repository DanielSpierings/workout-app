import { describe, expect, it } from 'vitest';
import type { Exercise, WorkoutSet } from '../types';
import { lighterWeight, roundTo, suggestProgression } from './progression';
import { e1rm, type ExerciseSession } from './stats';

const bench: Exercise = {
  id: 'bench', name: 'Bench Press (Barbell)', muscle: 'chest', equipment: 'barbell',
  lowerBody: false, repMin: 6, repMax: 10,
};
const squat: Exercise = { ...bench, id: 'squat', name: 'Squat (Barbell)', muscle: 'quads', lowerBody: true };
const pullup: Exercise = { ...bench, id: 'pu', name: 'Pull Up', equipment: 'bodyweight', repMin: 5, repMax: 10 };

const NOW = new Date(2026, 8, 24).getTime();
const DAY = 86_400_000;

function session(daysAgo: number, weight: number, reps: number[], rpe?: number): ExerciseSession {
  const sets: WorkoutSet[] = reps.map((r) => ({ weight, reps: r, rpe: rpe ?? null, type: 'normal', done: true }));
  return {
    workoutId: String(daysAgo), date: NOW - daysAgo * DAY, sets,
    bestE1rm: Math.max(...reps.map((r) => e1rm(weight, r))), topWeight: weight,
    volume: reps.reduce((a, r) => a + r * weight, 0),
  };
}

const opts = { targetRir: 2, now: NOW };

describe('suggestProgression', () => {
  it('geeft een startadvies zonder historie', () => {
    const s = suggestProgression(bench, [], opts);
    expect(s.action).toBe('first');
    expect(s.targets).toHaveLength(3);
    expect(s.targets[0].weight).toBeNull();
  });

  it('voegt herhalingen toe binnen het bereik, gelijk voor alle sets (laagste set +1)', () => {
    const s = suggestProgression(bench, [session(3, 80, [8, 7, 7])], opts);
    expect(s.action).toBe('reps');
    expect(s.targets.map((t) => t.reps)).toEqual([8, 8, 8]);
    expect(s.targets.every((t) => t.weight === 80)).toBe(true);
  });

  describe('één doel voor alle sets', () => {
    const range = { ...bench, repMin: 8, repMax: 12 };
    const withTarget = (reps: number[], target: number, weight = 80) => ({ ...session(3, weight, reps), target: { weight, reps: target } });

    it('doel 10, gedaan 10/10/11 → 11/11/11', () => {
      const s = suggestProgression(range, [withTarget([10, 10, 11], 10)], opts);
      expect(s.action).toBe('reps');
      expect(s.targets.map((t) => t.reps)).toEqual([11, 11, 11]);
    });

    it('doel 10, gedaan 11/11/11 → 12/12/12', () => {
      const s = suggestProgression(range, [withTarget([11, 11, 11], 10)], opts);
      expect(s.targets.map((t) => t.reps)).toEqual([12, 12, 12]);
    });

    it('doel niet gehaald (10/10/8) → doel blijft 10', () => {
      const s = suggestProgression(range, [withTarget([10, 10, 8], 10)], opts);
      expect(s.action).toBe('hold');
      expect(s.targets.map((t) => t.reps)).toEqual([10, 10, 10]);
      expect(s.explanation).toContain('niet op alle sets 10');
    });

    it('negeert het vorige doel als dat op een ander gewicht was', () => {
      const s = suggestProgression(range, [{ ...session(3, 80, [10, 10, 8]), target: { weight: 77.5, reps: 10 } }], opts);
      expect(s.targets.map((t) => t.reps)).toEqual([9, 9, 9]);
    });

    it('houdt bij te zware RPE het laagste aantal vast, voor alle sets gelijk', () => {
      const s = suggestProgression(range, [session(3, 80, [11, 10, 10], 10)], opts);
      expect(s.action).toBe('hold');
      expect(s.targets.map((t) => t.reps)).toEqual([10, 10, 10]);
    });

    it('verhoogt het gewicht nog steeds pas als alle sets de bovengrens halen', () => {
      const s = suggestProgression(range, [withTarget([12, 12, 11], 11)], opts);
      expect(s.action).toBe('reps');
      expect(s.targets.map((t) => t.reps)).toEqual([12, 12, 12]);
    });
  });

  describe('zonder RPE: zelf vasthouden', () => {
    it('houdt vast als de oefening als zwaar is gemarkeerd', () => {
      const s = suggestProgression(bench, [{ ...session(3, 80, [10, 10, 10]), hard: true }], opts);
      expect(s.action).toBe('hold');
      expect(s.targets[0]).toEqual({ weight: 80, reps: 10 });
      expect(s.explanation).toContain('als zwaar');
    });

    it('voegt geen herhalingen toe na een zware sessie', () => {
      const s = suggestProgression(bench, [{ ...session(3, 80, [8, 8, 7]), hard: true }], opts);
      expect(s.action).toBe('hold');
      expect(s.targets.map((t) => t.reps)).toEqual([7, 7, 7]);
    });

    it('houdt vast als je daar zelf voor kiest, zonder onder het vorige doel te zakken', () => {
      const s = suggestProgression(bench, [{ ...session(3, 80, [9, 9, 8]), target: { weight: 80, reps: 9 } }], { ...opts, hold: true });
      expect(s.action).toBe('hold');
      expect(s.targets.map((t) => t.reps)).toEqual([9, 9, 9]);
      expect(s.explanation).toContain('Je koos ervoor vast te houden');
    });
  });

  it('verhoogt het gewicht (bovenlichaam ~2,5%, min. één stap) bij de bovengrens', () => {
    const s = suggestProgression(bench, [session(3, 80, [10, 10, 10])], opts);
    expect(s.action).toBe('increase');
    expect(s.targets[0]).toEqual({ weight: 82.5, reps: 8 }); // Epley: ~8,8 herhalingen op 82,5 kg
  });

  it('verhoogt onderlichaam met ~5%', () => {
    const s = suggestProgression(squat, [session(3, 100, [10, 10, 10])], opts);
    expect(s.targets[0].weight).toBe(105);
    expect(s.explanation).toContain('+5 kg (~5%)');
  });

  it('noemt het echte percentage als de kleinste gewichtsstap groter is', () => {
    const db = { ...bench, equipment: 'dumbbell' as const, repMin: 12, repMax: 15 };
    const s = suggestProgression(db, [session(3, 10, [15, 15])], opts);
    expect(s.targets[0].weight).toBe(12);
    expect(s.explanation).toContain('kleinste gewichtsstap, ~20%');
  });

  it('springt verder via e1RM als het veel te makkelijk was, maar maximaal +10%', () => {
    const s = suggestProgression(bench, [session(3, 60, [15, 15, 14], 6)], opts);
    expect(s.action).toBe('increase');
    expect(s.targets[0]).toEqual({ weight: 65, reps: 8 }); // e1RM zou ~66 geven, begrensd op +10% → afgerond 65
  });

  it('verhoogt niet als de bovengrens alleen met falen werd gehaald', () => {
    const s = suggestProgression(bench, [session(3, 80, [10, 10, 10], 10)], opts);
    expect(s.action).toBe('hold');
    expect(s.targets[0].weight).toBe(80);
  });

  it('houdt het gewicht vast na één sessie onder de ondergrens', () => {
    const s = suggestProgression(bench, [session(6, 80, [7, 7, 6]), session(3, 82.5, [6, 5, 4])], opts);
    expect(s.action).toBe('hold');
    expect(s.targets[0]).toEqual({ weight: 82.5, reps: 6 });
  });

  it('deload na twee sessies onder de ondergrens', () => {
    const s = suggestProgression(bench, [session(6, 82.5, [5, 5, 4]), session(3, 82.5, [6, 5, 4])], opts);
    expect(s.action).toBe('deload');
    expect(s.targets[0].weight).toBe(75); // 90% van 82,5 = 74,25 → 75
  });

  it('telt vooruitgang in latere sets niet als stagnatie', () => {
    const s = suggestProgression(bench, [
      session(9, 80, [8, 7, 7]), session(6, 80, [8, 8, 7]), session(3, 80, [8, 8, 8]),
    ], opts);
    expect(s.action).toBe('reps');
    expect(s.targets.map((t) => t.reps)).toEqual([9, 9, 9]);
  });

  it('deload bij drie sessies zonder vooruitgang', () => {
    const s = suggestProgression(bench, [
      session(9, 80, [8, 8, 7]), session(6, 80, [8, 7, 7]), session(3, 80, [8, 7, 7]),
    ], opts);
    expect(s.action).toBe('deload');
  });

  describe('deload bij lage gewichten', () => {
    const lateral: Exercise = {
      id: 'lateral', name: 'Lateral Raise (Dumbbell)', muscle: 'shoulders', equipment: 'dumbbell',
      lowerBody: false, repMin: 12, repMax: 15,
    };
    const stalled = (w: number) => [session(21, w, [13, 12, 12]), session(14, w, [13, 12, 12]), session(7, w, [13, 12, 12])];

    it('gaat één stap omlaag als 90% afrondt op hetzelfde gewicht (10 → 9 → 10 kg)', () => {
      const s = suggestProgression(lateral, stalled(10), opts);
      expect(s.action).toBe('deload');
      expect(s.targets.map((t) => t.weight)).toEqual([8, 8, 8]);
    });

    it('deload via volume als één stap te grote sprong is (6 → 4 kg)', () => {
      const s = suggestProgression(lateral, stalled(6), opts);
      expect(s.action).toBe('deload');
      expect(s.targets).toEqual([{ weight: 6, reps: 12 }, { weight: 6, reps: 12 }]);
      expect(s.explanation).toContain('volume');
    });

    it('stelt na een deload niet meteen opnieuw een deload voor', () => {
      const deloaded = { ...session(4, 6, [12, 12]), deload: true };
      const after = [...stalled(6), deloaded, session(2, 6, [13, 12, 12])];
      expect(suggestProgression(lateral, after, opts).action).toBe('reps');
      // Pas na drie nieuwe sessies zonder vooruitgang weer.
      const later = [...after, session(1, 6, [13, 12, 12]), { ...session(0.5, 6, [13, 12, 12]) }];
      expect(suggestProgression(lateral, later, opts).action).toBe('deload');
    });

    it('start na een pauze niet met een te grote sprong omlaag', () => {
      const s = suggestProgression(lateral, [session(40, 6, [14, 14, 13])], opts);
      expect(s.action).toBe('return');
      expect(s.targets[0]).toEqual({ weight: 6, reps: 12 });
    });
  });

  it('lighterWeight: 90% waar mogelijk, anders één stap binnen 20%, anders null', () => {
    expect(lighterWeight(82.5, 2.5)).toBe(75);
    expect(lighterWeight(10, 2)).toBe(8);
    expect(lighterWeight(6, 2)).toBeNull();
    expect(lighterWeight(2, 2)).toBeNull();
    expect(lighterWeight(20, 2)).toBe(18);
  });

  it('start lager na een lange pauze', () => {
    const s = suggestProgression(bench, [session(40, 80, [8, 8, 8])], opts);
    expect(s.action).toBe('return');
    expect(s.targets[0].weight).toBe(72.5);
  });

  it('stelt gewicht toevoegen voor bij lichaamsgewicht-oefeningen op de bovengrens', () => {
    const s = suggestProgression(pullup, [session(3, 0, [10, 10, 11])], opts);
    expect(s.action).toBe('increase');
    expect(s.targets[0]).toEqual({ weight: 2.5, reps: 5 });
  });

  it('verlaagt het doel na een verhoging nooit onder de ondergrens', () => {
    const s = suggestProgression({ ...bench, increment: 10 }, [session(3, 20, [10, 10, 10])], opts);
    expect(s.targets[0]).toEqual({ weight: 30, reps: 6 });
  });

  it('respecteert een ander aantal sets uit de template', () => {
    const s = suggestProgression(bench, [session(3, 80, [8, 8])], { ...opts, sets: 4 });
    expect(s.targets).toHaveLength(4);
    expect(s.targets[3].reps).toBe(9);
  });

  describe('met geplande RPE uit een programma', () => {
    const toFailure = { ...opts, plannedRpe: { early: 9, last: 10 } };

    it('verhoogt als de laatste set gepland tot falen ging (RPE 10)', () => {
      const s = suggestProgression(bench, [session(3, 80, [10, 10, 10], 9)], toFailure);
      const last = session(3, 80, [10, 10, 10]);
      last.sets = last.sets.map((x, i) => ({ ...x, rpe: i === 2 ? 10 : 9 }));
      const s2 = suggestProgression(bench, [last], toFailure);
      expect(s.action).toBe('increase');
      expect(s2.action).toBe('increase');
      expect(s2.explanation).toContain('Doel-RPE 9, laatste set 10');
    });

    it('houdt vast als sets duidelijk zwaarder voelden dan gepland', () => {
      const s = suggestProgression(bench, [session(3, 80, [10, 10, 10], 9)], { ...opts, plannedRpe: { early: 7, last: 8 } });
      expect(s.action).toBe('hold');
      expect(s.explanation).toContain('zwaarder dan gepland');
    });

    it('gebruikt de geplande RPE in het advies bij herhalingen erbij', () => {
      const s = suggestProgression(bench, [session(3, 80, [8, 8, 7])], { ...opts, plannedRpe: { early: 7, last: 8 } });
      expect(s.action).toBe('reps');
      expect(s.explanation).toContain('Doel-RPE 7, laatste set 8');
    });
  });

  it('rondt af op de gewichtsstap', () => {
    expect(roundTo(74.25, 2.5)).toBe(75);
    expect(roundTo(21.1, 2)).toBe(22);
  });
});

describe('niet alle sets op het werkgewicht', () => {
  const range = { ...bench, repMin: 8, repMax: 12 };
  const mixed = (sets: [number, number, WorkoutSet['type']?][], extra: Partial<ExerciseSession> = {}): ExerciseSession => ({
    ...session(3, 60, [1]),
    sets: sets.map(([weight, reps, type]) => ({ weight, reps, type: type ?? 'normal', done: true })),
    ...extra,
  });
  const advice = (s: ExerciseSession, more = {}) => {
    const r = suggestProgression(range, [s], { ...opts, sets: 3, ...more });
    return [r.action, r.targets.length, r.targets[0].weight, r.targets[0].reps];
  };

  it('verhoogt niet als je lichter moest na de eerste set', () => {
    expect(advice(mixed([[60, 12], [55, 9], [55, 8]]))).toEqual(['hold', 3, 60, 8]);
    expect(advice(mixed([[60, 12], [57.5, 12], [57.5, 12]]))).toEqual(['hold', 3, 60, 10]);
  });

  it('verhoogt niet als je minder sets deed dan gepland', () => {
    expect(advice(mixed([[60, 12]], { plannedSets: 3 }))).toEqual(['hold', 3, 60, 12]);
    expect(advice(mixed([[60, 9], [60, 9]], { plannedSets: 3, target: { weight: 60, reps: 10 } }))).toEqual(['hold', 3, 60, 10]);
  });

  it('verhoogt wel met alle sets, ook met dropset erbij of als de template daarna is uitgebreid', () => {
    expect(advice(mixed([[60, 12], [60, 12], [60, 12]], { plannedSets: 3 }))[0]).toBe('increase');
    expect(advice(mixed([[60, 12], [60, 12], [60, 12], [40, 10, 'drop']], { plannedSets: 3 }))[0]).toBe('increase');
    expect(advice(mixed([[60, 12], [60, 12]], { plannedSets: 2 }))[0]).toBe('increase');
  });

  it('bouwt na een deload met minder sets gewoon weer op', () => {
    expect(advice(mixed([[60, 8], [60, 8]], { plannedSets: 3, deload: true }))).toEqual(['reps', 3, 60, 9]);
  });

  it('adviseert een deload als je drie keer op rij lichter moet', () => {
    const s = (d: number) => ({ ...mixed([[60, 12], [55, 9], [55, 8]]), date: NOW - d * DAY });
    expect(suggestProgression(range, [s(9), s(6), s(3)], { ...opts, sets: 3 }).action).toBe('deload');
  });
});
