// Consultas de la fase 2: historial por ejercicio, récords, semana, medidas y fotos.
import type { SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';

import { getExercise } from '@/data/exercises';
import type { SetType } from '@/lib/prefill';
import { ACHIEVEMENTS, earned, statsFromWorkouts, weekStatus, type Stats, type WeekStatus } from '@/lib/motivation';
import { bestOf, recordsOf, startOfWeek, type PersonalRecord, type Session } from '@/lib/progression';
import { notifyLocalChange } from '@/sync/events';

const now = () => new Date().toISOString();

async function track(db: SQLiteDatabase, table: string, id: string, op: 'insert' | 'update' | 'delete') {
  await db.runAsync('INSERT INTO outbox (table_name, row_id, op, at) VALUES (?, ?, ?, ?)', table, id, op, now());
  notifyLocalChange();
}

type DoneSetRow = { exerciseId: string; workoutId: string; date: string; type: SetType; weightKg: number | null; reps: number | null };

/** Todas las series completadas de entrenos terminados (sin aproximaciones ni cardio), en orden. */
async function doneSets(db: SQLiteDatabase, exerciseId?: string, beforeWorkoutId?: string): Promise<DoneSetRow[]> {
  return db.getAllAsync<DoneSetRow>(
    `SELECT we.exercise_id AS exerciseId, w.id AS workoutId, w.started_at AS date,
            s.type, s.weight_kg AS weightKg, s.reps
     FROM sets s
     JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.deleted_at IS NULL
     JOIN workouts w ON w.id = we.workout_id AND w.deleted_at IS NULL AND w.finished_at IS NOT NULL
     WHERE s.done = 1 AND s.deleted_at IS NULL AND s.type != 'warmup' AND s.duration_s IS NULL
       ${exerciseId ? 'AND we.exercise_id = ?' : ''}
       ${beforeWorkoutId ? 'AND w.id != ?' : ''}
     ORDER BY w.started_at, s.position`,
    ...([exerciseId, beforeWorkoutId].filter(Boolean) as string[]),
  );
}

function groupSessions(rows: DoneSetRow[]): Map<string, Session[]> {
  const byEx = new Map<string, Session[]>();
  for (const r of rows) {
    const list = byEx.get(r.exerciseId) ?? [];
    let last = list.at(-1);
    if (!last || last.workoutId !== r.workoutId) {
      last = { workoutId: r.workoutId, date: r.date, sets: [] };
      list.push(last);
    }
    last.sets.push({ type: r.type, weightKg: r.weightKg, reps: r.reps });
    byEx.set(r.exerciseId, list);
  }
  return byEx;
}

export async function exerciseSessions(db: SQLiteDatabase, exerciseId: string): Promise<Session[]> {
  return groupSessions(await doneSets(db, exerciseId)).get(exerciseId) ?? [];
}

/** Mejor 1RM estimado por ejercicio ANTES de este entreno (para detectar récords en vivo). */
export async function bestBefore(db: SQLiteDatabase, workoutId: string, exerciseIds: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  if (!exerciseIds.length) return out;
  const sessions = groupSessions(await doneSets(db, undefined, workoutId));
  for (const id of exerciseIds) {
    const list = sessions.get(id) ?? [];
    out[id] = Math.max(0, ...list.map((s) => bestOf(s.sets)?.e1rm ?? 0));
  }
  return out;
}

export type RecordItem = PersonalRecord & { exerciseId: string };

export async function allRecords(db: SQLiteDatabase): Promise<RecordItem[]> {
  const sessions = groupSessions(await doneSets(db));
  const out: RecordItem[] = [];
  for (const [exerciseId, list] of sessions) for (const r of recordsOf(list)) out.push({ ...r, exerciseId });
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export type TrainedExercise = { exerciseId: string; sessions: number; lastDate: string; best: number; trend: number[]; points: { date: string; kg: number }[] };

export async function trainedExercises(db: SQLiteDatabase): Promise<TrainedExercise[]> {
  const sessions = groupSessions(await doneSets(db));
  const out: TrainedExercise[] = [];
  for (const [exerciseId, list] of sessions) {
    const points = list.map((s) => ({ date: s.date, kg: bestOf(s.sets)?.e1rm ?? 0 })).filter((p) => p.kg > 0);
    const trend = points.map((p) => p.kg);
    out.push({ exerciseId, sessions: list.length, lastDate: list.at(-1)!.date, best: Math.max(0, ...trend), trend: trend.slice(-8), points: points.slice(-40) });
  }
  return out.sort((a, b) => (a.lastDate < b.lastDate ? 1 : -1));
}

/** Series de trabajo por grupo muscular desde el lunes. */
export async function weekMuscles(db: SQLiteDatabase, ref = new Date()): Promise<{ sets: Record<string, number>; workouts: number }> {
  const since = startOfWeek(ref).toISOString();
  const rows = await db.getAllAsync<{ exerciseId: string; n: number }>(
    `SELECT we.exercise_id AS exerciseId, COUNT(s.id) AS n
     FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.deleted_at IS NULL
     JOIN workouts w ON w.id = we.workout_id AND w.deleted_at IS NULL AND w.finished_at IS NOT NULL
     WHERE s.done = 1 AND s.deleted_at IS NULL AND s.type != 'warmup' AND s.duration_s IS NULL AND w.started_at >= ?
     GROUP BY we.exercise_id`,
    since,
  );
  const sets: Record<string, number> = {};
  for (const r of rows) {
    const target = getExercise(r.exerciseId)?.target;
    if (target) sets[target] = (sets[target] ?? 0) + r.n;
  }
  const w = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM workouts WHERE finished_at IS NOT NULL AND deleted_at IS NULL AND started_at >= ?',
    since,
  );
  return { sets, workouts: w?.n ?? 0 };
}

export type CardioSession = { workoutId: string; exerciseId: string; date: string; seconds: number };

/** Sesiones de cardio con cronómetro, de la más reciente a la más vieja. */
export async function cardioSessions(db: SQLiteDatabase, limit = 60): Promise<CardioSession[]> {
  return db.getAllAsync<CardioSession>(
    `SELECT w.id AS workoutId, we.exercise_id AS exerciseId, w.started_at AS date, SUM(s.duration_s) AS seconds
     FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.deleted_at IS NULL
     JOIN workouts w ON w.id = we.workout_id AND w.deleted_at IS NULL AND w.finished_at IS NOT NULL
     WHERE s.done = 1 AND s.deleted_at IS NULL AND s.duration_s > 0
     GROUP BY we.id ORDER BY w.started_at DESC, we.position DESC LIMIT ?`,
    limit,
  );
}

/** Segundos de cardio desde el lunes. */
export async function weekCardio(db: SQLiteDatabase, ref = new Date()): Promise<number> {
  const since = startOfWeek(ref).toISOString();
  const r = await db.getFirstAsync<{ s: number }>(
    `SELECT COALESCE(SUM(s.duration_s), 0) AS s
     FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.deleted_at IS NULL
     JOIN workouts w ON w.id = we.workout_id AND w.deleted_at IS NULL AND w.finished_at IS NOT NULL
     WHERE s.done = 1 AND s.deleted_at IS NULL AND w.started_at >= ?`,
    since,
  );
  return r?.s ?? 0;
}

/** La rutina que sigue: la siguiente a la última que entrenaste (rotación). */
export async function nextRoutineId(db: SQLiteDatabase): Promise<string | null> {
  const routines = await db.getAllAsync<{ id: string }>(
    `SELECT r.id FROM routines r WHERE r.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM routine_exercises re WHERE re.routine_id = r.id AND re.deleted_at IS NULL)
     ORDER BY r.position, r.created_at`,
  );
  if (!routines.length) return null;
  const last = await db.getFirstAsync<{ routineId: string | null }>(
    `SELECT routine_id AS routineId FROM workouts WHERE finished_at IS NOT NULL AND deleted_at IS NULL AND routine_id IS NOT NULL
     ORDER BY started_at DESC LIMIT 1`,
  );
  const i = routines.findIndex((r) => r.id === last?.routineId);
  return routines[(i + 1) % routines.length].id;
}

// ───────────────────────── Medidas ─────────────────────────

export const MEASURES = [
  { key: 'waist_cm', label: 'Cintura', unit: 'cm', basic: true },
  { key: 'chest_cm', label: 'Pecho', unit: 'cm', basic: true },
  { key: 'arm_cm', label: 'Brazo', unit: 'cm', basic: true },
  { key: 'thigh_cm', label: 'Pierna', unit: 'cm', basic: true },
  { key: 'hip_cm', label: 'Cadera', unit: 'cm', basic: false },
  { key: 'neck_cm', label: 'Cuello', unit: 'cm', basic: false },
  { key: 'body_fat', label: '% grasa', unit: '%', basic: false },
] as const;

export type MeasureKey = (typeof MEASURES)[number]['key'];

export type Measurement = { id: string; measuredAt: string; weightKg: number | null } & Record<MeasureKey, number | null>;

const COLS = 'id, measured_at AS measuredAt, weight_kg AS weightKg, waist_cm, chest_cm, arm_cm, thigh_cm, hip_cm, neck_cm, body_fat';

export async function listMeasurements(db: SQLiteDatabase): Promise<Measurement[]> {
  return db.getAllAsync<Measurement>(`SELECT ${COLS} FROM body_measurements WHERE deleted_at IS NULL ORDER BY measured_at`);
}

export async function addMeasurement(db: SQLiteDatabase, m: Omit<Measurement, 'id' | 'measuredAt'> & { measuredAt?: string }) {
  const id = randomUUID();
  const t = now();
  await db.runAsync(
    `INSERT INTO body_measurements (id, measured_at, weight_kg, waist_cm, chest_cm, arm_cm, thigh_cm, hip_cm, neck_cm, body_fat, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, m.measuredAt ?? t, m.weightKg, m.waist_cm, m.chest_cm, m.arm_cm, m.thigh_cm, m.hip_cm, m.neck_cm, m.body_fat, t, t,
  );
  await track(db, 'body_measurements', id, 'insert');
  return id;
}

export async function deleteMeasurement(db: SQLiteDatabase, id: string) {
  const t = now();
  await db.runAsync('UPDATE body_measurements SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, id);
  await track(db, 'body_measurements', id, 'delete');
}

// ───────────────────────── Fotos ─────────────────────────

export type Pose = 'front' | 'side' | 'back';
export const POSES: { key: Pose; label: string; hint: string }[] = [
  { key: 'front', label: 'Frente', hint: 'De frente, brazos un poco separados del cuerpo' },
  { key: 'side', label: 'Perfil', hint: 'De lado, brazos relajados' },
  { key: 'back', label: 'Espalda', hint: 'De espaldas, misma postura que de frente' },
];

export type PhotoSession = { id: string; takenAt: string; photos: Partial<Record<Pose, string>> };

export async function addPhoto(db: SQLiteDatabase, sessionId: string, pose: Pose, file: string, takenAt: string) {
  const id = randomUUID();
  const t = now();
  await db.runAsync(
    'INSERT INTO progress_photos (id, session_id, taken_at, pose, file, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, sessionId, takenAt, pose, file, t, t,
  );
  await track(db, 'progress_photos', id, 'insert');
}

export async function listPhotoSessions(db: SQLiteDatabase): Promise<PhotoSession[]> {
  const rows = await db.getAllAsync<{ sessionId: string; takenAt: string; pose: Pose; file: string }>(
    `SELECT session_id AS sessionId, taken_at AS takenAt, pose, file FROM progress_photos
     WHERE deleted_at IS NULL ORDER BY taken_at, created_at`,
  );
  const map = new Map<string, PhotoSession>();
  for (const r of rows) {
    const s = map.get(r.sessionId) ?? { id: r.sessionId, takenAt: r.takenAt, photos: {} };
    s.photos[r.pose] = r.file;
    map.set(r.sessionId, s);
  }
  return [...map.values()];
}

export async function deletePhotoSession(db: SQLiteDatabase, sessionId: string): Promise<string[]> {
  const files = await db.getAllAsync<{ id: string; file: string }>(
    'SELECT id, file FROM progress_photos WHERE session_id = ? AND deleted_at IS NULL',
    sessionId,
  );
  const t = now();
  for (const f of files) {
    await db.runAsync('UPDATE progress_photos SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, f.id);
    await track(db, 'progress_photos', f.id, 'delete');
  }
  return files.map((f) => f.file);
}

// ───────────────────────── Reporte de 3 meses ─────────────────────────

export type Report = {
  from: string;
  to: string;
  workouts: number;
  sets: number;
  volumeKg: number;
  records: RecordItem[];
  first: Measurement | null;
  last: Measurement | null;
  photos: { first: PhotoSession | null; last: PhotoSession | null };
};

export async function report(db: SQLiteDatabase, days = 90): Promise<Report> {
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const f = from.toISOString();
  const agg = await db.getFirstAsync<{ workouts: number; sets: number; volumeKg: number }>(
    `SELECT COUNT(DISTINCT w.id) AS workouts, COUNT(s.id) AS sets,
            COALESCE(SUM(COALESCE(s.weight_kg, 0) * COALESCE(s.reps, 0)), 0) AS volumeKg
     FROM workouts w
     LEFT JOIN workout_exercises we ON we.workout_id = w.id AND we.deleted_at IS NULL
     LEFT JOIN sets s ON s.workout_exercise_id = we.id AND s.deleted_at IS NULL AND s.done = 1 AND s.type != 'warmup' AND s.duration_s IS NULL
     WHERE w.finished_at IS NOT NULL AND w.deleted_at IS NULL AND w.started_at >= ?`,
    f,
  );
  const records = (await allRecords(db)).filter((r) => r.date >= f);
  const ms = await listMeasurements(db);
  // La medida "de inicio" es la última antes del periodo (o la primera dentro de él).
  const before = ms.filter((m) => m.measuredAt < f);
  const inside = ms.filter((m) => m.measuredAt >= f);
  const first = before.at(-1) ?? inside[0] ?? null;
  const last = inside.at(-1) ?? null;
  const ps = await listPhotoSessions(db);
  const psBefore = ps.filter((p) => p.takenAt < f);
  const psInside = ps.filter((p) => p.takenAt >= f);
  return {
    from: f,
    to: to.toISOString(),
    workouts: agg?.workouts ?? 0,
    sets: agg?.sets ?? 0,
    volumeKg: agg?.volumeKg ?? 0,
    records,
    first: first && last && first.id !== last.id ? first : null,
    last,
    photos: { first: psBefore.at(-1) ?? (psInside.length > 1 ? psInside[0] : null), last: psInside.at(-1) ?? null },
  };
}

// ───────────────────────── Fase 3: motivación ─────────────────────────


async function finishedWorkouts(db: SQLiteDatabase) {
  return db.getAllAsync<{ id: string; startedAt: string; finishedAt: string }>(
    `SELECT id, started_at AS startedAt, finished_at AS finishedAt FROM workouts
     WHERE finished_at IS NOT NULL AND deleted_at IS NULL ORDER BY started_at`,
  );
}

export async function weekGoalStatus(db: SQLiteDatabase, goal: number, now = new Date()): Promise<WeekStatus> {
  const ws = await finishedWorkouts(db);
  return weekStatus(ws.map((w) => new Date(w.startedAt)), goal, now);
}

export async function motivationStats(db: SQLiteDatabase, goal: number): Promise<Stats> {
  const ws = await finishedWorkouts(db);
  const vol = await db.getFirstAsync<{ v: number }>(
    `SELECT COALESCE(SUM(COALESCE(s.weight_kg, 0) * COALESCE(s.reps, 0)), 0) AS v
     FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.deleted_at IS NULL
     JOIN workouts w ON w.id = we.workout_id AND w.deleted_at IS NULL AND w.finished_at IS NOT NULL
     WHERE s.done = 1 AND s.deleted_at IS NULL AND s.type != 'warmup' AND s.duration_s IS NULL`,
  );
  const [records, ms, photos] = await Promise.all([allRecords(db), listMeasurements(db), listPhotoSessions(db)]);
  return {
    ...statsFromWorkouts(ws),
    records: records.length,
    bestStreak: weekStatus(ws.map((w) => new Date(w.startedAt)), goal).best,
    volumeKg: vol?.v ?? 0,
    measurements: ms.length,
    photoSessions: photos.length,
  };
}

export async function unlockedAchievements(db: SQLiteDatabase): Promise<Record<string, string>> {
  const rows = await db.getAllAsync<{ key: string; unlocked_at: string }>('SELECT key, unlocked_at FROM achievements');
  return Object.fromEntries(rows.map((r) => [r.key, r.unlocked_at]));
}

/** Revisa los logros y guarda los nuevos. Devuelve las claves recién desbloqueadas. */
export async function syncAchievements(db: SQLiteDatabase, goal: number): Promise<string[]> {
  const stats = await motivationStats(db, goal);
  const have = await unlockedAchievements(db);
  const fresh = earned(stats).filter((k) => !have[k]);
  const t = now();
  for (const k of fresh) {
    await db.runAsync('INSERT OR IGNORE INTO achievements (key, unlocked_at) VALUES (?, ?)', k, t);
    await track(db, 'achievements', k, 'insert');
  }
  // Orden del catálogo, para mostrarlos siempre igual.
  return ACHIEVEMENTS.map((a) => a.key).filter((k) => fresh.includes(k));
}

// ───────────────────────── Fase 3: resumen del mes ─────────────────────────

export type MonthSummary = {
  year: number;
  month: number; // 0-11
  workouts: number;
  minutes: number;
  sets: number;
  volumeKg: number;
  trainedDays: number[]; // días del mes (1-31) con entreno
  records: RecordItem[];
  topTarget: string | null;
  topExercise: string | null;
};

export async function monthSummary(db: SQLiteDatabase, year: number, month: number): Promise<MonthSummary> {
  const from = new Date(year, month, 1).toISOString();
  const to = new Date(year, month + 1, 1).toISOString();
  const ws = (await finishedWorkouts(db)).filter((w) => w.startedAt >= from && w.startedAt < to);
  const rows = await db.getAllAsync<{ exerciseId: string; n: number; v: number }>(
    `SELECT we.exercise_id AS exerciseId, COUNT(s.id) AS n,
            COALESCE(SUM(COALESCE(s.weight_kg, 0) * COALESCE(s.reps, 0)), 0) AS v
     FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id AND we.deleted_at IS NULL
     JOIN workouts w ON w.id = we.workout_id AND w.deleted_at IS NULL AND w.finished_at IS NOT NULL
     WHERE s.done = 1 AND s.deleted_at IS NULL AND s.type != 'warmup' AND s.duration_s IS NULL AND w.started_at >= ? AND w.started_at < ?
     GROUP BY we.exercise_id`,
    from,
    to,
  );
  const byTarget = new Map<string, number>();
  for (const r of rows) {
    const t = getExercise(r.exerciseId)?.target;
    if (t && t !== 'Cardio') byTarget.set(t, (byTarget.get(t) ?? 0) + r.n);
  }
  const top = [...byTarget.entries()].sort((a, b) => b[1] - a[1])[0];
  const topEx = [...rows].sort((a, b) => b.n - a.n)[0];
  return {
    year,
    month,
    workouts: ws.length,
    minutes: ws.reduce((m, w) => m + (new Date(w.finishedAt).getTime() - new Date(w.startedAt).getTime()) / 60000, 0),
    sets: rows.reduce((n, r) => n + r.n, 0),
    volumeKg: rows.reduce((v, r) => v + r.v, 0),
    trainedDays: [...new Set(ws.map((w) => new Date(w.startedAt).getDate()))].sort((a, b) => a - b),
    records: (await allRecords(db)).filter((r) => r.date >= from && r.date < to),
    topTarget: top?.[0] ?? null,
    topExercise: topEx?.exerciseId ?? null,
  };
}

/** Meses con al menos un entreno, del más reciente al más viejo. */
export async function monthsWithWorkouts(db: SQLiteDatabase): Promise<{ year: number; month: number }[]> {
  const seen = new Map<string, { year: number; month: number }>();
  for (const w of (await finishedWorkouts(db)).reverse()) {
    const d = new Date(w.startedAt);
    seen.set(`${d.getFullYear()}-${d.getMonth()}`, { year: d.getFullYear(), month: d.getMonth() });
  }
  return [...seen.values()];
}
