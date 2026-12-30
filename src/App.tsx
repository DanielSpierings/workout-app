import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ReactNode } from 'react';
import { db, withDefaults } from './db';
import { WorkoutBar } from './components/RestTimer';
import { TabBar } from './components/TabBar';
import { ConfirmHost } from './components/Confirm';
import { ToastHost } from './components/Toast';
import { ExerciseDetail } from './pages/ExerciseDetail';
import { ExercisesPage } from './pages/ExercisesPage';
import { FoodPage } from './pages/FoodPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { TemplateEditor } from './pages/TemplateEditor';
import { WeightPage } from './pages/WeightPage';
import { WorkoutDetail } from './pages/WorkoutDetail';
import { WorkoutPage } from './pages/WorkoutPage';
import { useRest } from './lib/rest';
import { useWakeLock } from './lib/useWakeLock';
import { useRoute } from './router';

export function App() {
  const [section, id] = useRoute();
  const stored = useLiveQuery(() => db.settings.get('settings'), []);
  const settings = withDefaults(stored);
  // Thema: volgt de iPhone, tenzij in Instellingen licht of donker is gekozen.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = settings.theme;
    const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#1b1a16' : '#faf8f5'));
  }, [settings.theme]);
  const active = useLiveQuery(async () => (await db.workouts.filter((w) => !w.endedAt).first()) ?? null, []);
  const rest = useRest();
  useWakeLock(settings.keepAwake && !!active && (section === 'workout' || !!rest));

  let page;
  let tab = section;
  switch (section) {
    case 'history':
      page = id ? <WorkoutDetail id={id} /> : <HistoryPage />;
      break;
    case 'food':
      page = id === 'weight' ? <WeightPage /> : <FoodPage />;
      break;
    case 'exercises':
      page = id ? <ExerciseDetail id={id} /> : <ExercisesPage />;
      break;
    case 'settings':
      page = <SettingsPage settings={settings} />;
      break;
    case 'templates':
      page = <TemplateEditor id={id ?? 'new'} />;
      tab = 'workout';
      break;
    default:
      page = <WorkoutPage settings={settings} />;
      tab = 'workout';
  }

  return (
    <div className="app">
      <Page key={`${section}/${id ?? ''}`}>{page}</Page>
      {active && <WorkoutBar workout={active} settings={settings} onWorkoutTab={section === 'workout'} />}
      <TabBar current={tab} />
      <ToastHost />
      <ConfirmHost />
    </div>
  );
}

/** Paginawrapper: speelt de binnenkomst af, met lijsten die kort na elkaar verschijnen.
 *  Na de binnenkomst gaat `fresh` eraf, zodat later toegevoegde items niet vertraagd verschijnen. */
function Page({ children }: { children: ReactNode }) {
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setFresh(false), 700);
    return () => clearTimeout(t);
  }, []);
  return <div className={`page-enter ${fresh ? 'fresh' : ''}`}>{children}</div>;
}
