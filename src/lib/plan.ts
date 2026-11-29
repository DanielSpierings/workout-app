import type { ExercisePlan } from '../types';
import { formatClock } from './format';

const num = (n: number) => String(n).replace('.', ',');

/** RPE of RPE-bereik als tekst: "8", "7–8". */
export function formatRpe(min: number, max?: number): string {
  return max != null && max !== min ? `${num(min)}–${num(max)}` : num(min);
}

/** Doel-RPE voor de progressie-engine: het midden van het bereik (7–8 → 7,5). */
export function plannedRpe(plan?: ExercisePlan): { early: number; last: number; label: string } | undefined {
  const mid = (min: number, max?: number) => (max != null ? (min + max) / 2 : min);
  const early = plan?.rpe != null ? mid(plan.rpe, plan.rpeMax) : undefined;
  const last = plan?.lastSetRpe != null ? mid(plan.lastSetRpe, plan.lastSetRpeMax) : undefined;
  if (early == null && last == null) return undefined;
  const e = plan!.rpe != null ? formatRpe(plan!.rpe, plan!.rpeMax) : null;
  const l = plan!.lastSetRpe != null ? formatRpe(plan!.lastSetRpe, plan!.lastSetRpeMax) : null;
  const label = e && l && e !== l ? `${e}, laatste set ${l}` : e ?? `laatste set ${l}`;
  return { early: early ?? last!, last: last ?? early!, label };
}

/** De RPE-doelen van een planning, bv. "RPE 7–8 → 9" (vroege sets → laatste set). */
export function describeRpe(plan: ExercisePlan): string {
  const early = plan.rpe != null ? formatRpe(plan.rpe, plan.rpeMax) : null;
  const last = plan.lastSetRpe != null ? formatRpe(plan.lastSetRpe, plan.lastSetRpeMax) : null;
  if (early && last && early !== last) return `RPE ${early} → ${last}`;
  if (early) return `RPE ${early}`;
  if (last) return `RPE laatste set ${last}`;
  return '';
}

/** Korte samenvatting van een planning, bv. "3 × 6–8 · RPE 7–8 → 9 · rust 2:00". */
export function describePlan(
  plan: ExercisePlan,
  fallback?: { repMin: number; repMax: number },
  show: { rest?: boolean; warmup?: boolean } = {},
): string {
  const parts: string[] = [];
  const min = plan.repMin ?? fallback?.repMin;
  const max = plan.repMax ?? fallback?.repMax;
  parts.push(min != null ? `${plan.sets} × ${min}${max != null && max !== min ? `–${max}` : ''}` : `${plan.sets} sets`);
  const rpe = describeRpe(plan);
  if (rpe) parts.push(rpe);
  if (show.rest !== false && plan.restSeconds) {
    parts.push(`rust ${formatClock(plan.restSeconds)}${plan.roundRestSeconds ? `, na ronde ${formatClock(plan.roundRestSeconds)}` : ''}`);
  }
  if (show.warmup !== false && plan.warmupSets) parts.push('opwarmset');
  return parts.join(' · ');
}

/** Ruimt de RPE op bij het opslaan: alleen 1–10, en een bovengrens alleen als die hoger is dan de ondergrens. */
export function cleanRpe<T extends ExercisePlan>(e: T): T {
  const ok = (v?: number) => (v != null && v >= 1 && v <= 10 ? v : undefined);
  const pair = (min?: number, max?: number): [number | undefined, number | undefined] => {
    const lo = ok(min) ?? ok(max);
    const hi = ok(min) != null ? ok(max) : undefined;
    return [lo, lo != null && hi != null && hi > lo ? hi : undefined];
  };
  const [rpe, rpeMax] = pair(e.rpe, e.rpeMax);
  const [lastSetRpe, lastSetRpeMax] = pair(e.lastSetRpe, e.lastSetRpeMax);
  return { ...e, rpe, rpeMax, lastSetRpe, lastSetRpeMax };
}

/** Letter voor een supersetgroep: 1 → A, 2 → B. */
export function supersetLabel(group: number): string {
  return String.fromCharCode(64 + Math.max(1, Math.min(group, 26)));
}
