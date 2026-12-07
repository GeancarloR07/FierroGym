import type { SQLiteDatabase } from 'expo-sqlite';

import { setGymCatalog, type GymExerciseRow } from '@/data/exercises';
import { getLocal, setLocal } from '@/sync/engine';

// Biblioteca del gimnasio: se baja de la nube y se guarda en el celular, así funciona sin señal.

type Meta = { gymId: string; gymName: string; demoMedia: boolean; rev: number };
type Remote = { gym_id: string; gym_name: string; rev: number; demo_media: boolean; rows: GymExerciseRow[] | null } | null;

/** Al abrir la app: aplica lo que ya está guardado en el celular. */
export async function loadCatalog(db: SQLiteDatabase) {
  const meta = await readMeta(db);
  if (!meta) {
    setGymCatalog(null);
    return;
  }
  const rows = await db.getAllAsync<{ data: string }>('SELECT data FROM gym_catalog');
  setGymCatalog({ gymId: meta.gymId, gymName: meta.gymName, demoMedia: meta.demoMedia, rows: rows.map((r) => JSON.parse(r.data)) });
}

async function readMeta(db: SQLiteDatabase): Promise<Meta | null> {
  const raw = await getLocal(db, 'sync_catalog');
  try {
    return raw ? (JSON.parse(raw) as Meta) : null;
  } catch {
    return null;
  }
}

/** Trae los cambios del gimnasio. Devuelve true si algo cambió. */
export async function syncCatalog(db: SQLiteDatabase, fetch: (since: number) => Promise<Remote>): Promise<boolean> {
  const meta = await readMeta(db);
  let res = await fetch(meta?.rev ?? 0);
  if (!res) {
    if (!meta) return false;
    await db.runAsync('DELETE FROM gym_catalog');
    await setLocal(db, 'sync_catalog', null);
    setGymCatalog(null);
    return true;
  }
  // Cambió de gimnasio: se baja la lista completa del nuevo.
  if (meta && res.gym_id !== meta.gymId && res.rows === null) res = (await fetch(0))!;
  const next: Meta = { gymId: res.gym_id, gymName: res.gym_name, demoMedia: res.demo_media, rev: res.rev };
  const same = meta && meta.gymId === next.gymId && meta.gymName === next.gymName && meta.demoMedia === next.demoMedia && meta.rev === next.rev;
  if (res.rows) {
    const rows = res.rows;
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM gym_catalog');
      for (const r of rows) await db.runAsync('INSERT INTO gym_catalog (exercise_id, data) VALUES (?, ?)', r.exercise_id, JSON.stringify(r));
    });
  }
  await setLocal(db, 'sync_catalog', JSON.stringify(next));
  if (same && !res.rows) return false;
  await loadCatalog(db);
  return true;
}
