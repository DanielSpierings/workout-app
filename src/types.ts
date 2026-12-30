export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'kettlebell' | 'other';

export type Muscle =
  | 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps' | 'forearms'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core' | 'fullbody' | 'other';

export interface Exercise {
  id: string;
  name: string;
  muscle: Muscle;
  equipment: Equipment;
  /** Onderlichaam-oefeningen krijgen grotere relatieve gewichtsstappen. */
  lowerBody: boolean;
  /** Kleinste gewichtsstap in kg; leeg = standaard voor het type uitrusting. */
  increment?: number;
  /** Doelbereik voor herhalingen, gebruikt door de progressie-engine. */
  repMin: number;
  repMax: number;
  custom?: boolean;
  /** Automatische opwarmset: leeg = alleen bij compound-oefeningen, true = altijd, false = nooit. */
  warmup?: boolean;
}

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';

export interface WorkoutSet {
  weight: number | null;
  reps: number | null;
  rpe?: number | null;
  type: SetType;
  done: boolean;
  /** Moment van afvinken; bepaalt de eindtijd als je vergeet af te ronden. */
  doneAt?: number;
  /** Door de app berekende opwarmset die meebeweegt met het werkgewicht. */
  auto?: boolean;
}

export interface WorkoutExercise {
  /** Vaste sleutel tijdens de workout, zodat de app het blok na verplaatsen herkent. */
  key?: string;
  exerciseId: string;
  sets: WorkoutSet[];
  notes?: string;
  /** Uitleg van de progressie-engine voor deze workout, zodat je ziet waarom. */
  suggestion?: string;
  /** Planning uit de template (rust, superset, doel-RPE), meegenomen in de workout. */
  plan?: ExercisePlan;
  /** Aantal werksets dat klaarstond bij het afronden, voor workouts zonder planning. */
  plannedSets?: number;
  /** Doel van de progressie-engine bij de start; haal je het niet, dan blijft het doel staan. */
  target?: { weight: number | null; reps: number };
  /** Zelf gekozen om vast te houden in plaats van het advies te volgen. */
  held?: boolean;
  /** Zelf gemarkeerd als zwaar; de engine houdt de volgende keer vast. */
  hard?: boolean;
}

export interface Workout {
  id: string;
  name: string;
  templateId?: string;
  startedAt: number;
  endedAt?: number;
  notes?: string;
  exercises: WorkoutExercise[];
  source?: 'app' | 'strong';
}

export interface ExercisePlan {
  /** Aantal werksets. */
  sets: number;
  repMin?: number;
  repMax?: number;
  /** Aantal opwarmsets dat bij de start wordt toegevoegd (als er een werkgewicht bekend is). */
  warmupSets?: number;
  /** Rusttijd na een set van deze oefening; leeg = standaard uit Instellingen.
   *  In een superset: de rust tussen deze oefening en de volgende. */
  restSeconds?: number;
  /** In een superset: rust na de laatste oefening van de ronde; leeg = standaard. */
  roundRestSeconds?: number;
  /** Oefeningen met hetzelfde nummer vormen samen een superset. */
  supersetGroup?: number;
  /** Doel-RPE voor alle sets behalve de laatste (ondergrens bij een bereik, bv. 7 bij 7–8). */
  rpe?: number;
  /** Bovengrens van de doel-RPE voor de vroege sets; leeg = één waarde. */
  rpeMax?: number;
  /** Doel-RPE voor de laatste set (ondergrens bij een bereik). */
  lastSetRpe?: number;
  /** Bovengrens van de doel-RPE voor de laatste set; leeg = één waarde. */
  lastSetRpeMax?: number;
  notes?: string;
}

export interface TemplateExercise extends ExercisePlan {
  exerciseId: string;
}

export interface Template {
  id: string;
  name: string;
  exercises: TemplateExercise[];
  updatedAt: number;
  /** Programma waar deze template bij hoort (bij import). */
  program?: string;
}

export type SoundKind = 'bell' | 'bowl' | 'chime';
export type Theme = 'auto' | 'light' | 'dark';

export interface Settings {
  id: 'settings';
  /** Standaard rust bij compound-oefeningen. */
  restSeconds: number;
  /** Standaard rust bij isolatie-oefeningen. */
  restIsolationSeconds: number;
  /** Beoogde herhalingen in reserve (RIR) op werksets. */
  targetRir: number;
  progressionEnabled: boolean;
  sound: boolean;
  soundKind: SoundKind;
  theme: Theme;
  /** Scherm aan houden tijdens een workout. */
  keepAwake: boolean;
  /** Wanneer je voor het laatst een back-up maakte. */
  lastBackupAt?: number;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'settings',
  restSeconds: 120,
  restIsolationSeconds: 90,
  targetRir: 2,
  progressionEnabled: true,
  sound: true,
  soundKind: 'bell',
  theme: 'auto',
  keepAwake: true,
};

/**
 * Moment van de dag. Van ontbijt, lunch en avondeten kies je er één; tussendoortjes vink je los af;
 * een extra (bv. een shake) kun je meerdere keren per dag toevoegen. 'fixed' komt uit versie 0.3.0.
 */
export type MealKind = 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'extra' | 'fixed';

/** Een maaltijd die je in één tik kunt afvinken op het tabblad Voeding. */
export interface Meal {
  id: string;
  name: string;
  /** Eiwit in gram. */
  protein: number;
  kcal: number;
  /** Wat erin zit, bv. ingrediënten met hoeveelheden. */
  note?: string;
  kind: MealKind;
  order: number;
}

/** Kopie van de waarden op het moment van afvinken, zodat een latere wijziging je geschiedenis niet verandert. */
export interface LoggedMeal {
  id: string;
  /** Leeg bij iets dat je los hebt toegevoegd. */
  mealId?: string;
  name: string;
  protein: number;
  kcal: number;
  kind: MealKind;
}

export interface DayLog {
  /** Lokale datum, JJJJ-MM-DD. */
  date: string;
  items: LoggedMeal[];
}

export interface BodyEntry {
  /** Lokale datum, JJJJ-MM-DD; één meting per dag. */
  date: string;
  weight?: number;
  waist?: number;
}

export interface NutritionGoals {
  id: 'goals';
  /** Eiwit per dag in gram. */
  protein: number;
  /** Richtlijn voor kcal per dag. */
  kcal?: number;
  goalWeight?: number;
  /** JJJJ-MM-DD. */
  goalDate?: string;
  /** Hoeveel cm je taille mag toenemen. */
  waistMax?: number;
  /** Tussenpunt voor een doellijn die niet recht loopt: op `date` is `share` (0–1) van de toename bereikt. */
  waypoint?: { date: string; share: number };
}
