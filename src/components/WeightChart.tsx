import { useState, type PointerEvent } from 'react';
import { formatNumber } from '../lib/format';
import { dayNumber, valueAt, type WeightPoint } from '../lib/nutrition';

const W = 340, H = 200, LEFT = 30, RIGHT = 8, TOP = 10, BOTTOM = 22;
const label = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });

/** Metingen als stippen, de trend als lijn en je doel als stippellijn. Tik of sleep om waarden af te lezen. */
export function WeightChart({ points, trend, goal }: { points: WeightPoint[]; trend: WeightPoint[]; goal: WeightPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) return <div className="empty small">Na twee metingen zie je hier je verloop.</div>;

  const from = dayNumber(points[0].date);
  const to = Math.max(from + 1, dayNumber(points[points.length - 1].date));
  const lastDate = points[points.length - 1].date;
  // Alleen het deel van de doellijn dat binnen de periode valt.
  const goalPart = goal.length
    ? [{ date: points[0].date, weight: valueAt(goal, points[0].date)! }, ...goal.filter((p) => p.date > points[0].date && p.date < lastDate), { date: lastDate, weight: valueAt(goal, lastDate)! }]
    : [];
  const ys = [...points, ...goalPart].map((p) => p.weight);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y1 - y0 < 2) { const mid = (y0 + y1) / 2; y0 = mid - 1; y1 = mid + 1; }
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => (y1 - y0) / s <= 4) ?? 100;
  y0 = Math.floor(y0 / step) * step;
  y1 = Math.ceil(y1 / step) * step;
  const ticks = Array.from({ length: Math.round((y1 - y0) / step) + 1 }, (_, i) => y0 + i * step);

  const sx = (key: string) => LEFT + ((dayNumber(key) - from) / (to - from)) * (W - LEFT - RIGHT);
  const sy = (v: number) => TOP + (1 - (v - y0) / (y1 - y0)) * (H - TOP - BOTTOM);
  const path = (line: WeightPoint[]) => line.map((p, i) => `${i ? 'L' : 'M'}${sx(p.date).toFixed(1)},${sy(p.weight).toFixed(1)}`).join(' ');

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    setActive(points.reduce((best, p, i) => (Math.abs(sx(p.date) - x) < Math.abs(sx(points[best].date) - x) ? i : best), 0));
  };
  const i = active != null && active < points.length ? active : points.length - 1;
  const goalAt = goalPart.length ? valueAt(goalPart, points[i].date) : null;

  return (
    <div className="chart">
      <div className="chart-read small" aria-live="polite">
        <span className="muted">{label(points[i].date)}</span>
        <span><i className="key dot" /> Meting <b>{formatNumber(points[i].weight)}</b></span>
        <span><i className="key line" /> Trend <b>{formatNumber(trend[i].weight)}</b></span>
        {goalAt != null && <span><i className="key dash" /> Doel <b>{formatNumber(goalAt)}</b></span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Gewicht van ${label(points[0].date)} tot ${label(lastDate)}, trend nu ${formatNumber(trend[trend.length - 1].weight)} kg`}
        style={{ touchAction: 'pan-y' }} onPointerDown={pick} onPointerMove={pick}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={LEFT} x2={W - RIGHT} y1={sy(t)} y2={sy(t)} stroke="var(--border)" strokeWidth="0.75" />
            <text x={LEFT - 6} y={sy(t) + 3.5} textAnchor="end" fontSize="10.5" fill="var(--muted)">{formatNumber(t)}</text>
          </g>
        ))}
        {active != null && <line x1={sx(points[i].date)} x2={sx(points[i].date)} y1={TOP} y2={H - BOTTOM} stroke="var(--icon)" strokeWidth="1" />}
        {goalPart.length > 0 && <path d={path(goalPart)} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 4" />}
        {points.map((p) => <circle key={p.date} cx={sx(p.date)} cy={sy(p.weight)} r={points.length > 60 ? 1.75 : 2.5} fill="var(--icon)" opacity="0.6" />)}
        <path d={path(trend)} fill="none" stroke="var(--accent-text)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={sx(points[i].date)} cy={sy(trend[i].weight)} r="4.5" fill="var(--accent-text)" stroke="var(--surface)" strokeWidth="2" />
        <text x={LEFT} y={H - 5} fontSize="10.5" fill="var(--muted)">{label(points[0].date)}</text>
        <text x={W - RIGHT} y={H - 5} textAnchor="end" fontSize="10.5" fill="var(--muted)">{label(lastDate)}</text>
      </svg>
    </div>
  );
}
