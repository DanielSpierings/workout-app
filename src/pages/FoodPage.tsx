import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, uid } from '../db';
import type { LoggedMeal, Meal } from '../types';
import { FoodSetup } from '../components/FoodSetup';
import { IconCheck, IconPlus, IconTrash } from '../components/Icons';
import { NumInput } from '../components/NumInput';
import { Sheet } from '../components/Sheet';
import { toast } from '../components/Toast';
import { formatNumber } from '../lib/format';
import { dayTotals, KIND_LABELS, KIND_ORDER, lastDays, pickOne, proteinReached, saveBody, toggleItem, updateDay, validWeight, weights, weightTrend } from '../lib/nutrition';
import { useToday } from '../lib/useToday';
import { go } from '../router';

const weekday = new Intl.DateTimeFormat('nl-NL', { weekday: 'short' });
const longDay = new Intl.DateTimeFormat('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
const toDate = (key: string) => new Date(`${key}T12:00:00`);

export function FoodPage() {
  const today = useToday();
  const [picked, setPicked] = useState<string | null>(null);
  const days = lastDays(today, 7);
  const date = picked && days.includes(picked) ? picked : today;

  const goals = useLiveQuery(async () => (await db.goals.get('goals')) ?? null, []);
  const meals = useLiveQuery(() => db.meals.orderBy('order').toArray(), []);
  const logs = useLiveQuery(() => db.days.where('date').between(days[0], today, true, true).toArray(), [today]);
  const body = useLiveQuery(() => db.body.toArray(), []);
  const [setup, setSetup] = useState(false);
  const [extra, setExtra] = useState(false);
  // Een moment waarvoor je al koos, toont alleen je keuze, tot je op Wijzig tikt.
  const [expanded, setExpanded] = useState<string | null>(null);

  if (goals === undefined || !meals || !logs || !body) return null;

  if (!goals) {
    return (
      <>
        <header className="page"><h1>Voeding</h1></header>
        <div className="card">
          <h3>Eén keer instellen, daarna alleen afvinken</h3>
          <p className="small muted">Je legt je eiwitdoel en je vaste maaltijden vast. Per dag tik je aan wat je hebt gegeten en een paar keer per week vul je je gewicht in.</p>
          <button className="btn primary block" onClick={() => setSetup(true)}>Instellen</button>
        </div>
        {setup && <FoodSetup goals={null} meals={[]} onClose={() => setSetup(false)} />}
      </>
    );
  }

  const byDate = new Map(logs.map((l) => [l.date, l]));
  const log = byDate.get(date);
  const items = log?.items ?? [];
  const total = dayTotals(log);
  const left = Math.max(0, Math.round(goals.protein - total.protein));
  const reached = proteinReached(total.protein, goals.protein);
  const eaten = new Set(items.map((i) => i.mealId));
  // Afgevinkte maaltijden die intussen uit de instellingen zijn gehaald, blijven zichtbaar.
  const loose = items.filter((i) => !i.mealId || !meals.some((m) => m.id === i.mealId));
  const quick = meals.filter((m) => m.kind === 'extra');

  const toggle = (m: Meal) => { setExpanded(null); return updateDay(date, (list) => toggleItem(list, m, uid())); };
  const entry = body.find((b) => b.date === date)?.weight;
  const weighNow = date === today && entry == null;
  const removeItem = async (item: LoggedMeal) => {
    await updateDay(date, (list) => list.filter((i) => i.id !== item.id));
    toast(`${item.name} verwijderd.`, { label: 'Ongedaan maken', onClick: () => void updateDay(date, (list) => [...list, item]) });
  };

  // Een extra krijgt geen mealId: zo kan dezelfde shake twee keer op een dag.
  const addQuick = async (m: Meal) => {
    const id = uid();
    await updateDay(date, (list) => [...list, { id, name: m.name, protein: m.protein, kcal: m.kcal, kind: 'extra' }]);
    toast(`${m.name} toegevoegd.`, { label: 'Ongedaan maken', onClick: () => void updateDay(date, (list) => list.filter((i) => i.id !== id)) });
  };

  const row = (m: Meal) => (
    <button key={m.id} className="meal" role="checkbox" aria-checked={eaten.has(m.id)} onClick={() => void toggle(m)}>
      <span className="grow">
        <span className="meal-name">{m.name}</span>
        {m.note && <span className="small muted">{m.note}</span>}
        <span className="small">{formatNumber(m.protein, 0)} g eiwit · {formatNumber(m.kcal, 0)} kcal</span>
      </span>
      <span className={`check ${eaten.has(m.id) ? 'on' : ''}`}><IconCheck /></span>
    </button>
  );

  return (
    <>
      <header className="page">
        <h1>Voeding</h1>
        <button className="btn ghost" onClick={() => setSetup(true)}>Aanpassen</button>
      </header>

      <div className="daystrip">
        {days.map((d) => {
          const p = dayTotals(byDate.get(d)).protein;
          const ok = proteinReached(p, goals.protein);
          return (
            <button key={d} className={d === date ? 'on' : ''} aria-pressed={d === date} onClick={() => setPicked(d === today ? null : d)}
              aria-label={`${longDay.format(toDate(d))}: ${Math.round(p)} g eiwit${ok ? ', doel gehaald' : ''}`}>
              <span>{weekday.format(toDate(d))}</span>
              <span className={`dot ${ok ? 'ok' : p > 0 ? 'some' : ''}`}>{ok ? <IconCheck size={16} /> : toDate(d).getDate()}</span>
            </button>
          );
        })}
      </div>

      {weighNow && <div className="card compact" style={{ marginBottom: 8 }}><WeightForm key={date} date={date} label="Gewicht vandaag (kg)" /></div>}

      <div className="card">
        <div className="small muted" style={{ textTransform: 'capitalize' }}>{date === today ? 'Vandaag' : longDay.format(toDate(date))}</div>
        <div className="protein"><b>{formatNumber(total.protein, 0)}</b> <span className="muted">van {formatNumber(goals.protein, 0)} g eiwit</span></div>
        <div className="progress" role="progressbar" aria-valuenow={Math.round(total.protein)} aria-valuemin={0} aria-valuemax={goals.protein} aria-label="Eiwit">
          <div style={{ width: `${Math.min(100, (total.protein / goals.protein) * 100)}%` }} />
        </div>
        <div className="spread small" style={{ marginTop: 8 }}>
          <span className="muted">{reached ? 'Eiwitdoel gehaald' : `Nog ${left} g te gaan`}</span>
          <span className="muted">± {formatNumber(total.kcal, 0)}{goals.kcal ? ` van ${formatNumber(goals.kcal, 0)}` : ''} kcal</span>
        </div>
        {quick.map((m) => {
          const n = items.filter((i) => !i.mealId && i.name === m.name).length;
          return (
            <button key={m.id} className="quick" onClick={() => void addQuick(m)}>
              <IconPlus size={20} />
              <span className="grow">
                <span className="meal-name">{m.name}{n > 0 && <span className="badge soft" style={{ marginLeft: 8 }}>{n}×</span>}</span>
                {m.note && <span className="small muted">{m.note}</span>}
              </span>
              <span className="small">+{formatNumber(m.protein, 0)} g</span>
            </button>
          );
        })}
      </div>

      {KIND_ORDER.filter((k) => k !== 'extra').map((k) => {
        const list = meals.filter((m) => m.kind === k);
        if (!list.length) return null;
        const choice = pickOne(k) && list.length > 1;
        const chosen = choice ? list.filter((m) => eaten.has(m.id)) : [];
        const closed = chosen.length > 0 && expanded !== `${date}/${k}`;
        return (
          <section key={k}>
            <h2 className="spread">
              <span>{KIND_LABELS[k]} {choice && !closed && <span className="muted small">kies er één</span>}</span>
              {closed && <button className="btn ghost small" aria-label={`${KIND_LABELS[k]} wijzigen`} onClick={() => setExpanded(`${date}/${k}`)}>Wijzig</button>}
            </h2>
            <div className="card meals">{(closed ? chosen : list).map(row)}</div>
          </section>
        );
      })}

      {loose.length > 0 && (
        <>
          <h2>Toegevoegd</h2>
          <div className="card meals">
            {loose.map((i) => (
              <div key={i.id} className="meal">
                <span className="grow">
                  <span className="meal-name">{i.name}</span>
                  <span className="small muted">{formatNumber(i.protein, 0)} g eiwit · {formatNumber(i.kcal, 0)} kcal</span>
                </span>
                <button className="btn icon" aria-label={`${i.name} verwijderen`} onClick={() => void removeItem(i)}><IconTrash size={20} /></button>
              </div>
            ))}
          </div>
        </>
      )}
      <button className="btn block" style={{ marginTop: 8 }} onClick={() => setExtra(true)}><IconPlus size={18} /> Iets anders gegeten</button>

      <h2>Gewicht</h2>
      <WeightCard key={date} date={date} isToday={date === today} entry={entry} trend={weightTrend(weights(body)).at(-1)?.weight} />

      {setup && <FoodSetup goals={goals} meals={meals} onClose={() => setSetup(false)} />}
      {extra && <ExtraSheet onClose={() => setExtra(false)} onAdd={(i) => updateDay(date, (list) => [...list, i])} />}
    </>
  );
}

function WeightForm({ date, label, initial = null, onSaved }: { date: string; label: string; initial?: number | null; onSaved?: () => void }) {
  const [value, setValue] = useState<number | null>(initial);
  const save = async () => {
    if (!validWeight(value)) return toast('Vul een gewicht in tussen 30 en 300 kg.');
    await saveBody(date, { weight: value });
    toast('Gewicht bewaard.');
    onSaved?.();
  };
  return (
    <form className="row" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <NumInput className="field" aria-label="Gewicht in kg" placeholder={label} value={value} onChange={setValue} />
      <button className="btn primary" type="submit" disabled={value == null}>Bewaar</button>
    </form>
  );
}

/** Onderaan de pagina: de meting van de gekozen dag en de trend. Vandaag invullen gebeurt bovenaan. */
function WeightCard({ date, isToday, entry, trend }: { date: string; isToday: boolean; entry?: number; trend?: number }) {
  const [editing, setEditing] = useState(false);
  const day = isToday ? 'Vandaag' : toDate(date).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' });
  return (
    <div className="card compact">
      {editing || (entry == null && !isToday) ? (
        <WeightForm date={date} label={`Gewicht ${day} (kg)`} initial={entry} onSaved={() => setEditing(false)} />
      ) : entry != null && (
        <div className="spread"><span>{day}</span><span className="row"><b>{formatNumber(entry)} kg</b><button className="btn ghost small" aria-label="Gewicht wijzigen" onClick={() => setEditing(true)}>Wijzig</button></span></div>
      )}
      <button className="btn ghost block small" onClick={() => go('food/weight')}>
        {trend != null ? `Trend ${formatNumber(trend)} kg · bekijk verloop` : 'Verloop en taille'} ›
      </button>
    </div>
  );
}

function ExtraSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (i: LoggedMeal) => Promise<void> }) {
  const [name, setName] = useState('');
  const [protein, setProtein] = useState<number | null>(null);
  const [kcal, setKcal] = useState<number | null>(null);
  const valid = (protein != null || kcal != null) && (protein ?? 0) <= 300 && (kcal ?? 0) <= 5000;
  return (
    <Sheet title="Iets anders gegeten" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        await onAdd({ id: uid(), name: name.trim() || 'Extra', protein: protein ?? 0, kcal: kcal ?? 0, kind: 'extra' });
        onClose();
      }}>
        <div><label className="lbl" htmlFor="x-name">Wat (optioneel)</label><input id="x-name" className="field" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="row">
          <div className="grow"><label className="lbl">Eiwit (g)</label><NumInput className="field" aria-label="Eiwit in gram" value={protein} onChange={setProtein} /></div>
          <div className="grow"><label className="lbl">Kcal (schatting)</label><NumInput className="field" aria-label="Kcal" decimal={false} value={kcal} onChange={setKcal} /></div>
        </div>
        <button className="btn primary block" type="submit" disabled={!valid}>Toevoegen</button>
      </form>
    </Sheet>
  );
}
