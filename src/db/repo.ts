import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';

import { getExercise } from '@/data/exercises';
import { DEFAULT_GYM, type GymConfig } from '@/lib/plates';
import { buildSets, type PrevSet, type SetType } from '@/lib/prefill';
import { defaultRange, type Progression } from '@/lib/progression';
import type { Experience } from '@/lib/rest';
import type { Template } from '@/lib/templates';
import type { Unit } from '@/lib/units';
import { parseWarmupMode, type WarmupMode } from '@/lib/warmup';
import { notifyLocalChange } from '@/sync/events';

const now = () => new Date().toISOString();
const uuid = () => randomUUID();

type Op = 'insert' | 'update' | 'delete';
export async function track(db: SQLiteDatabase, table: string, id: string, op: Op) {
  await db.runAsync('INSERT INTO outbox (table_name, row_id, op, at) VALUES (?, ?, ?, ?)', table, id, op, now());
  notifyLocalChange();
}

// ───────────────────────── Ajustes ─────────────────────────

export type Settings = {
  onboarded: boolean;
  experience: Experience;
  unit: Unit;
  trackRir: boolean;
  gym: GymConfig;
  restSound: boolean;
  restVibrate: boolean;
  /** Cada cuántas semanas recordar medirse y tomarse fotos. */
  reevalWeeks: number;
  /** Consejos de uso que el usuario ya cerró. */
  tipsSeen: string[];
  /** Días de entreno por semana que se propone el usuario. */
  weeklyGoal: number;
  /** Series de aproximación: la app sugiere, solo a mano o nunca. */
  warmupMode: WarmupMode;
};

export async function getSettings(db: SQLiteDatabase): Promise<Settings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const unit = (m.get('unit') as Unit) ?? 'kg';
  return {
    onboarded: m.get('onboarded') === '1',
    experience: (m.get('experience') as Experience) ?? 'principiante',
    unit,
    trackRir: m.get('track_rir') === '1',
    gym: m.has('gym') ? (JSON.parse(m.get('gym')!) as GymConfig) : DEFAULT_GYM[unit],
    restSound: m.get('rest_sound') !== '0',
    restVibrate: m.get('rest_vibrate') !== '0',
    reevalWeeks: Number(m.get('reeval_weeks') ?? 4),
    tipsSeen: m.has('tips_seen') ? (JSON.parse(m.get('tips_seen')!) as string[]) : [],
    weeklyGoal: Number(m.get('weekly_goal') ?? 3),
    warmupMode: parseWarmupMode(m.get('warmup_mode')) ?? 'auto',
  };
}

export async function setSetting(db: SQLiteDatabase, key: string, value: string) {
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
  await track(db, 'settings', key, 'update');
}

export async function saveGym(db: SQLiteDatabase, gym: GymConfig) {
  await setSetting(db, 'gym', JSON.stringify(gym));
}

// ───────────────────────── Rutinas ─────────────────────────

export type RoutineSummary = { id: string; name: string; exerciseCount: number; exerciseIds: string[]; assignedByName: string | null };

export async function listRoutines(db: SQLiteDatabase): Promise<RoutineSummary[]> {
  const rows = await db.getAllAsync<{ id: string; name: string; ids: string | null; assignedByName: string | null }>(
    `SELECT r.id, r.name, r.assigned_by_name AS assignedByName,
       (SELECT group_concat(exercise_id) FROM (SELECT exercise_id FROM routine_exercises re
          WHERE re.routine_id = r.id AND re.deleted_at IS NULL ORDER BY position)) AS ids
     FROM routines r WHERE r.deleted_at IS NULL ORDER BY r.position, r.created_at`,
  );
  return rows.map((r) => {
    const ids = r.ids ? r.ids.split(',') : [];
    return { id: r.id, name: r.name, exerciseCount: ids.length, exerciseIds: ids, assignedByName: r.assignedByName };
  });
}

/** Rutinas que mandó el entrenador y que todavía no se han entrenado (para avisar en el inicio). */
export async function newAssignedRoutines(db: SQLiteDatabase): Promise<{ id: string; name: string; by: string }[]> {
  return db.getAllAsync(
    `SELECT r.id, r.name, coalesce(r.assigned_by_name, 'Tu entrenador') AS by FROM routines r
     WHERE r.deleted_at IS NULL AND r.assigned_by IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM workouts w WHERE w.routine_id = r.id AND w.deleted_at IS NULL)
     ORDER BY r.updated_at DESC LIMIT 3`,
  );
}

export type RoutineExercise = {
  id: string;
  exerciseId: string;
  position: number;
  sets: number;
  repMin: number;
  repMax: number;
  restSeconds: number | null;
  /** Cuánto subir cuando toca (kg). null = 2,5 kg o 5 lb según la unidad. */
  incrementKg: number | null;
  progression: Progression;
  /** Lo fija el entrenador. null = el ajuste del usuario. */
  warmup: WarmupMode | null;
  /** Minutos meta si es cardio. null = sin meta. */
  cardioMin: number | null;
};

export async function getRoutine(db: SQLiteDatabase, id: string) {
  const routine = await db.getFirstAsync<{ id: string; name: string; assignedBy: string | null; assignedByName: string | null; note: string | null }>(
    'SELECT id, name, assigned_by AS assignedBy, assigned_by_name AS assignedByName, note FROM routines WHERE id = ? AND deleted_at IS NULL',
    id,
  );
  if (!routine) return null;
  const exercises = await db.getAllAsync<RoutineExercise>(
    `SELECT id, exercise_id AS exerciseId, position, sets, rep_min AS repMin, rep_max AS repMax, rest_seconds AS restSeconds,
            increment_kg AS incrementKg, progression, warmup, cardio_min AS cardioMin
     FROM routine_exercises WHERE routine_id = ? AND deleted_at IS NULL ORDER BY position`,
    id,
  );
  return { ...routine, exercises };
}

export async function createRoutine(db: SQLiteDatabase, name: string, templateKey: string | null = null): Promise<string> {
  const id = uuid();
  const t = now();
  const pos = await db.getFirstAsync<{ p: number }>('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM routines');
  await db.runAsync(
    'INSERT INTO routines (id, name, position, template_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    id, name, pos?.p ?? 0, templateKey, t, t,
  );
  await track(db, 'routines', id, 'insert');
  return id;
}

export async function renameRoutine(db: SQLiteDatabase, id: string, name: string) {
  await db.runAsync('UPDATE routines SET name = ?, updated_at = ? WHERE id = ?', name, now(), id);
  await track(db, 'routines', id, 'update');
}

export async function deleteRoutine(db: SQLiteDatabase, id: string) {
  const t = now();
  await db.runAsync('UPDATE routines SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, id);
  await track(db, 'routines', id, 'delete');
}

export async function addRoutineExercises(
  db: SQLiteDatabase,
  routineId: string,
  items: { id: string; sets?: number; min?: number; max?: number; cardioMin?: number | null }[],
) {
  const pos = await db.getFirstAsync<{ p: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS p FROM routine_exercises WHERE routine_id = ? AND deleted_at IS NULL',
    routineId,
  );
  let p = pos?.p ?? 0;
  for (const it of items) {
    const id = uuid();
    const t = now();
    // Rango por defecto según el ejercicio: compuestos 6–10, aislamiento 10–15.
    const kind = getExercise(it.id)?.kind ?? 'comp';
    const range = defaultRange(kind) ?? { min: 8, max: 12 };
    const cardio = kind === 'cardio';
    await db.runAsync(
      `INSERT INTO routine_exercises (id, routine_id, exercise_id, position, sets, rep_min, rep_max, cardio_min, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, routineId, it.id, p++, cardio ? 1 : (it.sets ?? 3), it.min ?? range.min, it.max ?? range.max, cardio ? (it.cardioMin ?? 20) : null, t, t,
    );
    await track(db, 'routine_exercises', id, 'insert');
  }
}

/** Reglas de progresión del ejercicio en la rutina: cuánto subir y si la app sugiere o no. */
export async function setRoutineExerciseProgression(
  db: SQLiteDatabase,
  id: string,
  patch: { incrementKg?: number | null; progression?: Progression },
) {
  if ('incrementKg' in patch) await db.runAsync('UPDATE routine_exercises SET increment_kg = ?, updated_at = ? WHERE id = ?', patch.incrementKg ?? null, now(), id);
  if (patch.progression) await db.runAsync('UPDATE routine_exercises SET progression = ?, updated_at = ? WHERE id = ?', patch.progression, now(), id);
  await track(db, 'routine_exercises', id, 'update');
}

export async function setRoutineExerciseRest(db: SQLiteDatabase, id: string, seconds: number | null) {
  await db.runAsync('UPDATE routine_exercises SET rest_seconds = ?, updated_at = ? WHERE id = ?', seconds, now(), id);
  await track(db, 'routine_exercises', id, 'update');
}

/** Minutos meta de un cardio en la rutina (null = sin meta). */
export async function setRoutineExerciseCardio(db: SQLiteDatabase, id: string, minutes: number | null) {
  await db.runAsync('UPDATE routine_exercises SET cardio_min = ?, updated_at = ? WHERE id = ?', minutes, now(), id);
  await track(db, 'routine_exercises', id, 'update');
}

export async function updateRoutineExercise(
  db: SQLiteDatabase,
  id: string,
  patch: Partial<Pick<RoutineExercise, 'sets' | 'repMin' | 'repMax'>>,
) {
  const cur = await db.getFirstAsync<RoutineExercise>(
    'SELECT sets, rep_min AS repMin, rep_max AS repMax FROM routine_exercises WHERE id = ?',
    id,
  );
  if (!cur) return;
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v != null));
  const next = { ...cur, ...defined };
  next.sets = Math.max(1, Math.min(10, next.sets));
  next.repMin = Math.max(1, Math.min(100, next.repMin));
  next.repMax = Math.max(next.repMin, Math.min(100, next.repMax));
  await db.runAsync(
    'UPDATE routine_exercises SET sets = ?, rep_min = ?, rep_max = ?, updated_at = ? WHERE id = ?',
    next.sets, next.repMin, next.repMax, now(), id,
  );
  await track(db, 'routine_exercises', id, 'update');
}

export async function removeRoutineExercise(db: SQLiteDatabase, id: string) {
  const t = now();
  await db.runAsync('UPDATE routine_exercises SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, id);
  await track(db, 'routine_exercises', id, 'delete');
}

export async function moveRoutineExercise(db: SQLiteDatabase, routineId: string, id: string, dir: -1 | 1) {
  const list = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM routine_exercises WHERE routine_id = ? AND deleted_at IS NULL ORDER BY position',
    routineId,
  );
  const i = list.findIndex((r) => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await db.withTransactionAsync(async () => {
    for (let k = 0; k < list.length; k++) {
      await db.runAsync('UPDATE routine_exercises SET position = ?, updated_at = ? WHERE id = ?', k, now(), list[k].id);
      await track(db, 'routine_exercises', list[k].id, 'update');
    }
  });
}

export async function addTemplate(db: SQLiteDatabase, template: Template): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const r of template.routines) {
      const id = await createRoutine(db, r.name, template.key);
      await addRoutineExercises(db, id, r.exercises);
    }
  });
}

// ───────────────────────── Entrenos ─────────────────────────

export type SetRow = {
  id: string;
  position: number;
  type: SetType;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  /** Segundos de cardio. null en las series de pesas. */
  durationS: number | null;
  done: boolean;
};

export type WorkoutExerciseRow = {
  id: string;
  exerciseId: string;
  position: number;
  repMin: number | null;
  repMax: number | null;
  restSeconds: number | null;
  supersetGroup: string | null;
  incrementKg: number | null;
  progression: Progression;
  warmup: WarmupMode | null;
  cardioMin: number | null;
  sets: SetRow[];
  previous: PrevSet[];
};

export type WorkoutRow = {
  id: string;
  name: string;
  routineId: string | null;
  startedAt: string;
  finishedAt: string | null;
};

/** Series de la última sesión TERMINADA en la que se trabajó este ejercicio (solo aproximaciones no cuenta). */
export async function lastSessionSets(db: SQLiteDatabase, exerciseId: string, excludeWorkoutId?: string): Promise<PrevSet[]> {
  const we = await db.getFirstAsync<{ id: string }>(
    `SELECT we.id FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND we.deleted_at IS NULL AND w.deleted_at IS NULL
       AND w.finished_at IS NOT NULL AND w.id != ?
       AND EXISTS (SELECT 1 FROM sets s WHERE s.workout_exercise_id = we.id AND s.deleted_at IS NULL AND s.done = 1 AND s.type != 'warmup')
     ORDER BY w.started_at DESC, we.position DESC LIMIT 1`,
    exerciseId, excludeWorkoutId ?? '',
  );
  if (!we) return [];
  return db.getAllAsync<PrevSet>(
    `SELECT type, weight_kg AS weightKg, reps, duration_s AS durationS FROM sets
     WHERE workout_exercise_id = ? AND deleted_at IS NULL AND done = 1 ORDER BY position`,
    we.id,
  );
}

export async function getActiveWorkout(db: SQLiteDatabase): Promise<WorkoutRow | null> {
  return db.getFirstAsync<WorkoutRow>(
    `SELECT id, name, routine_id AS routineId, started_at AS startedAt, finished_at AS finishedAt
     FROM workouts WHERE finished_at IS NULL AND deleted_at IS NULL ORDER BY started_at DESC LIMIT 1`,
  );
}

async function insertWorkoutExercise(
  db: SQLiteDatabase,
  workoutId: string,
  exerciseId: string,
  position: number,
  plan: {
    sets: number;
    repMin: number | null;
    repMax: number | null;
    restSeconds: number | null;
    incrementKg?: number | null;
    progression?: Progression;
    warmup?: WarmupMode | null;
    cardioMin?: number | null;
  },
): Promise<string> {
  const id = uuid();
  const t = now();
  await db.runAsync(
    `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, rep_min, rep_max, rest_seconds, increment_kg, progression, warmup, cardio_min, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, workoutId, exerciseId, position, plan.repMin, plan.repMax, plan.restSeconds, plan.incrementKg ?? null, plan.progression ?? 'double', plan.warmup ?? null, plan.cardioMin ?? null, t, t,
  );
  await track(db, 'workout_exercises', id, 'insert');
  // Cardio: una sola serie vacía, que llena el cronómetro.
  if (getExercise(exerciseId)?.kind === 'cardio') {
    await insertSet(db, id, 0, 'normal', null, null);
    return id;
  }
  const prev = await lastSessionSets(db, exerciseId, workoutId);
  const drafts = buildSets(prev, plan.sets);
  for (let i = 0; i < drafts.length; i++) {
    await insertSet(db, id, i, drafts[i].type, drafts[i].weightKg, drafts[i].reps);
  }
  return id;
}

async function insertSet(db: SQLiteDatabase, weId: string, position: number, type: SetType, weightKg: number | null, reps: number | null, id = uuid()) {
  const t = now();
  await db.runAsync(
    `INSERT INTO sets (id, workout_exercise_id, position, type, weight_kg, reps, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id, weId, position, type, weightKg, reps, t, t,
  );
  await track(db, 'sets', id, 'insert');
  return id;
}

/** Empieza un entreno desde una rutina (o vacío). Si ya hay uno en curso, devuelve ese. */
export async function startWorkout(db: SQLiteDatabase, routineId: string | null): Promise<string> {
  const active = await getActiveWorkout(db);
  if (active) return active.id;
  const routine = routineId ? await getRoutine(db, routineId) : null;
  const id = uuid();
  const t = now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO workouts (id, routine_id, name, started_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      id, routine?.id ?? null, routine?.name ?? 'Entreno libre', t, t, t,
    );
    await track(db, 'workouts', id, 'insert');
    for (const [i, re] of (routine?.exercises ?? []).entries()) {
      await insertWorkoutExercise(db, id, re.exerciseId, i, {
        sets: re.sets,
        repMin: re.repMin,
        repMax: re.repMax,
        restSeconds: re.restSeconds,
        incrementKg: re.incrementKg,
        progression: re.progression,
        warmup: re.warmup,
        cardioMin: re.cardioMin,
      });
    }
  });
  return id;
}

/** Sesión de solo cardio desde el inicio. Si ya hay un entreno en curso, se agrega ahí. */
export async function startCardio(db: SQLiteDatabase, exerciseId: string): Promise<void> {
  const active = await getActiveWorkout(db);
  let id = active?.id;
  if (!id) {
    id = uuid();
    const t = now();
    await db.runAsync('INSERT INTO workouts (id, routine_id, name, started_at, created_at, updated_at) VALUES (?, NULL, ?, ?, ?, ?)', id, 'Cardio', t, t, t);
    await track(db, 'workouts', id, 'insert');
  }
  await addWorkoutExercises(db, id, [exerciseId]);
}

/** Minutos meta de un cardio, solo para hoy. */
export async function setWorkoutExerciseCardio(db: SQLiteDatabase, weId: string, minutes: number | null) {
  await db.runAsync('UPDATE workout_exercises SET cardio_min = ?, updated_at = ? WHERE id = ?', minutes, now(), weId);
  await track(db, 'workout_exercises', weId, 'update');
}

/** Agrega ejercicios al entreno y devuelve los ids nuevos, en orden. */
export async function addWorkoutExercises(db: SQLiteDatabase, workoutId: string, exerciseIds: string[]): Promise<string[]> {
  const ids: string[] = [];
  const pos = await db.getFirstAsync<{ p: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS p FROM workout_exercises WHERE workout_id = ? AND deleted_at IS NULL',
    workoutId,
  );
  let p = pos?.p ?? 0;
  await db.withTransactionAsync(async () => {
    for (const exId of exerciseIds) {
      // Ejercicio suelto: también recibe rango de reps, así la app puede sugerir la próxima vez.
      const range = defaultRange(getExercise(exId)?.kind ?? 'comp');
      ids.push(await insertWorkoutExercise(db, workoutId, exId, p++, { sets: 3, repMin: range?.min ?? null, repMax: range?.max ?? null, restSeconds: null }));
    }
  });
  return ids;
}

export async function getWorkout(db: SQLiteDatabase, workoutId: string): Promise<{ workout: WorkoutRow; exercises: WorkoutExerciseRow[] } | null> {
  const workout = await db.getFirstAsync<WorkoutRow>(
    `SELECT id, name, routine_id AS routineId, started_at AS startedAt, finished_at AS finishedAt
     FROM workouts WHERE id = ? AND deleted_at IS NULL`,
    workoutId,
  );
  if (!workout) return null;
  const wes = await db.getAllAsync<Omit<WorkoutExerciseRow, 'sets' | 'previous'>>(
    `SELECT id, exercise_id AS exerciseId, position, rep_min AS repMin, rep_max AS repMax,
            rest_seconds AS restSeconds, superset_group AS supersetGroup, increment_kg AS incrementKg, progression, warmup, cardio_min AS cardioMin
     FROM workout_exercises WHERE workout_id = ? AND deleted_at IS NULL ORDER BY position`,
    workoutId,
  );
  const sets = await db.getAllAsync<Omit<SetRow, 'done'> & { weId: string; done: number }>(
    `SELECT s.id, s.workout_exercise_id AS weId, s.position, s.type, s.weight_kg AS weightKg, s.reps, s.rir, s.duration_s AS durationS, s.done
     FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
     WHERE we.workout_id = ? AND s.deleted_at IS NULL ORDER BY s.position`,
    workoutId,
  );
  const exercises: WorkoutExerciseRow[] = [];
  for (const we of wes) {
    exercises.push({
      ...we,
      sets: sets.filter((s) => s.weId === we.id).map(({ weId: _w, ...s }) => ({ ...s, done: !!s.done })),
      previous: workout.finishedAt ? [] : await lastSessionSets(db, we.exerciseId, workoutId),
    });
  }
  return { workout, exercises };
}

export async function updateSet(db: SQLiteDatabase, setId: string, patch: Partial<Omit<SetRow, 'id' | 'position'>>) {
  const fields: string[] = [];
  const values: (string | number | null)[] = [];
  if ('type' in patch) (fields.push('type = ?'), values.push(patch.type!));
  if ('weightKg' in patch) (fields.push('weight_kg = ?'), values.push(patch.weightKg ?? null));
  if ('reps' in patch) (fields.push('reps = ?'), values.push(patch.reps ?? null));
  if ('rir' in patch) (fields.push('rir = ?'), values.push(patch.rir ?? null));
  if ('durationS' in patch) (fields.push('duration_s = ?'), values.push(patch.durationS ?? null));
  if ('done' in patch) {
    fields.push('done = ?', 'done_at = ?');
    values.push(patch.done ? 1 : 0, patch.done ? now() : null);
  }
  if (!fields.length) return;
  fields.push('updated_at = ?');
  values.push(now());
  await db.runAsync(`UPDATE sets SET ${fields.join(', ')} WHERE id = ?`, ...values, setId);
  await track(db, 'sets', setId, 'update');
}

/** Agrega una serie al final copiando la última de trabajo (mismo peso y reps, sin completar). */
export async function addSet(db: SQLiteDatabase, weId: string) {
  const rows = await db.getAllAsync<{ position: number; type: SetType; weightKg: number | null; reps: number | null }>(
    `SELECT position, type, weight_kg AS weightKg, reps FROM sets
     WHERE workout_exercise_id = ? AND deleted_at IS NULL ORDER BY position`,
    weId,
  );
  const last = rows.filter((r) => r.type !== 'warmup').at(-1);
  return insertSet(db, weId, (rows.at(-1)?.position ?? -1) + 1, last?.type ?? 'normal', last?.weightKg ?? null, last?.reps ?? null);
}

export type WarmupDraft = { id: string; weightKg: number | null; reps: number | null };

/**
 * Guarda series de aproximación después de las que ya haya y antes de las de trabajo.
 * El id lo pone la pantalla: así la serie se puede tocar sin esperar a la base.
 */
export async function addWarmups(db: SQLiteDatabase, weId: string, drafts: WarmupDraft[]) {
  await db.withTransactionAsync(async () => {
    const rows = await db.getAllAsync<{ id: string; position: number; type: SetType }>(
      'SELECT id, position, type FROM sets WHERE workout_exercise_id = ? AND deleted_at IS NULL ORDER BY position',
      weId,
    );
    const warm = rows.filter((r) => r.type === 'warmup');
    const ordered = [...warm, ...drafts.map(() => null), ...rows.filter((r) => r.type !== 'warmup')];
    for (const [i, r] of ordered.entries()) {
      if (!r || r.position === i) continue;
      await db.runAsync('UPDATE sets SET position = ?, updated_at = ? WHERE id = ?', i, now(), r.id);
      await track(db, 'sets', r.id, 'update');
    }
    for (const [i, d] of drafts.entries()) await insertSet(db, weId, warm.length + i, 'warmup', d.weightKg, d.reps, d.id);
  });
}

/** Quita por hoy las aproximaciones de un ejercicio: borra las pendientes y deja de sugerir (las hechas se quedan). */
export async function clearWarmups(db: SQLiteDatabase, weId: string) {
  await db.withTransactionAsync(async () => {
    const pending = await db.getAllAsync<{ id: string }>(
      "SELECT id FROM sets WHERE workout_exercise_id = ? AND type = 'warmup' AND done = 0 AND deleted_at IS NULL",
      weId,
    );
    for (const s of pending) await deleteSet(db, s.id);
    await db.runAsync("UPDATE workout_exercises SET warmup = 'manual', updated_at = ? WHERE id = ?", now(), weId);
    await track(db, 'workout_exercises', weId, 'update');
  });
}

export async function deleteSet(db: SQLiteDatabase, setId: string) {
  const t = now();
  await db.runAsync('UPDATE sets SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, setId);
  await track(db, 'sets', setId, 'delete');
}

export async function removeWorkoutExercise(db: SQLiteDatabase, weId: string) {
  const t = now();
  await db.runAsync('UPDATE workout_exercises SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, weId);
  await track(db, 'workout_exercises', weId, 'delete');
}

export async function setWorkoutExerciseRest(db: SQLiteDatabase, weId: string, seconds: number | null) {
  await db.runAsync('UPDATE workout_exercises SET rest_seconds = ?, updated_at = ? WHERE id = ?', seconds, now(), weId);
  await track(db, 'workout_exercises', weId, 'update');
}

/** Une este ejercicio con el siguiente en una superserie, o lo separa si ya estaba unido. */
export async function toggleSupersetWithNext(db: SQLiteDatabase, workoutId: string, weId: string) {
  const list = await db.getAllAsync<{ id: string; g: string | null }>(
    'SELECT id, superset_group AS g FROM workout_exercises WHERE workout_id = ? AND deleted_at IS NULL ORDER BY position',
    workoutId,
  );
  const i = list.findIndex((r) => r.id === weId);
  const next = list[i + 1];
  if (i < 0 || !next) return;
  const t = now();
  if (list[i].g && list[i].g === next.g) {
    // separar: el siguiente sale del grupo
    await db.runAsync('UPDATE workout_exercises SET superset_group = NULL, updated_at = ? WHERE id = ?', t, next.id);
    const others = list.filter((r, k) => r.g === list[i].g && k !== i && r.id !== next.id);
    if (others.length === 0) await db.runAsync('UPDATE workout_exercises SET superset_group = NULL, updated_at = ? WHERE id = ?', t, weId);
  } else {
    const g = list[i].g ?? uuid();
    await db.runAsync('UPDATE workout_exercises SET superset_group = ?, updated_at = ? WHERE id IN (?, ?)', g, t, weId, next.id);
  }
  await track(db, 'workout_exercises', weId, 'update');
  await track(db, 'workout_exercises', next.id, 'update');
}

/** Cierra el entreno: borra las series sin completar y los ejercicios que quedaron vacíos. */
export async function finishWorkout(db: SQLiteDatabase, workoutId: string) {
  const t = now();
  await db.withTransactionAsync(async () => {
    // Cardio con tiempo pero sin tocar "Terminar": el tiempo ya se hizo, así que cuenta.
    const timed = await db.getAllAsync<{ id: string }>(
      `SELECT s.id FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.deleted_at IS NULL
       WHERE we.workout_id = ? AND s.done = 0 AND s.duration_s > 0 AND s.deleted_at IS NULL`,
      workoutId,
    );
    for (const s of timed) await updateSet(db, s.id, { done: true });
    const pending = await db.getAllAsync<{ id: string }>(
      `SELECT s.id FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
       WHERE we.workout_id = ? AND s.done = 0 AND s.deleted_at IS NULL`,
      workoutId,
    );
    for (const s of pending) await deleteSet(db, s.id);
    const empty = await db.getAllAsync<{ id: string }>(
      `SELECT we.id FROM workout_exercises we WHERE we.workout_id = ? AND we.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM sets s WHERE s.workout_exercise_id = we.id AND s.deleted_at IS NULL)`,
      workoutId,
    );
    for (const we of empty) await removeWorkoutExercise(db, we.id);
    await db.runAsync('UPDATE workouts SET finished_at = ?, updated_at = ? WHERE id = ?', t, t, workoutId);
    await track(db, 'workouts', workoutId, 'update');
  });
}

export async function discardWorkout(db: SQLiteDatabase, workoutId: string) {
  const t = now();
  await db.runAsync('UPDATE workouts SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, workoutId);
  await track(db, 'workouts', workoutId, 'delete');
}

export type HistoryItem = {
  id: string;
  name: string;
  startedAt: string;
  finishedAt: string;
  sets: number;
  volumeKg: number;
  exercises: number;
  cardioS: number;
};

export async function listHistory(db: SQLiteDatabase, limit = 100): Promise<HistoryItem[]> {
  return db.getAllAsync<HistoryItem>(
    `SELECT w.id, w.name, w.started_at AS startedAt, w.finished_at AS finishedAt,
       COUNT(CASE WHEN s.type != 'warmup' AND s.duration_s IS NULL THEN s.id END) AS sets,
       COALESCE(SUM(s.duration_s), 0) AS cardioS,
       COALESCE(SUM(CASE WHEN s.type != 'warmup' THEN COALESCE(s.weight_kg, 0) * COALESCE(s.reps, 0) END), 0) AS volumeKg,
       COUNT(DISTINCT we.id) AS exercises
     FROM workouts w
     LEFT JOIN workout_exercises we ON we.workout_id = w.id AND we.deleted_at IS NULL
     LEFT JOIN sets s ON s.workout_exercise_id = we.id AND s.deleted_at IS NULL AND s.done = 1
     WHERE w.finished_at IS NOT NULL AND w.deleted_at IS NULL
     GROUP BY w.id ORDER BY w.started_at DESC LIMIT ?`,
    limit,
  );
}

// ───────────────────── Notas y preferencias por ejercicio ─────────────────────

export async function getExerciseNote(db: SQLiteDatabase, exerciseId: string): Promise<string> {
  const r = await db.getFirstAsync<{ note: string }>('SELECT note FROM exercise_notes WHERE exercise_id = ?', exerciseId);
  return r?.note ?? '';
}

export async function getExerciseNotes(db: SQLiteDatabase, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const rows = await db.getAllAsync<{ exercise_id: string; note: string }>(
    `SELECT exercise_id, note FROM exercise_notes WHERE exercise_id IN (${ids.map(() => '?').join(',')})`,
    ...ids,
  );
  return Object.fromEntries(rows.map((r) => [r.exercise_id, r.note]));
}

export async function setExerciseNote(db: SQLiteDatabase, exerciseId: string, note: string) {
  await db.runAsync(
    `INSERT INTO exercise_notes (exercise_id, note, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(exercise_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
    exerciseId, note.trim(), now(),
  );
  await track(db, 'exercise_notes', exerciseId, 'update');
}

export async function getRestPrefs(db: SQLiteDatabase): Promise<Record<string, number>> {
  const rows = await db.getAllAsync<{ exercise_id: string; rest_seconds: number }>(
    'SELECT exercise_id, rest_seconds FROM exercise_prefs WHERE rest_seconds IS NOT NULL',
  );
  return Object.fromEntries(rows.map((r) => [r.exercise_id, r.rest_seconds]));
}

/** Ejercicios cuyo video ocultó esta persona. */
export async function getHiddenMedia(db: SQLiteDatabase): Promise<string[]> {
  const rows = await db.getAllAsync<{ id: string }>('SELECT exercise_id AS id FROM exercise_prefs WHERE hide_media = 1 ORDER BY updated_at DESC');
  return rows.map((r) => r.id);
}

export async function setHideMedia(db: SQLiteDatabase, exerciseId: string, hide: boolean) {
  await db.runAsync(
    `INSERT INTO exercise_prefs (exercise_id, hide_media, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(exercise_id) DO UPDATE SET hide_media = excluded.hide_media, updated_at = excluded.updated_at`,
    exerciseId, hide ? 1 : 0, now(),
  );
  await track(db, 'exercise_prefs', exerciseId, 'update');
}

export async function setRestPref(db: SQLiteDatabase, exerciseId: string, seconds: number | null) {
  await db.runAsync(
    `INSERT INTO exercise_prefs (exercise_id, rest_seconds, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(exercise_id) DO UPDATE SET rest_seconds = excluded.rest_seconds, updated_at = excluded.updated_at`,
    exerciseId, seconds, now(),
  );
  await track(db, 'exercise_prefs', exerciseId, 'update');
}

/** Para mostrar el nombre bonito en listas aunque el ejercicio no exista (datos viejos). */
export function exerciseName(id: string): string {
  return getExercise(id)?.name ?? 'Ejercicio';
}
