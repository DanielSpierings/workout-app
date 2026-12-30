import { useState } from 'react';
import { db } from '../db';
import type { Exercise, Workout, WorkoutSet } from '../types';
import { formatNumber } from '../lib/format';
import { dayKey } from '../lib/nutrition';
import { useDraft } from '../lib/useDraft';
import { correctWorkout } from '../lib/workouts';
import { confirmDialog } from './Confirm';
import { IconPlus, IconTrash } from './Icons';
import { NumInput } from './NumInput';
import { SetEditor } from './SetEditor';
import { toast } from './Toast';

const pad = (n: number) => String(n).padStart(2, '0');
const localTime = (ms: number) => { const d = new Date(ms); return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Een afgeronde workout achteraf corrigeren: sets, naam, begintijd, duur en notitie. */
export function WorkoutEditor({ workout, byId, onClose }: { workout: Workout; byId: Map<string, Exercise>; onClose: () => void }) {
  const [draft, change, drop] = useDraft<Workout>(`history/${workout.id}`);
  const w = draft ?? workout;
  const [editor, setEditor] = useState<{ i: number; si: number } | null>(null);
  const minutes = Math.round((w.endedAt! - w.startedAt) / 60_000);

  const setSets = (i: number, fn: (sets: WorkoutSet[]) => WorkoutSet[]) =>
    change({ ...w, exercises: w.exercises.map((e, j) => (j === i ? { ...e, sets: fn(e.sets) } : e)) });
  const close = () => { drop(); onClose(); };
  const cancel = async () => {
    if (draft && !(await confirmDialog({ title: 'Wijzigingen weggooien?', confirmLabel: 'Weggooien', danger: true }))) return;
    close();
  };
  const save = async () => {
    const r = correctWorkout(w, byId);
    if ('error' in r) return toast(r.error);
    await db.workouts.put(r.workout);
    toast('Workout aangepast.');
    close();
  };

  const block = editor && w.exercises[editor.i];
  const set = block?.sets[editor!.si];
  const label = (sets: WorkoutSet[], si: number) => (sets[si].type === 'warmup' ? 'opwarmset' : `set ${sets.slice(0, si + 1).filter((s) => s.type !== 'warmup').length}`);

  return (
    <>
      <header className="page">
        <button className="btn ghost" onClick={() => void cancel()}>Annuleren</button>
        <div className="grow" />
        <button className="btn primary" onClick={() => void save()}>Opslaan</button>
      </header>
      <div className="card stack">
        <div><label className="lbl" htmlFor="w-name">Naam</label><input id="w-name" className="field" value={w.name} onChange={(e) => change({ ...w, name: e.target.value })} /></div>
        <div>
            <label className="lbl" htmlFor="w-start">Begin</label>
            <input id="w-start" className="field" type="datetime-local" max={localTime(Date.now())} value={localTime(w.startedAt)}
              onChange={(e) => {
                const t = new Date(e.target.value).getTime();
                if (!Number.isNaN(t)) change({ ...w, startedAt: t, endedAt: t + (w.endedAt! - w.startedAt) });
              }} />
        </div>
        <div>
            <label className="lbl">Duur (min)</label>
            <NumInput className="field" aria-label="Duur in minuten" decimal={false} value={minutes} onChange={(v) => change({ ...w, endedAt: w.startedAt + (v ?? 0) * 60_000 })} />
        </div>
        <div><label className="lbl" htmlFor="w-notes">Notitie</label><textarea id="w-notes" className="field" rows={2} value={w.notes ?? ''} onChange={(e) => change({ ...w, notes: e.target.value })} /></div>
      </div>
      <p className="small muted">Je records, grafieken en het volgende advies rekenen na het opslaan met de aangepaste sets.</p>
      <div className="stack">
        {w.exercises.map((e, i) => (
          <div key={i} className="card">
            <h3 className="truncate">{byId.get(e.exerciseId)?.name ?? e.exerciseId}</h3>
            {e.sets.map((s, si) => (
              <div key={si} className="row edit-set">
                <button className="edit-value" onClick={() => setEditor({ i, si })} aria-label={`${label(e.sets, si)} wijzigen`}>
                  <span className="muted">{label(e.sets, si)}</span>
                  <span>{formatNumber(s.weight ?? 0, 2)} kg × {s.reps ?? '–'}{s.rpe ? ` @${String(s.rpe).replace('.', ',')}` : ''}</span>
                </button>
                <button className="btn icon" aria-label={`${label(e.sets, si)} verwijderen`} onClick={() => setSets(i, (l) => l.filter((_, j) => j !== si))}><IconTrash size={20} /></button>
              </div>
            ))}
            {!e.sets.length && <p className="small muted">Zonder sets verdwijnt deze oefening uit de workout.</p>}
            <button className="btn block small" style={{ marginTop: 8 }} onClick={() => setSets(i, (l) => {
              const last = l.filter((s) => s.type !== 'warmup').at(-1);
              return [...l, { weight: last?.weight ?? null, reps: last?.reps ?? null, type: 'normal', done: true }];
            })}><IconPlus size={18} /> Set toevoegen</button>
          </div>
        ))}
      </div>
      {editor && block && set && (
        <SetEditor
          exercise={byId.get(block.exerciseId)}
          label={label(block.sets, editor.si)}
          set={set}
          onChange={(p) => setSets(editor.i, (l) => l.map((s, j) => (j === editor.si ? { ...s, ...p } : s)))}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}
