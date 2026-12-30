import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, WorkoutDB } from '../db';
import type { Meal } from '../types';
import { exportBackup, restoreBackup, type Backup } from './backup';
import {
  addDays, applySetup, dayKey, dayTotals, goalLine, lastDays, monthlyChange, parseSetup, proteinReached, saveBody,
  startWeight, STARTER_MEALS, toggleItem, updateDay, valueAt, waistChange, weightTrend, type WeightPoint,
} from './nutrition';

const meal = (id: string, kind: Meal['kind'] = 'fixed', protein = 30): Meal => ({ id, name: id, protein, kcal: 500, kind, order: 0 });
const series = (n: number, f: (i: number) => number, from = '2030-01-01', every = 1): WeightPoint[] =>
  Array.from({ length: n }, (_, i) => ({ date: addDays(from, i * every), weight: f(i * every) }));
const setupText = JSON.stringify({
  voeding_version: 1,
  goals: { protein: 120, kcal: 2600, goalWeight: 86, goalDate: '2030-12-31', waistMax: 3, waypoint: { date: '2030-05-01', share: 0.25 } },
  meals: [{ name: 'Ontbijt', protein: 30, kcal: 600 }, { name: 'Thuis', protein: 30, kcal: 850, kind: 'dinner' }],
});

beforeEach(async () => {
  await Promise.all([db.meals.clear(), db.days.clear(), db.body.clear(), db.goals.clear(), db.workouts.clear()]);
});

describe('datums', () => {
  it('gebruikt de lokale dag en telt goed over maand, jaar en zomertijd', () => {
    expect(dayKey(new Date(2030, 0, 5, 0, 10))).toBe('2030-01-05');
    expect(dayKey(new Date(2030, 0, 5, 23, 50))).toBe('2030-01-05');
    expect(addDays('2030-12-31', 1)).toBe('2031-01-01');
    expect(addDays('2030-03-31', 1)).toBe('2030-04-01');
    expect(lastDays('2030-03-02', 3)).toEqual(['2030-02-28', '2030-03-01', '2030-03-02']);
  });
});

describe('afvinken', () => {
  it('zet een maaltijd aan en weer uit', () => {
    const on = toggleItem([], meal('a'), '1');
    expect(dayTotals({ date: '', items: on })).toEqual({ protein: 30, kcal: 500 });
    expect(toggleItem(on, meal('a'), '2')).toEqual([]);
  });

  it('laat maar één avondmaaltijd toe', () => {
    let items = toggleItem([], meal('ontbijt'), '1');
    items = toggleItem(items, meal('thuis', 'dinner'), '2');
    items = toggleItem(items, meal('buiten', 'dinner', 20), '3');
    expect(items.map((i) => i.mealId)).toEqual(['ontbijt', 'buiten']);
  });

  it('kiest één ontbijt en één lunch, maar laat tussendoortjes los', () => {
    let items = toggleItem([], meal('a', 'breakfast'), '1');
    items = toggleItem(items, meal('b', 'breakfast'), '2');
    items = toggleItem(items, meal('c', 'lunch'), '3');
    items = toggleItem(items, meal('d', 'snack'), '4');
    items = toggleItem(items, meal('e', 'snack'), '5');
    expect(items.map((i) => i.mealId)).toEqual(['b', 'c', 'd', 'e']);
  });

  it('raakt niets kwijt bij snel achter elkaar tikken en ruimt een lege dag op', async () => {
    await Promise.all(['a', 'b', 'c'].map((id) => updateDay('2030-01-01', (l) => toggleItem(l, meal(id), id))));
    expect((await db.days.get('2030-01-01'))?.items).toHaveLength(3);
    await updateDay('2030-01-01', () => []);
    expect(await db.days.count()).toBe(0);
  });

  it('telt een dag vanaf 90% als gehaald', () => {
    expect(proteinReached(112, 125)).toBe(false);
    expect(proteinReached(113, 125)).toBe(true);
  });
});

describe('gewicht', () => {
  it('dempt een uitschieter en volgt een blijvende verandering', () => {
    const spike = series(20, (i) => (i === 19 ? 82 : 80));
    expect(weightTrend(spike).at(-1)!.weight).toBeLessThan(80.4);
    const step = series(60, (i) => (i < 20 ? 80 : 82));
    expect(weightTrend(step).at(-1)!.weight).toBeGreaterThan(81.9);
    expect(weightTrend([{ date: '2030-01-01', weight: 80 }])[0].weight).toBe(80);
  });

  it('neemt de eerste zeven dagen als startgewicht, vanaf drie metingen', () => {
    expect(startWeight(series(2, () => 80))).toBeNull();
    expect(startWeight(series(30, (i) => (i < 7 ? 80 : 99)))).toBeCloseTo(80);
  });

  it('berekent de verandering per maand, ook met overgeslagen dagen', () => {
    expect(monthlyChange(series(28, (i) => 80 + i * 0.02))).toBeCloseTo(0.6);
    expect(monthlyChange(series(14, (i) => 80 + i * 0.02, '2030-01-01', 2))).toBeCloseTo(0.6);
    expect(monthlyChange(series(19, () => 80))).toBeNull();
    expect(monthlyChange(series(5, () => 80, '2030-01-01', 7))).toBeNull();
  });

  it('laat de verandering per maand niet omdraaien door één uitschieter', () => {
    const rising = series(21, (i) => 80 + i * 0.017 + Math.sin(i * 2.3) * 0.4, '2030-01-01', 2);
    const outlier = [...rising.slice(0, -1), { ...rising.at(-1)!, weight: 79 }];
    expect(monthlyChange(outlier)!).toBeGreaterThan(0.2);
    expect(monthlyChange(outlier)!).toBeLessThan(0.8);
  });

  it('tekent de doellijn met een knik op het tussenpunt', () => {
    const { goals } = parseSetup(setupText);
    const line = goalLine(series(7, () => 82), goals);
    expect(line.map((p) => p.weight)).toEqual([82, 83, 86]);
    expect(valueAt(line, '2030-05-01')).toBe(83);
    expect(valueAt(line, '2029-01-01')).toBe(82);
    expect(valueAt(line, '2031-06-01')).toBe(86);
    expect(goalLine(series(1, () => 82), goals)).toEqual([]);
  });

  it('bewaart gewicht en taille op dezelfde dag zonder elkaar te wissen', async () => {
    await saveBody('2030-01-01', { weight: 80 });
    await saveBody('2030-01-01', { waist: 85, weight: null });
    expect(await db.body.get('2030-01-01')).toEqual({ date: '2030-01-01', weight: 80, waist: 85 });
    await saveBody('2030-02-01', { waist: 86.5 });
    expect(waistChange(await db.body.toArray())).toBe(1.5);
  });
});

describe('instellingen plakken', () => {
  it('neemt doelen en maaltijden over, ook met krulaanhalingstekens', () => {
    const s = parseSetup(`\n${setupText.replace(/"/g, '”')} `);
    expect(s.goals.protein).toBe(120);
    expect(s.meals.map((m) => [m.name, m.kind, m.order])).toEqual([['Ontbijt', 'fixed', 0], ['Thuis', 'dinner', 1]]);
  });

  it('leest moment en ingrediënten, en valt terug op een vaste maaltijd', () => {
    const s = parseSetup(JSON.stringify({ voeding_version: 1, goals: { protein: 120 }, meals: [
      { name: 'Shake', note: ' 1 schep ', protein: 22, kcal: 115, kind: 'extra' },
      { name: 'Raar', note: '', protein: 1, kcal: 1, kind: 'brunch' },
    ] }));
    expect(s.meals.map((m) => [m.kind, m.note])).toEqual([['extra', '1 schep'], ['fixed', undefined]]);
  });

  it('weigert onzin met een duidelijke melding', () => {
    expect(() => parseSetup('hallo')).toThrow(/geldige tekst/);
    expect(() => parseSetup('{}')).toThrow(/geen voedingsinstellingen/);
    expect(() => parseSetup('null')).toThrow(/geen voedingsinstellingen/);
    expect(() => parseSetup(setupText.replace('"protein":120', '"protein":"veel"'))).toThrow(/Eiwitdoel/);
    expect(() => parseSetup(setupText.replace('2030-12-31', '2030-02-31'))).toThrow(/datum/);
  });

  it('houdt vinkjes heel bij opnieuw instellen', async () => {
    await applySetup(parseSetup(setupText));
    const before = await db.meals.where('order').equals(0).first();
    await updateDay('2030-01-01', (l) => toggleItem(l, before!, 'x'));
    await applySetup(parseSetup(setupText.replace('"protein":30,"kcal":600', '"protein":35,"kcal":600')));
    const after = await db.meals.where('order').equals(0).first();
    expect([after!.id, after!.protein]).toEqual([before!.id, 35]);
    expect((await db.days.get('2030-01-01'))!.items[0].protein).toBe(30);
  });

  it('kan twee maaltijden met dezelfde naam aan', async () => {
    const twice = { ...parseSetup(setupText), meals: [STARTER_MEALS[0], { ...STARTER_MEALS[0], order: 1 }] };
    await applySetup(twice);
    await applySetup(twice);
    expect(await db.meals.count()).toBe(2);
  });
});

describe('back-up en upgrade', () => {
  it('neemt voeding en gewicht mee en zet ze terug', async () => {
    await applySetup(parseSetup(setupText));
    await updateDay('2030-01-01', (l) => toggleItem(l, meal('a'), '1'));
    await saveBody('2030-01-01', { weight: 80 });
    const b = JSON.parse(JSON.stringify(await exportBackup())) as Backup;
    await Promise.all([db.meals.clear(), db.days.clear(), db.body.clear(), db.goals.clear()]);
    await restoreBackup(b);
    const again = await exportBackup();
    expect([again.meals, again.days, again.body, again.goals]).toEqual([b.meals, b.days, b.body, b.goals]);
    expect(b.meals).toHaveLength(2);
  });

  it('zet een oude back-up zonder voeding terug en laat bestaande metingen staan', async () => {
    await saveBody('2030-01-01', { weight: 80 });
    const { meals: _m, days: _d, body: _b, goals: _g, ...old } = await exportBackup();
    await restoreBackup({ ...old, workouts: [{ id: 'w', name: 'Oud', startedAt: 0, endedAt: 1, exercises: [] }] });
    expect(await db.workouts.count()).toBe(1);
    expect(await db.body.count()).toBe(1);
  });

  it('behoudt workouts als een bestaande database naar versie 2 gaat', async () => {
    db.close();
    const name = db.name;
    await Dexie.delete(name);
    const old = new Dexie(name);
    old.version(1).stores({ exercises: 'id, name, muscle', workouts: 'id, startedAt, endedAt, templateId', templates: 'id, name, updatedAt', settings: 'id' });
    await old.table('workouts').add({ id: 'w', name: 'Oud', startedAt: 0, endedAt: 1, exercises: [] });
    old.close();
    const next = new WorkoutDB();
    expect((await next.workouts.toArray()).map((w) => w.name)).toEqual(['Oud']);
    expect(await next.meals.count()).toBe(0);
    next.close();
  });
});
