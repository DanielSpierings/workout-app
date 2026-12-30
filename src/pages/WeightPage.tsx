import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db';
import type { BodyEntry } from '../types';
import { confirmDialog } from '../components/Confirm';
import { IconTrash } from '../components/Icons';
import { NumInput } from '../components/NumInput';
import { toast } from '../components/Toast';
import { WeightChart } from '../components/WeightChart';
import { formatNumber } from '../lib/format';
import { addDays, dayKey, goalLine, monthlyChange, saveBody, startWeight, validWaist, validWeight, valueAt, waistChange, weights, weightTrend } from '../lib/nutrition';
import { useToday } from '../lib/useToday';
import { back } from '../router';

const signed = (n: number, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatNumber(Math.abs(n), digits)}`;
const RANGES = [[90, '3 maanden'], [365, 'Jaar'], [0, 'Alles']] as const;

export function WeightPage() {
  const entries = useLiveQuery(() => db.body.orderBy('date').toArray(), []);
  const goals = useLiveQuery(async () => (await db.goals.get('goals')) ?? null, []);
  // Leeg = vandaag, zodat de datum meeloopt als de pagina 's nachts open blijft staan.
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const [weight, setWeight] = useState<number | null>(null);
  const [waist, setWaist] = useState<number | null>(null);
  const [range, setRange] = useState<number>(90);
  const [limit, setLimit] = useState(14);
  if (!entries || goals === undefined) return null;

  const all = weights(entries);
  const trend = weightTrend(all);
  const now = trend.at(-1);
  const start = startWeight(all);
  const change = monthlyChange(all);
  const waistDiff = waistChange(entries);
  const goal = goalLine(all, goals ?? undefined);
  const goalNow = now ? valueAt(goal, now.date) : null;
  // De trend wordt over alles berekend en daarna pas ingekort, zodat het begin van de periode klopt.
  const since = range ? addDays(dayKey(), -range) : '';
  const shown = all.map((p, i) => ({ p, t: trend[i] })).filter(({ p }) => p.date >= since);
  const waistOver = waistDiff != null && goals?.waistMax != null && waistDiff > goals.waistMax;

  const save = async () => {
    if (!date || date > dayKey()) return toast('Kies vandaag of een eerdere datum.');
    if (weight != null && !validWeight(weight)) return toast('Vul een gewicht in tussen 30 en 300 kg.');
    if (waist != null && !validWaist(waist)) return toast('Vul een taille in tussen 40 en 200 cm.');
    await saveBody(date, { weight, waist });
    setPicked(null);
    setWeight(null);
    setWaist(null);
    toast('Meting bewaard.');
  };
  const remove = async (e: BodyEntry) => {
    if (!(await confirmDialog({ title: 'Meting verwijderen?', message: `De meting van ${long(e.date)} verdwijnt.`, confirmLabel: 'Verwijderen', danger: true }))) return;
    await db.body.delete(e.date);
  };

  return (
    <>
      <header className="page"><button className="btn ghost" onClick={() => back('food')}>‹ Terug</button></header>
      <h1 style={{ marginBottom: 16 }}>Gewicht</h1>

      <form className="card stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="row">
          <div className="grow"><label className="lbl">Gewicht (kg)</label><NumInput className="field" aria-label="Gewicht in kg" value={weight} onChange={setWeight} /></div>
          <div className="grow"><label className="lbl">Taille (cm)</label><NumInput className="field" aria-label="Taille in cm" value={waist} onChange={setWaist} /></div>
        </div>
        <div><label className="lbl" htmlFor="body-date">Datum</label><input id="body-date" className="field" type="date" max={today} value={date} onChange={(e) => setPicked(e.target.value === today ? null : e.target.value)} /></div>
        <button className="btn primary block" type="submit" disabled={weight == null && waist == null}>Bewaren</button>
        <p className="small muted" style={{ margin: 0 }}>Weeg je ’s ochtends na het toilet, 3 à 4 keer per week. Meet je taille één keer per maand, ter hoogte van je navel.</p>
      </form>

      <h2>Verloop</h2>
      <div className="stats">
        <Stat v={now ? `${formatNumber(now.weight)} kg` : '–'} l={goalNow != null ? `trend nu · doellijn ${formatNumber(goalNow)} kg` : 'trend nu'} />
        <Stat v={change != null ? `${signed(change)} kg` : '–'} l={change != null ? 'per maand (laatste 6 weken)' : 'per maand: na 3 weken en 10 metingen'} />
        <Stat v={start != null ? `${formatNumber(start)} kg` : '–'} l={start != null ? 'startgewicht (gem. eerste week)' : 'startgewicht: na 3 metingen'} />
        <Stat v={waistDiff != null ? `${signed(waistDiff)} cm` : '–'} l={`taille${goals?.waistMax != null ? ` · maximaal +${formatNumber(goals.waistMax)} cm` : ''}`} warn={waistOver} />
      </div>
      <div className="card" style={{ marginTop: 8 }}>
        <div className="chips" style={{ marginBottom: 8 }}>
          {RANGES.map(([d, l]) => <button key={d} className={`chip ${range === d ? 'on' : ''}`} onClick={() => setRange(d)}>{l}</button>)}
        </div>
        <WeightChart key={range} points={shown.map((s) => s.p)} trend={shown.map((s) => s.t)} goal={goal} />
      </div>

      {entries.length > 0 && (
        <>
          <h2>Metingen</h2>
          <div className="card meals">
            {[...entries].reverse().slice(0, limit).map((e) => (
              <div key={e.date} className="meal">
                <span className="grow">{long(e.date)}</span>
                <span>{[e.weight != null && `${formatNumber(e.weight)} kg`, e.waist != null && `${formatNumber(e.waist)} cm`].filter(Boolean).join(' · ')}</span>
                <button className="btn icon" aria-label={`Meting van ${long(e.date)} verwijderen`} onClick={() => void remove(e)}><IconTrash size={20} /></button>
              </div>
            ))}
          </div>
          {entries.length > limit && <button className="btn block" style={{ marginTop: 8 }} onClick={() => setLimit((l) => l + 30)}>Meer laden ({entries.length - limit})</button>}
        </>
      )}
    </>
  );
}

const long = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });

function Stat({ v, l, warn }: { v: string; l: string; warn?: boolean }) {
  return <div className="stat"><div className="v">{v}</div><div className="l">{l}</div>{warn && <span className="badge warn">Boven je grens</span>}</div>;
}
