import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../db';
import type { Workout } from '../types';
import { toast } from '../components/Toast';
import { formatDuration, formatNumber } from '../lib/format';
import { isWorkingSet, prsInWorkout, workoutVolume } from '../lib/stats';
import { addedExercises, templateFromWorkout } from '../lib/workouts';
import { useCountUp } from '../lib/useCountUp';

export function WorkoutSummary({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const all = useLiveQuery(() => db.workouts.toArray(), []) ?? [];
  const names = useLiveQuery(async () => new Map((await db.exercises.toArray()).map((e) => [e.id, e.name])), []);
  const template = useLiveQuery(() => (workout.templateId ? db.templates.get(workout.templateId) : undefined), [workout.templateId]);
  const prs = prsInWorkout(workout, all);
  const sets = workout.exercises.reduce((n, e) => n + e.sets.filter(isWorkingSet).length, 0);

  const added = template ? addedExercises(workout, template) : [];
  const volume = useCountUp(workoutVolume(workout), 900, 250);
  const setCount = useCountUp(sets, 700, 250);
  const prCount = useCountUp(prs.length, 600, 350);

  const saveTemplate = async () => {
    if (template) {
      await db.templates.put({ ...template, exercises: [...template.exercises, ...added], updatedAt: Date.now() });
      toast(`${added.length} oefening(en) toegevoegd aan “${template.name}”.`);
      return;
    }
    const t = templateFromWorkout(workout, uid());
    await db.templates.put(t);
    await db.workouts.update(workout.id, { templateId: t.id });
    toast('Opgeslagen als template.');
  };

  return (
    <>
      <div className="done-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="64" height="64">
          <circle cx="32" cy="32" r="29" fill="none" strokeWidth="3" />
          <path d="M20 33 l8 8 l16 -18" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <header className="page"><h1>Workout opgeslagen</h1></header>
      <div className="card stack">
        <h3>{workout.name}</h3>
        <div className="stats">
          <div className="stat"><div className="v">{formatDuration(workout.endedAt! - workout.startedAt)}</div><div className="l">Duur</div></div>
          <div className="stat"><div className="v">{formatNumber(Math.round(volume), 0)} kg</div><div className="l">Volume</div></div>
          <div className="stat"><div className="v">{Math.round(setCount)}</div><div className="l">Werksets</div></div>
          <div className="stat"><div className="v">{Math.round(prCount)}</div><div className="l">Records</div></div>
        </div>
      </div>
      {prs.length > 0 && (
        <>
          <h2>Nieuwe records</h2>
          <div className="card stack">
            {prs.map((p) => (
              <div key={p.exerciseId} className="spread">
                <span className="truncate">{names?.get(p.exerciseId) ?? p.exerciseId}</span>
                <span className="row">{p.kinds.map((k) => <span key={k} className="badge good pop-in">{k}</span>)}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="stack" style={{ marginTop: 20 }}>
        {(!workout.templateId || added.length > 0) && (
          <button className="btn block" onClick={saveTemplate}>
            {template ? `${added.length} nieuwe oefening(en) toevoegen aan “${template.name}”` : 'Opslaan als template'}
          </button>
        )}
        <button className="btn primary block" onClick={onClose}>Klaar</button>
      </div>
    </>
  );
}
