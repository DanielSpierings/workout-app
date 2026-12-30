import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, getSettings } from '../db';
import type { Workout, WorkoutSet } from '../types';
import { daysSinceBackup, exportBackup, restoreBackup, type Backup } from './backup';

const set = (done: boolean, doneAt?: number): WorkoutSet => ({ weight: 50, reps: 8, type: 'normal', done, doneAt });
const workout = (id: string, extra: Partial<Workout> = {}): Workout => ({ id, name: id, startedAt: 1000, exercises: [{ exerciseId: 'x', sets: [set(true), set(false)] }], ...extra });
const copy = async () => JSON.parse(JSON.stringify(await exportBackup())) as Backup;
const open = async () => (await db.workouts.toArray()).filter((w) => !w.endedAt).map((w) => w.id);

beforeEach(() => db.workouts.clear());

describe('back-up', () => {
  it('bewaart de instellingen en laat ze staan bij een oude back-up', async () => {
    await db.settings.update('settings', { restSeconds: 75, theme: 'dark' });
    const b = await copy();
    await db.settings.update('settings', { restSeconds: 180, theme: 'auto' });
    const { settings: _s, ...old } = b;
    await restoreBackup(old);
    expect((await getSettings()).restSeconds).toBe(180);
    await restoreBackup(b);
    expect(await getSettings()).toMatchObject({ restSeconds: 75, theme: 'dark' });
  });

  it('laat nooit twee workouts tegelijk open staan', async () => {
    await db.workouts.add(workout('oud'));
    const b = await copy();
    await db.workouts.clear();
    await db.workouts.add(workout('nu'));
    await restoreBackup(b);
    expect(await open()).toEqual(['nu']);
    // De afgevinkte set uit de back-up gaat niet verloren.
    expect((await db.workouts.get('oud'))!.exercises[0].sets).toHaveLength(1);
  });

  it('heropent geen workout die hier al is afgerond', async () => {
    await db.workouts.add(workout('w'));
    const b = await copy();
    await db.workouts.put(workout('w', { endedAt: 5000 }));
    await restoreBackup(b);
    expect((await db.workouts.get('w'))!.endedAt).toBe(5000);
  });

  it('zet een open workout terug op een leeg toestel', async () => {
    await db.workouts.add(workout('w'));
    const b = await copy();
    await db.workouts.clear();
    await restoreBackup(b);
    expect(await open()).toEqual(['w']);
  });

  it('onthoudt na terugzetten de datum van die back-up', async () => {
    const b = await copy();
    await restoreBackup({ ...b, exportedAt: '2030-01-05T12:00:00.000Z' });
    expect((await getSettings()).lastBackupAt).toBe(Date.parse('2030-01-05T12:00:00.000Z'));
  });

  it('telt kalenderdagen sinds de laatste back-up', () => {
    const at = (d: number, h: number) => new Date(2030, 0, d, h).getTime();
    expect(daysSinceBackup(undefined)).toBeNull();
    expect(daysSinceBackup(at(1, 23), at(2, 1))).toBe(1);
    expect(daysSinceBackup(at(1, 1), at(15, 1))).toBe(14);
  });
});
