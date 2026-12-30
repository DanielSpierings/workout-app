import Dexie, { type Table } from 'dexie';
import type { BodyEntry, DayLog, Exercise, Meal, NutritionGoals, Settings, Template, Workout } from './types';
import { DEFAULT_SETTINGS } from './types';
import { SEED_EXERCISES } from './data/exercises';

export class WorkoutDB extends Dexie {
  exercises!: Table<Exercise, string>;
  workouts!: Table<Workout, string>;
  templates!: Table<Template, string>;
  settings!: Table<Settings, string>;
  meals!: Table<Meal, string>;
  days!: Table<DayLog, string>;
  body!: Table<BodyEntry, string>;
  goals!: Table<NutritionGoals, string>;

  constructor() {
    super('workout-app');
    this.version(1).stores({
      exercises: 'id, name, muscle',
      workouts: 'id, startedAt, endedAt, templateId',
      templates: 'id, name, updatedAt',
      settings: 'id',
    });
    // Versie 2: voeding en lichaamsgewicht. Bestaande tabellen blijven ongewijzigd.
    this.version(2).stores({
      meals: 'id, order',
      days: 'date',
      body: 'date',
      goals: 'id',
    });
    this.on('populate', (tx) => {
      tx.table('exercises').bulkAdd(SEED_EXERCISES);
      tx.table('settings').add(DEFAULT_SETTINGS);
    });
  }
}

export const db = new WorkoutDB();

export function uid(): string {
  return crypto.randomUUID();
}

export async function getSettings(): Promise<Settings> {
  return withDefaults(await db.settings.get('settings'));
}

/** Vult instellingen aan die er bij een eerdere versie nog niet waren. */
export function withDefaults(stored?: Partial<Settings>): Settings {
  return { ...DEFAULT_SETTINGS, ...stored, id: 'settings' };
}

/** Vraagt de browser om de opslag niet automatisch op te ruimen. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
