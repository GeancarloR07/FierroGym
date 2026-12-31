import type { SQLiteDatabase } from 'expo-sqlite';

// Todo vive en el teléfono. Cada fila tiene un UUID y marcas de tiempo, y cada cambio
// queda en `outbox`: en la fase 4 esa cola se sube al servidor cuando haya señal.
const MIGRATIONS: string[] = [
  `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);

  CREATE TABLE IF NOT EXISTS routines (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0,
    template_key TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS routine_exercises (
    id TEXT PRIMARY KEY NOT NULL, routine_id TEXT NOT NULL REFERENCES routines(id),
    exercise_id TEXT NOT NULL, position INTEGER NOT NULL, sets INTEGER NOT NULL DEFAULT 3,
    rep_min INTEGER NOT NULL DEFAULT 8, rep_max INTEGER NOT NULL DEFAULT 12, rest_seconds INTEGER,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_re_routine ON routine_exercises(routine_id, position);

  CREATE TABLE IF NOT EXISTS workouts (
    id TEXT PRIMARY KEY NOT NULL, routine_id TEXT, name TEXT NOT NULL,
    started_at TEXT NOT NULL, finished_at TEXT, notes TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS workout_exercises (
    id TEXT PRIMARY KEY NOT NULL, workout_id TEXT NOT NULL REFERENCES workouts(id),
    exercise_id TEXT NOT NULL, position INTEGER NOT NULL, rep_min INTEGER, rep_max INTEGER,
    rest_seconds INTEGER, superset_group TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_we_workout ON workout_exercises(workout_id, position);
  CREATE INDEX IF NOT EXISTS idx_we_exercise ON workout_exercises(exercise_id);

  CREATE TABLE IF NOT EXISTS sets (
    id TEXT PRIMARY KEY NOT NULL, workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id),
    position INTEGER NOT NULL, type TEXT NOT NULL DEFAULT 'normal',
    weight_kg REAL, reps INTEGER, rir INTEGER, done INTEGER NOT NULL DEFAULT 0, done_at TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_sets_we ON sets(workout_exercise_id, position);

  CREATE TABLE IF NOT EXISTS exercise_notes (exercise_id TEXT PRIMARY KEY NOT NULL, note TEXT NOT NULL, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS exercise_prefs (exercise_id TEXT PRIMARY KEY NOT NULL, rest_seconds INTEGER, updated_at TEXT NOT NULL);

  CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, table_name TEXT NOT NULL, row_id TEXT NOT NULL,
    op TEXT NOT NULL, at TEXT NOT NULL
  );
  `,
  // v2 — fase 2: medidas del cuerpo y fotos de progreso (todo en cm y kg).
  `
  CREATE TABLE IF NOT EXISTS body_measurements (
    id TEXT PRIMARY KEY NOT NULL, measured_at TEXT NOT NULL,
    weight_kg REAL, waist_cm REAL, chest_cm REAL, arm_cm REAL, thigh_cm REAL, hip_cm REAL, neck_cm REAL, body_fat REAL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_bm_date ON body_measurements(measured_at);
  CREATE TABLE IF NOT EXISTS progress_photos (
    id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL, taken_at TEXT NOT NULL,
    pose TEXT NOT NULL, file TEXT NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_pp_session ON progress_photos(session_id);
  CREATE INDEX IF NOT EXISTS idx_sets_done ON sets(done, deleted_at);
  `,
  // v3 — fase 3: logros desbloqueados (la fecha queda para mostrarla).
  `
  CREATE TABLE IF NOT EXISTS achievements (key TEXT PRIMARY KEY NOT NULL, unlocked_at TEXT NOT NULL);
  `,
  // v4 — fase 4: reglas de progresión por ejercicio, rutinas asignadas por el entrenador,
  // y marcas de tiempo en notas/preferencias/logros para sincronizar.
  `
  ALTER TABLE routine_exercises ADD COLUMN increment_kg REAL;
  ALTER TABLE routine_exercises ADD COLUMN progression TEXT NOT NULL DEFAULT 'double';
  ALTER TABLE workout_exercises ADD COLUMN increment_kg REAL;
  ALTER TABLE workout_exercises ADD COLUMN progression TEXT NOT NULL DEFAULT 'double';
  ALTER TABLE routines ADD COLUMN assigned_by TEXT;
  ALTER TABLE routines ADD COLUMN assigned_by_name TEXT;
  ALTER TABLE routines ADD COLUMN note TEXT;
  CREATE TABLE IF NOT EXISTS synced_files (file TEXT PRIMARY KEY NOT NULL, at TEXT NOT NULL);
  `,
  // v5 — biblioteca del gimnasio guardada en el celular (para usarla sin señal).
  `
  CREATE TABLE IF NOT EXISTS gym_catalog (exercise_id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
  `,
  // v6 — fase 5.1: series de aproximación por ejercicio ('auto' | 'manual' | 'off'; null = el ajuste del usuario).
  `
  ALTER TABLE routine_exercises ADD COLUMN warmup TEXT;
  ALTER TABLE workout_exercises ADD COLUMN warmup TEXT;
  `,
  // v7 — fase 5.2: cardio con cronómetro. El tiempo de la serie (segundos) y los minutos meta.
  `
  ALTER TABLE sets ADD COLUMN duration_s INTEGER;
  ALTER TABLE routine_exercises ADD COLUMN cardio_min INTEGER;
  ALTER TABLE workout_exercises ADD COLUMN cardio_min INTEGER;
  `,
  // v8 — fase 5.3: videos que la persona ocultó y catálogo base de Fierro (copia de la nube, no va al respaldo).
  `
  ALTER TABLE exercise_prefs ADD COLUMN hide_media INTEGER;
  CREATE TABLE IF NOT EXISTS base_media (exercise_id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
  `,
  // 9 — Alimentación (fase 5.4): lo que registra la persona. El plan y el acceso NO van aquí: los escribe
  // el entrenador y se bajan completos (ver src/nutrition/state.ts). gym_foods: alimentos propios del gimnasio.
  `
  CREATE TABLE IF NOT EXISTS nutrition_intake (
    key TEXT PRIMARY KEY NOT NULL, height_cm REAL, birth_year INTEGER, sex TEXT, activity TEXT, goal TEXT,
    allergies TEXT, intolerances TEXT, preferences TEXT, schedule TEXT, budget TEXT, conditions TEXT,
    consent_at TEXT, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS nutrition_logs (
    id TEXT PRIMARY KEY NOT NULL, date TEXT NOT NULL, slot TEXT NOT NULL, status TEXT NOT NULL,
    option INTEGER, foods TEXT, kcal REAL, protein_g REAL, photo_path TEXT, taken_at TEXT, note TEXT,
    updated_at TEXT NOT NULL, deleted_at TEXT
  );
  CREATE INDEX IF NOT EXISTS nutrition_logs_date ON nutrition_logs (date);
  CREATE TABLE IF NOT EXISTS nutrition_days (
    date TEXT PRIMARY KEY NOT NULL, water_ml INTEGER, supplements TEXT, hunger INTEGER, energy INTEGER, note TEXT, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS nutrition_checkins (
    week TEXT PRIMARY KEY NOT NULL, weight_kg REAL, feeling INTEGER, note TEXT, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS gym_foods (food_id TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL);
  `,
];

/** Tablas que entran en el respaldo (en orden de inserción, por las referencias). */
export const BACKUP_TABLES = [
  'settings',
  'routines',
  'routine_exercises',
  'workouts',
  'workout_exercises',
  'sets',
  'exercise_notes',
  'exercise_prefs',
  'body_measurements',
  'progress_photos',
  'achievements',
  'nutrition_intake',
  'nutrition_logs',
  'nutrition_days',
  'nutrition_checkins',
] as const;

export const SCHEMA_VERSION = 9;

export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    await db.execAsync(MIGRATIONS[version]);
    version += 1;
    await db.execAsync(`PRAGMA user_version = ${version}`);
  }
}
