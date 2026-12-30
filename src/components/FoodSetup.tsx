import { useState } from 'react';
import type { Meal, NutritionGoals } from '../types';
import { applySetup, KIND_LABELS, KIND_ORDER, parseSetup, pickOne, STARTER_MEALS } from '../lib/nutrition';
import { IconPlus, IconTrash } from './Icons';
import { NumInput } from './NumInput';
import { Sheet } from './Sheet';
import { toast } from './Toast';

interface MealDraft { key: number; name: string; note: string; protein: number | null; kcal: number | null; kind: Meal['kind'] }
let nextKey = 0;

/** Doelen en maaltijden instellen: zelf invullen, of in één keer plakken. */
export function FoodSetup({ goals, meals, onClose }: { goals: NutritionGoals | null; meals: Meal[]; onClose: () => void }) {
  const [g, setG] = useState<Partial<NutritionGoals>>(goals ?? {});
  const [list, setList] = useState<MealDraft[]>(() => (meals.length ? meals : STARTER_MEALS).map((m) => ({ key: nextKey++, name: m.name, note: m.note ?? '', protein: m.protein, kcal: m.kcal, kind: m.kind })));
  const [pasted, setPasted] = useState('');

  const field = (k: 'protein' | 'kcal' | 'goalWeight' | 'waistMax') => (v: number | null) => setG((p) => ({ ...p, [k]: v ?? undefined }));
  const edit = (key: number, p: Partial<MealDraft>) => setList((l) => l.map((m) => (m.key === key ? { ...m, ...p } : m)));

  const save = async (text: string) => {
    try {
      await applySetup(parseSetup(text));
      toast('Voeding ingesteld.');
      onClose();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  // Zelf ingevulde waarden gaan door dezelfde controle als geplakte.
  const saveForm = () => save(JSON.stringify({
    voeding_version: 1,
    goals: g,
    meals: KIND_ORDER.flatMap((k) => list.filter((m) => m.kind === k)).map((m) => ({ name: m.name, note: m.note, protein: m.protein ?? 0, kcal: m.kcal ?? 0, kind: m.kind })),
  }));

  const group = (kind: Meal['kind'], title: string) => (
    <div key={kind}>
      <h2>{title}</h2>
      <div className="stack">
        {list.filter((m) => m.kind === kind).map((m) => (
          <div key={m.key} className="card meal-edit">
            <div className="row">
              <input className="field" aria-label="Naam" placeholder="Naam" value={m.name} onChange={(e) => edit(m.key, { name: e.target.value })} />
              <button className="btn icon" aria-label={`${m.name || 'Maaltijd'} verwijderen`} onClick={() => setList((l) => l.filter((x) => x.key !== m.key))}><IconTrash size={20} /></button>
            </div>
            <input className="field" aria-label={`Ingrediënten van ${m.name}`} placeholder="Wat zit erin (optioneel)" value={m.note} onChange={(e) => edit(m.key, { note: e.target.value })} />
            <div className="row">
              <div className="grow"><label className="lbl">Eiwit (g)</label><NumInput className="field" aria-label={`Eiwit bij ${m.name}`} value={m.protein} onChange={(v) => edit(m.key, { protein: v })} /></div>
              <div className="grow"><label className="lbl">Kcal</label><NumInput className="field" aria-label={`Kcal bij ${m.name}`} decimal={false} value={m.kcal} onChange={(v) => edit(m.key, { kcal: v })} /></div>
            </div>
          </div>
        ))}
        <button className="btn block" onClick={() => setList((l) => [...l, { key: nextKey++, name: '', note: '', protein: null, kcal: null, kind }])}><IconPlus size={18} /> Toevoegen</button>
      </div>
    </div>
  );

  return (
    <Sheet title="Voeding instellen" onClose={onClose} actions={<button className="btn ghost" onClick={() => void saveForm()}>Bewaar</button>}>
      <details className="card" open={!goals}>
        <summary>Instellingen plakken</summary>
        <p className="small muted">Heb je een blok met instellingen gekregen? Plak het hier; het vervangt je doelen en maaltijden. Wat je al hebt afgevinkt of gemeten, blijft staan.</p>
        <textarea className="field" rows={4} aria-label="Instellingen plakken" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={pasted} onChange={(e) => setPasted(e.target.value)} />
        <button className="btn primary block" style={{ marginTop: 8 }} disabled={!pasted.trim()} onClick={() => void save(pasted)}>Overnemen</button>
      </details>

      <h2>Doelen</h2>
      <div className="card stack">
        <div className="row">
          <div className="grow"><label className="lbl">Eiwit per dag (g)</label><NumInput className="field" aria-label="Eiwit per dag" decimal={false} value={g.protein} onChange={field('protein')} /></div>
          <div className="grow"><label className="lbl">Kcal per dag</label><NumInput className="field" aria-label="Kcal per dag" decimal={false} value={g.kcal} onChange={field('kcal')} /></div>
        </div>
        <div className="row">
          <div className="grow"><label className="lbl">Doelgewicht (kg)</label><NumInput className="field" aria-label="Doelgewicht" value={g.goalWeight} onChange={field('goalWeight')} /></div>
          <div className="grow"><label className="lbl">Taille max. erbij (cm)</label><NumInput className="field" aria-label="Taille maximaal erbij" value={g.waistMax} onChange={field('waistMax')} /></div>
        </div>
        <div><label className="lbl" htmlFor="goal-date">Doeldatum</label><input id="goal-date" className="field" type="date" value={g.goalDate ?? ''} onChange={(e) => setG((p) => ({ ...p, goalDate: e.target.value || undefined }))} /></div>
        <p className="small muted" style={{ margin: 0 }}>Alleen eiwit is verplicht. Een gangbare richtlijn bij krachttraining is ongeveer 1,6 g per kg lichaamsgewicht.</p>
      </div>
      {KIND_ORDER.filter((k) => k !== 'fixed' || list.some((m) => m.kind === 'fixed')).map((k) =>
        group(k, k === 'extra' ? 'Extra (snelknop, vaker per dag)' : pickOne(k) ? `${KIND_LABELS[k]} (je kiest er één)` : KIND_LABELS[k]))}
      <button className="btn primary block" style={{ marginTop: 16 }} onClick={() => void saveForm()}>Bewaren</button>
    </Sheet>
  );
}
