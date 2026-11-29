import type { ProgramExerciseJson, ProgramJson } from '../lib/programImport';

/*
 * Ingebouwde trainingsprogramma's, in hetzelfde formaat als de JSON-import.
 * Bij het laden gaan ze door hetzelfde voorbeeldscherm, zodat je de koppeling
 * aan je oefeningen kunt controleren.
 */

const r = (min: number, max = min) => ({ min, max });
const min = (m: number, n = m) => r(m * 60, n * 60);

function ex(
  name: string,
  warmup: [number, number],
  sets: number,
  reps: [number, number],
  early: [number, number?],
  last: [number, number?],
  rest: [number, number],
  substitutions: string[],
): ProgramExerciseJson {
  return {
    name,
    warmup_sets: r(...warmup),
    working_sets: sets,
    reps: r(...reps),
    early_set_rpe: r(early[0], early[1] ?? early[0]),
    last_set_rpe: r(last[0], last[1] ?? last[0]),
    rest_seconds: min(...rest),
    substitutions,
  };
}

/** Program 3: Full-Body Split 3x/week (beginner, spiermassa en kracht, 60–90 min). */
export const FULL_BODY_3X: ProgramJson = {
  schema_version: 1,
  program: { name: 'Full-Body Split 3x/week', level: 'Beginner', goal: 'Build muscle and gain strength' },
  workouts: [
    {
      id: 'full-body-1',
      name: 'Full Body #1',
      exercises: [
        ex('Leg Press', [2, 3], 3, [6, 8], [7], [8], [3, 4], ['Barbell Back Squat', 'Dumbbell Lunge']),
        ex('Chest-Supported T-Bar Row', [2, 3], 3, [8, 10], [7, 8], [9], [2, 3], ['Dumbbell Row', 'Cable Row']),
        ex('Glute Ham Raise', [1, 2], 2, [8, 10], [7], [8], [2, 3], ['45° Back Extension', 'Lying Leg Curl']),
        ex('Dumbbell Lateral Raise', [0, 1], 3, [12, 15], [9], [10], [1, 2], ['Cable Lateral Raise', 'Machine Lateral Raise']),
        ex('Pec Deck', [0, 1], 2, [15, 20], [9], [10], [1, 2], ['Dumbbell Fly', 'Push-Up']),
        ex('Preacher Curl', [0, 1], 2, [12, 15], [9], [10], [1, 2], ['EZ-Bar Biceps Curl', 'Dumbbell Biceps Curl']),
      ],
    },
    {
      id: 'full-body-2',
      name: 'Full Body #2',
      exercises: [
        // Het schema noemt hier "Barbell Back Squat" als alternatief; dat is vrijwel zeker een drukfout.
        ex('Machine Chest Press', [2, 3], 3, [6, 8], [7, 8], [9], [2, 3], ['Barbell Bench Press', 'Flat Dumbbell Press']),
        ex('Leg Press', [2, 3], 3, [6, 8], [7], [8], [3, 4], ['Barbell Front Squat', 'Dumbbell Lunge']),
        ex('Lat Pulldown', [1, 2], 3, [8, 10], [7, 8], [9], [2, 3], ['Pull-Up (Optional Assistance)', 'Chin-Up']),
        ex('EZ-Bar Skullcrusher', [0, 1], 2, [12, 15], [9], [10], [1, 2], ['Dumbbell Skullcrusher', 'Overhead Triceps Extension']),
        ex('Reverse Pec Deck', [0, 1], 2, [15, 20], [9], [10], [1, 2], ['Rope Facepull', 'Reverse Cable Fly']),
        ex('Seated Calf Raise', [0, 1], 3, [10, 12], [9], [10], [1, 2], ['Standing Calf Raise', 'Leg Press Calf Press']),
      ],
    },
    {
      id: 'full-body-3',
      name: 'Full Body #3',
      exercises: [
        ex('Romanian Deadlift', [2, 3], 3, [8, 10], [6], [7], [2, 3], ['Deadlift', 'Hip Thrust']),
        ex('Incline Dumbbell Press', [2, 3], 3, [8, 10], [7, 8], [9], [2, 3], ['Incline Machine Chest Press', 'Incline Barbell Bench Press']),
        ex('Seated Leg Curl', [1, 2], 2, [10, 12], [9], [10], [1, 2], ['Lying Leg Curl', 'Nordic Ham Curl']),
        ex('Lat Pulldown', [1, 2], 3, [10, 12], [7, 8], [9], [2, 3], ['Pull-Up (Optional Assistance)', 'Chin-Up']),
        ex('Leg Extension', [1, 2], 2, [10, 12], [9], [10], [1, 2], ['Goblet Squat', 'Dumbbell Lunge']),
        ex('Plate-Weighted Decline Sit-Up', [0, 1], 3, [8, 10], [9], [10], [1, 2], ['Cable Crunch', 'Plank']),
      ],
    },
  ],
};

export const BUILT_IN_PROGRAMS: ProgramJson[] = [FULL_BODY_3X];
