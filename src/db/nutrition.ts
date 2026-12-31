// Consultas de alimentación: lo que registra la persona en su celular.
import type { SQLiteDatabase } from 'expo-sqlite';

import type { Intake, PlanFood, Slot } from '@/lib/nutrition';
import { foodsJson, type DayRow, type LogStatus, type MealLog } from '@/lib/nutrition-day';
import { track } from './repo';

const now = () => new Date().toISOString();

const INTAKE_COLS = ['height_cm', 'birth_year', 'sex', 'activity', 'goal', 'allergies', 'intolerances', 'preferences', 'schedule', 'budget', 'conditions', 'consent_at'] as const;

/** Datos iniciales. Null si nunca los llenó. */
export async function getIntake(db: SQLiteDatabase): Promise<Intake | null> {
  return db.getFirstAsync<Intake>(`SELECT ${INTAKE_COLS.join(', ')} FROM nutrition_intake WHERE key = 'yo'`);
}

/** Guarda los datos. Sin la autorización no se guarda nada (el servidor también lo revisa). */
export async function saveIntake(db: SQLiteDatabase, i: Omit<Intake, 'consent_at'>) {
  const prev = await getIntake(db);
  const row: Intake = { ...i, consent_at: prev?.consent_at ?? now() }; // la fecha definitiva la pone el servidor
  await db.runAsync(
    `INSERT INTO nutrition_intake (key, ${INTAKE_COLS.join(', ')}, updated_at) VALUES ('yo', ${INTAKE_COLS.map(() => '?').join(', ')}, ?)
     ON CONFLICT(key) DO UPDATE SET ${INTAKE_COLS.map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = excluded.updated_at`,
    ...INTAKE_COLS.map((c) => row[c]), now(),
  );
  await track(db, 'nutrition_intake', 'yo', 'update');
}

/** Quita la autorización: el entrenador deja de ver todo. Lo registrado sigue siendo de la persona. */
export async function revokeConsent(db: SQLiteDatabase) {
  await db.runAsync("UPDATE nutrition_intake SET consent_at = NULL, updated_at = ? WHERE key = 'yo'", now());
  await track(db, 'nutrition_intake', 'yo', 'update');
}

// ───────── Día a día ─────────

type LogRow = Omit<MealLog, 'foods'> & { foods: string | null };
const parseList = <T,>(s: string | null | undefined): T[] => {
  try {
    const x = JSON.parse(s ?? '[]');
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
};
const LOG_COLS = 'id, date, slot, status, option, foods, kcal, protein_g, photo_path, taken_at, note';

/** Comidas registradas entre dos días (incluidos). */
export async function listLogs(db: SQLiteDatabase, from: string, to: string): Promise<MealLog[]> {
  const rows = await db.getAllAsync<LogRow>(`SELECT ${LOG_COLS} FROM nutrition_logs WHERE deleted_at IS NULL AND date BETWEEN ? AND ? ORDER BY date`, from, to);
  return rows.map((r) => ({ ...r, foods: parseList<PlanFood>(r.foods) }));
}

/** Registra (o corrige) una comida. La foto que ya tenía se conserva. */
export async function logMeal(db: SQLiteDatabase, l: { date: string; slot: Slot; status: LogStatus; option: number | null; foods: PlanFood[]; kcal: number | null; protein_g: number | null; note?: string | null }) {
  const id = `${l.date}:${l.slot}`;
  await db.runAsync(
    `INSERT INTO nutrition_logs (id, date, slot, status, option, foods, kcal, protein_g, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET status = excluded.status, option = excluded.option, foods = excluded.foods, kcal = excluded.kcal, protein_g = excluded.protein_g,
       note = excluded.note, updated_at = excluded.updated_at, deleted_at = NULL`,
    id, l.date, l.slot, l.status, l.option, l.foods.length ? foodsJson(l.foods) : null, l.kcal, l.protein_g, l.note ?? null, now(),
  );
  await track(db, 'nutrition_logs', id, 'update');
}

/** Deshacer: la comida vuelve a quedar pendiente. */
export async function clearMeal(db: SQLiteDatabase, date: string, slot: Slot) {
  const id = `${date}:${slot}`;
  const t = now();
  await db.runAsync('UPDATE nutrition_logs SET deleted_at = ?, updated_at = ? WHERE id = ?', t, t, id);
  await track(db, 'nutrition_logs', id, 'delete');
}

export async function getDay(db: SQLiteDatabase, date: string): Promise<DayRow> {
  const r = await db.getFirstAsync<{ water_ml: number | null; supplements: string | null }>('SELECT water_ml, supplements FROM nutrition_days WHERE date = ?', date);
  return { water_ml: r?.water_ml ?? 0, supplements: parseList<string>(r?.supplements) };
}

export async function saveDay(db: SQLiteDatabase, date: string, d: DayRow) {
  await db.runAsync(
    `INSERT INTO nutrition_days (date, water_ml, supplements, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(date) DO UPDATE SET water_ml = excluded.water_ml, supplements = excluded.supplements, updated_at = excluded.updated_at`,
    date, Math.max(0, Math.min(15000, Math.round(d.water_ml))), JSON.stringify(d.supplements), now(),
  );
  await track(db, 'nutrition_days', date, 'update');
}

/** ¿Entrenó ese día (en Colombia)? */
export async function trainedOn(db: SQLiteDatabase, date: string): Promise<boolean> {
  const from = new Date(Date.parse(`${date}T00:00:00-05:00`)).toISOString();
  const to = new Date(Date.parse(`${date}T00:00:00-05:00`) + 86400000).toISOString();
  return !!(await db.getFirstAsync('SELECT 1 FROM workouts WHERE deleted_at IS NULL AND started_at >= ? AND started_at < ? LIMIT 1', from, to));
}
