import { db } from '../db';
import type { BodyEntry, DayLog, LoggedMeal, Meal, MealKind, NutritionGoals } from '../types';

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

/** Lokale datum als sleutel; toISOString zou rond middernacht de verkeerde dag geven. */
export function dayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Dagnummer zonder tijdzone of zomertijd, om verschillen in hele dagen te rekenen. */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY);
}

export function addDays(key: string, n: number): string {
  return new Date((dayNumber(key) + n) * DAY).toISOString().slice(0, 10);
}

/** De `n` dagen tot en met `end`, oudste eerst. */
export function lastDays(end: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(end, i - n + 1));
}

const isDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && addDays(s, 0) === s;

/* ---------- Eiwit per dag ---------- */

export function dayTotals(log?: DayLog): { protein: number; kcal: number } {
  return (log?.items ?? []).reduce((t, i) => ({ protein: t.protein + i.protein, kcal: t.kcal + i.kcal }), { protein: 0, kcal: 0 });
}

/** Een paar gram onder je doel maakt niet uit; vanaf 90% telt de dag als gehaald. */
export const proteinReached = (protein: number, target: number): boolean => protein >= target * 0.9;

/** Van deze momenten kan er één optie tegelijk aan staan. */
export const pickOne = (kind: MealKind): boolean => kind === 'breakfast' || kind === 'lunch' || kind === 'dinner';

/** Vinkt een maaltijd aan of uit. */
export function toggleItem(items: LoggedMeal[], meal: Meal, id: string): LoggedMeal[] {
  if (items.some((i) => i.mealId === meal.id)) return items.filter((i) => i.mealId !== meal.id);
  const rest = pickOne(meal.kind) ? items.filter((i) => i.kind !== meal.kind) : items;
  return [...rest, { id, mealId: meal.id, name: meal.name, protein: meal.protein, kcal: meal.kcal, kind: meal.kind }];
}

/** Past één dag aan binnen een transactie, zodat snel achter elkaar tikken niets kwijtraakt. */
export async function updateDay(date: string, change: (items: LoggedMeal[]) => LoggedMeal[]): Promise<void> {
  await db.transaction('rw', db.days, async () => {
    const items = change((await db.days.get(date))?.items ?? []);
    if (items.length) await db.days.put({ date, items });
    else await db.days.delete(date);
  });
}

/* ---------- Gewicht ---------- */

export interface WeightPoint { date: string; weight: number }

export function weights(entries: BodyEntry[]): WeightPoint[] {
  return entries
    .filter((e): e is BodyEntry & { weight: number } => e.weight != null)
    .map((e) => ({ date: e.date, weight: e.weight }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Trendgewicht: gewogen gemiddelde waarin een meting van tien dagen geleden nog ~37% meetelt.
 * Rekent met dagen in plaats van metingen, dus overgeslagen dagen zijn geen probleem.
 */
export function weightTrend(points: WeightPoint[], tau = 10): WeightPoint[] {
  let sum = 0, total = 0, prev = 0;
  return points.map((p, i) => {
    const day = dayNumber(p.date);
    const decay = i ? Math.exp(-(day - prev) / tau) : 0;
    sum = sum * decay + p.weight;
    total = total * decay + 1;
    prev = day;
    return { date: p.date, weight: sum / total };
  });
}

export const MIN_START_ENTRIES = 3;

/** Startgewicht: gemiddelde van je eerste week wegen; null zolang er te weinig metingen zijn. */
export function startWeight(points: WeightPoint[]): number | null {
  if (!points.length) return null;
  const first = dayNumber(points[0].date);
  const week = points.filter((p) => dayNumber(p.date) - first < 7);
  return week.length >= MIN_START_ENTRIES ? week.reduce((s, p) => s + p.weight, 0) / week.length : null;
}

/**
 * Verandering in kg per maand (30 dagen) over de laatste zes weken; null bij te weinig metingen.
 * Neemt de mediaan van de hellingen tussen alle paren (Theil–Sen), zodat één uitschieter de uitkomst niet omdraait.
 */
export function monthlyChange(points: WeightPoint[]): number | null {
  if (!points.length) return null;
  const end = dayNumber(points[points.length - 1].date);
  const recent = points.map((p) => ({ x: dayNumber(p.date), y: p.weight })).filter((p) => end - p.x < 42);
  if (recent.length < 10 || end - recent[0].x < 20) return null;
  const slopes = recent.flatMap((a, i) => recent.slice(i + 1).map((b) => (b.y - a.y) / (b.x - a.x))).sort((a, b) => a - b);
  const mid = slopes.length >> 1;
  return (slopes.length % 2 ? slopes[mid] : (slopes[mid - 1] + slopes[mid]) / 2) * 30;
}

/** Doellijn van je startgewicht naar je doel, met eventueel een knik op het tussenpunt. */
export function goalLine(points: WeightPoint[], goals?: NutritionGoals): WeightPoint[] {
  const start = startWeight(points);
  if (start == null || goals?.goalWeight == null || !goals.goalDate || goals.goalDate <= points[0].date) return [];
  const from = points[0].date;
  const gain = goals.goalWeight - start;
  const w = goals.waypoint;
  return [
    { date: from, weight: start },
    ...(w && w.date > from && w.date < goals.goalDate ? [{ date: w.date, weight: start + gain * w.share }] : []),
    { date: goals.goalDate, weight: goals.goalWeight },
  ];
}

/** Waarde van een lijn op een datum; buiten de lijn geldt het dichtstbijzijnde uiteinde. */
export function valueAt(line: WeightPoint[], date: string): number | null {
  if (!line.length) return null;
  if (date <= line[0].date) return line[0].weight;
  for (let i = 1; i < line.length; i++) {
    if (date <= line[i].date) {
      const a = line[i - 1], b = line[i];
      const f = (dayNumber(date) - dayNumber(a.date)) / (dayNumber(b.date) - dayNumber(a.date));
      return a.weight + (b.weight - a.weight) * f;
    }
  }
  return line[line.length - 1].weight;
}

/** Verschil in taille tussen de eerste en de laatste meting. */
export function waistChange(entries: BodyEntry[]): number | null {
  const list = entries.filter((e) => e.waist != null).sort((a, b) => a.date.localeCompare(b.date));
  return list.length >= 2 ? list[list.length - 1].waist! - list[0].waist! : null;
}

/** Bewaart gewicht en/of taille; een veld dat je leeg laat, blijft zoals het was. */
export async function saveBody(date: string, values: { weight?: number | null; waist?: number | null }): Promise<void> {
  await db.transaction('rw', db.body, async () => {
    const next: BodyEntry = { ...(await db.body.get(date)), date };
    if (values.weight != null) next.weight = values.weight;
    if (values.waist != null) next.waist = values.waist;
    if (next.weight != null || next.waist != null) await db.body.put(next);
  });
}

export const validWeight = (n: number | null | undefined): n is number => n != null && n >= 30 && n <= 300;
export const validWaist = (n: number | null | undefined): n is number => n != null && n >= 40 && n <= 200;

/* ---------- Instellen ---------- */

/** Volgorde waarin de momenten op het scherm staan. */
export const KIND_ORDER: MealKind[] = ['fixed', 'breakfast', 'lunch', 'snack', 'dinner', 'extra'];
export const KIND_LABELS: Record<MealKind, string> = {
  fixed: 'Vaste maaltijden', breakfast: 'Ontbijt', lunch: 'Lunch', snack: 'Tussendoor', dinner: 'Avondeten', extra: 'Extra',
};

export const STARTER_MEALS: Omit<Meal, 'id'>[] = [
  { name: 'Yoghurt met muesli en fruit', note: '250 g yoghurt, 40 g muesli, 1 banaan', protein: 15, kcal: 400, kind: 'breakfast', order: 0 },
  { name: 'Boterhammen met beleg', note: '3 sneetjes volkorenbrood met beleg', protein: 20, kcal: 450, kind: 'lunch', order: 1 },
  { name: '2 stuks fruit', note: 'Bijvoorbeeld een appel en een banaan', protein: 2, kcal: 180, kind: 'snack', order: 2 },
  { name: 'Thuis gekookt', note: 'Ruime portie met een duidelijke eiwitbron', protein: 30, kcal: 850, kind: 'dinner', order: 3 },
  { name: 'Buiten de deur, normaal', note: 'Met een eiwitbron erin', protein: 20, kcal: 800, kind: 'dinner', order: 4 },
  { name: 'Buiten de deur, weinig eiwit', note: 'Vooral pasta, brood of groente', protein: 10, kcal: 700, kind: 'dinner', order: 5 },
  { name: 'Eiwitshake', note: '1 schep eiwitpoeder (30 g) met water', protein: 22, kcal: 115, kind: 'extra', order: 6 },
];

export interface NutritionSetup { goals: NutritionGoals; meals: Omit<Meal, 'id'>[] }

const num = (v: unknown, label: string, min: number, max: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Error(`${label} klopt niet (verwacht ${min}–${max}).`);
  return v;
};
const optional = <T,>(v: unknown, read: (v: unknown) => T): T | undefined => (v == null ? undefined : read(v));

/** Leest geplakte voedingsinstellingen. De persoonlijke waarden staan zo niet in de (openbare) code. */
export function parseSetup(text: string): NutritionSetup {
  let raw: unknown;
  try {
    // iOS maakt bij plakken soms krulaanhalingstekens van rechte.
    raw = JSON.parse(text.trim().replace(/[“”„]/g, '"'));
  } catch {
    throw new Error('Dit is geen geldige tekst met instellingen. Kopieer het hele blok, van { tot en met }.');
  }
  const r = raw as { voeding_version?: unknown; goals?: Record<string, unknown>; meals?: unknown } | null;
  if (r?.voeding_version !== 1 || !r.goals || !Array.isArray(r.meals) || !r.meals.length) throw new Error('Dit zijn geen voedingsinstellingen voor deze app.');
  const g = r.goals;
  const date = (v: unknown) => {
    if (!isDate(v)) throw new Error('Een datum klopt niet (verwacht JJJJ-MM-DD).');
    return v;
  };
  const goals: NutritionGoals = {
    id: 'goals',
    protein: num(g.protein, 'Eiwitdoel', 20, 400),
    kcal: optional(g.kcal, (v) => num(v, 'Kcal', 800, 8000)),
    goalWeight: optional(g.goalWeight, (v) => num(v, 'Doelgewicht', 30, 300)),
    goalDate: optional(g.goalDate, date),
    waistMax: optional(g.waistMax, (v) => num(v, 'Taille', 0, 50)),
    waypoint: optional(g.waypoint, (v) => {
      const w = v as { date?: unknown; share?: unknown };
      return { date: date(w.date), share: num(w.share, 'Tussenpunt', 0, 1) };
    }),
  };
  const meals = r.meals.map((m: Record<string, unknown>, order: number) => {
    if (typeof m?.name !== 'string' || !m.name.trim()) throw new Error('Een maaltijd heeft geen naam.');
    return {
      name: m.name.trim(),
      protein: num(m.protein, `Eiwit bij ${m.name}`, 0, 300),
      kcal: num(m.kcal, `Kcal bij ${m.name}`, 0, 5000),
      note: typeof m.note === 'string' && m.note.trim() ? m.note.trim() : undefined,
      kind: KIND_ORDER.includes(m.kind as MealKind) ? (m.kind as MealKind) : ('fixed' as const),
      order,
    };
  });
  return { goals, meals };
}

/** Vervangt doelen en maaltijden. Wat je al hebt afgevinkt of gemeten, blijft staan. */
export async function applySetup(setup: NutritionSetup): Promise<void> {
  await db.transaction('rw', db.goals, db.meals, async () => {
    // Zelfde naam houdt zijn id, zodat vinkjes van vandaag blijven kloppen.
    const ids = new Map((await db.meals.toArray()).map((m) => [m.name, m.id]));
    await db.meals.clear();
    await db.meals.bulkAdd(setup.meals.map((m) => {
      const id = ids.get(m.name) ?? crypto.randomUUID();
      ids.delete(m.name);
      return { ...m, id };
    }));
    await db.goals.put(setup.goals);
  });
}
