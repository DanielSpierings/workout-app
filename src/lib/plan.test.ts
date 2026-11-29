import { describe, expect, it } from 'vitest';
import { cleanRpe, describePlan, plannedRpe } from './plan';

describe('describePlan', () => {
  it('toont vroege en laatste RPE naast sets en reps', () => {
    expect(describePlan({ sets: 3, repMin: 8, repMax: 10, rpe: 7, rpeMax: 8, lastSetRpe: 9 }, undefined, { rest: false })).toBe('3 × 8–10 · RPE 7–8 → 9');
    expect(describePlan({ sets: 3, repMin: 6, repMax: 8, rpe: 7, lastSetRpe: 8 })).toBe('3 × 6–8 · RPE 7 → 8');
    expect(describePlan({ sets: 2, repMin: 12, repMax: 15, rpe: 9, lastSetRpe: 9 })).toBe('2 × 12–15 · RPE 9');
    expect(describePlan({ sets: 2, repMin: 12, repMax: 15, lastSetRpe: 10 })).toBe('2 × 12–15 · RPE laatste set 10');
    expect(describePlan({ sets: 3, rpe: 7.5 }, { repMin: 8, repMax: 12 })).toBe('3 × 8–12 · RPE 7,5');
  });
});

describe('plannedRpe', () => {
  it('geeft de engine het midden van het bereik en de tekst uit de planning', () => {
    expect(plannedRpe({ sets: 3, rpe: 7, rpeMax: 8, lastSetRpe: 9 })).toEqual({ early: 7.5, last: 9, label: '7–8, laatste set 9' });
    expect(plannedRpe({ sets: 3, rpe: 8 })).toEqual({ early: 8, last: 8, label: '8' });
    expect(plannedRpe({ sets: 3 })).toBeUndefined();
  });
});

describe('cleanRpe', () => {
  it('houdt alleen geldige waarden en een hogere bovengrens over', () => {
    expect(cleanRpe({ sets: 3, rpe: 7, rpeMax: 7, lastSetRpe: 9, lastSetRpeMax: 8 })).toMatchObject({ rpe: 7, rpeMax: undefined, lastSetRpe: 9, lastSetRpeMax: undefined });
    expect(cleanRpe({ sets: 3, rpe: 12, lastSetRpe: undefined, lastSetRpeMax: 9 })).toMatchObject({ rpe: undefined, lastSetRpe: 9 });
  });
});
