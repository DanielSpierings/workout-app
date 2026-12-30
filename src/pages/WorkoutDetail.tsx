import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db, uid } from '../db';
import { confirmDialog } from '../components/Confirm';
import { IconFlame } from '../components/Icons';
import { NotFound } from '../components/NotFound';
import { toast } from '../components/Toast';
import { WorkoutEditor } from '../components/WorkoutEditor';
import { hasDraft } from '../lib/useDraft';
import { formatDate, formatDuration, formatNumber, formatTime } from '../lib/format';
import { e1rm, prsInWorkout, workoutVolume } from '../lib/stats';
import { getActiveWorkout, repeatWorkout, templateFromWorkout } from '../lib/workouts';
import { back, go } from '../router';

export function WorkoutDetail({ id }: { id: string }) {
  const w = useLiveQuery(async () => (await db.workouts.get(id)) ?? null, [id]);
  const all = useLiveQuery(() => db.workouts.toArray(), []) ?? [];
  const byId = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e])), []);
  const [editing, setEditing] = useState(() => hasDraft(`history/${id}`));
  if (w === undefined || !byId) return null;
  if (!w) return <NotFound what="Workout" to="history" />;
  if (editing && w.endedAt) return <WorkoutEditor workout={w} byId={byId} onClose={() => { setEditing(false); window.scrollTo(0, 0); }} />;
  const prs = new Map(prsInWorkout(w, all).map((p) => [p.exerciseId, p.kinds]));

  const remove = async () => {
    if (!(await confirmDialog({ title: 'Deze workout verwijderen?', message: 'De workout verdwijnt uit je geschiedenis en statistieken.', confirmLabel: 'Verwijderen', danger: true }))) return;
    await db.workouts.delete(w.id);
    go('history');
  };
  const again = async () => {
    if (await getActiveWorkout()) toast('Er is al een workout bezig. Rond die eerst af.');
    await repeatWorkout(w);
    go('workout');
  };
  // Achteraf markeren telt alleen voor het volgende advies als dit je laatste sessie van de oefening is.
  const toggleHard = async (i: number) => {
    const exercises = w.exercises.map((e, j) => (j === i ? { ...e, hard: e.hard ? undefined : true } : e));
    await db.workouts.put({ ...w, exercises });
  };
  const asTemplate = async () => {
    await db.templates.add(templateFromWorkout(w, uid()));
    toast('Opgeslagen als template.');
  };

  return (
    <>
      <header className="page">
        <button className="btn ghost" onClick={() => back('history')}>‹ Terug</button>
        <div className="grow" />
        {w.endedAt && <button className="btn ghost" onClick={() => { setEditing(true); window.scrollTo(0, 0); }}>Bewerk</button>}
      </header>
      <h1 style={{ margin: '0 0 4px' }}>{w.name}</h1>
      <div className="muted small">
        {formatDate(w.startedAt)} {formatTime(w.startedAt)} · {w.endedAt ? formatDuration(w.endedAt - w.startedAt) : 'bezig'} · {formatNumber(workoutVolume(w), 0)} kg
        {w.source === 'strong' && ' · uit Strong'}
      </div>
      {w.notes && <p>{w.notes}</p>}
      <div className="stack" style={{ marginTop: 16 }}>
        {w.exercises.map((e, i) => {
          let n = 0;
          return (
            <div key={i} className="card">
              <div className="spread">
                <h3 className="truncate" style={{ color: 'var(--accent-text)', cursor: 'pointer' }} onClick={() => go(`exercises/${e.exerciseId}`)}>
                  {byId.get(e.exerciseId)?.name ?? e.exerciseId}
                </h3>
              </div>
              {w.endedAt && (
                <div className="meta-row">
                  <button className={`rest-chip hard ${e.hard ? 'on' : ''}`} onClick={() => void toggleHard(i)} aria-pressed={!!e.hard}>
                    <IconFlame size={16} /> Voelde zwaar
                  </button>
                  {prs.get(e.exerciseId)?.map((k) => <span key={k} className="badge good">PR {k}</span>)}
                </div>
              )}
              {e.notes && <div className="small muted">{e.notes}</div>}
              {e.sets.map((s, si) => (
                <div key={si} className="spread small" style={{ marginTop: 4 }}>
                  <span className="muted" style={{ width: 24 }}>{s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : s.type === 'failure' ? 'F' : ++n}</span>
                  <span className="grow">{formatNumber(s.weight ?? 0, 2)} kg × {s.reps}{s.rpe ? ` @ RPE ${String(s.rpe).replace('.', ',')}` : ''}</span>
                  <span className="muted">1RM ≈ {formatNumber(e1rm(s.weight ?? 0, s.reps ?? 0))}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="stack" style={{ marginTop: 20 }}>
        <button className="btn primary block" onClick={again}>Herhaal deze workout</button>
        <button className="btn block" onClick={asTemplate}>Opslaan als template</button>
        <button className="btn danger block" onClick={remove}>Workout verwijderen</button>
      </div>
    </>
  );
}
