// Consultas de alimentación: lo que registra la persona en su celular.
import type { SQLiteDatabase } from 'expo-sqlite';

import type { Intake } from '@/lib/nutrition';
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
