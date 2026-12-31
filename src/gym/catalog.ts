import type { SQLiteDatabase } from 'expo-sqlite';

import { setBaseMedia, setGymCatalog, setHiddenMedia, type GymExerciseRow, type MediaRow } from '@/data/exercises';
import { setGymFoods, type GymFoodRow } from '@/data/foods';
import { getHiddenMedia, setHideMedia } from '@/db/repo';
import { getLocal, setLocal } from '@/sync/engine';
import { notifyRemoteChange } from '@/sync/events';

// Biblioteca del gimnasio: se baja de la nube y se guarda en el celular, así funciona sin señal.

type Meta = { gymId: string; gymName: string; demoMedia: boolean; rev: number; mine?: MediaRow[] };
type Remote = { gym_id: string; gym_name: string; rev: number; demo_media: boolean; rows: GymExerciseRow[] | null; foods?: GymFoodRow[] | null; mine?: MediaRow[] } | null;

/** Al abrir la app: aplica lo que ya está guardado en el celular. */
export async function loadCatalog(db: SQLiteDatabase) {
  setHiddenMedia(await getHiddenMedia(db));
  const base = await db.getAllAsync<{ data: string }>('SELECT data FROM base_media');
  setBaseMedia(base.map((r) => JSON.parse(r.data)));
  const foods = await db.getAllAsync<{ data: string }>('SELECT data FROM gym_foods');
  setGymFoods(foods.map((r) => JSON.parse(r.data)));
  const meta = await readMeta(db);
  if (!meta) {
    setGymCatalog(null);
    return;
  }
  const rows = await db.getAllAsync<{ data: string }>('SELECT data FROM gym_catalog');
  setGymCatalog({ gymId: meta.gymId, gymName: meta.gymName, demoMedia: meta.demoMedia, rows: rows.map((r) => JSON.parse(r.data)), mine: meta.mine });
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
    await db.runAsync('DELETE FROM gym_foods');
    await setLocal(db, 'sync_catalog', null);
    setGymCatalog(null);
    setGymFoods([]);
    return true;
  }
  // Cambió de gimnasio: se baja la lista completa del nuevo.
  if (meta && res.gym_id !== meta.gymId && res.rows === null) res = (await fetch(0))!;
  const next: Meta = { gymId: res.gym_id, gymName: res.gym_name, demoMedia: res.demo_media, rev: res.rev, mine: res.mine ?? [] };
  const same = meta && JSON.stringify(meta) === JSON.stringify(next);
  if (res.rows) {
    const rows = res.rows;
    const foods = res.foods ?? []; // una nube sin la migración 0009 todavía no los manda
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM gym_catalog');
      for (const r of rows) await db.runAsync('INSERT INTO gym_catalog (exercise_id, data) VALUES (?, ?)', r.exercise_id, JSON.stringify(r));
      await db.runAsync('DELETE FROM gym_foods');
      for (const f of foods) await db.runAsync('INSERT INTO gym_foods (food_id, data) VALUES (?, ?)', f.food_id, JSON.stringify(f));
    });
  }
  await setLocal(db, 'sync_catalog', JSON.stringify(next));
  if (same && !res.rows) return false;
  await loadCatalog(db);
  return true;
}

/** Catálogo base de Fierro: baja solo lo nuevo. Devuelve true si algo cambió. */
export async function syncBase(db: SQLiteDatabase, fetch: (since: number) => Promise<{ rev: number; rows: MediaRow[] }>): Promise<boolean> {
  const since = Number((await getLocal(db, 'sync_base_rev')) ?? 0);
  const res = await fetch(since);
  if (!res.rows.length) return false;
  await db.withTransactionAsync(async () => {
    for (const r of res.rows) {
      if (r.video_path || r.media_off) {
        await db.runAsync('INSERT INTO base_media (exercise_id, data) VALUES (?, ?) ON CONFLICT(exercise_id) DO UPDATE SET data = excluded.data', r.exercise_id, JSON.stringify(r));
      } else await db.runAsync('DELETE FROM base_media WHERE exercise_id = ?', r.exercise_id); // volvió a como venía
    }
    await setLocal(db, 'sync_base_rev', String(res.rev));
  });
  await loadCatalog(db);
  return true;
}

/** La persona oculta (o vuelve a mostrar) el video de un ejercicio, solo para ella. */
export async function hideMedia(db: SQLiteDatabase, exerciseId: string, hide: boolean) {
  await setHideMedia(db, exerciseId, hide);
  setHiddenMedia(await getHiddenMedia(db));
  notifyRemoteChange(); // las pantallas abiertas se repintan
}

/** Al cerrar sesión o borrar todo. */
export function clearCatalog() {
  setGymCatalog(null);
  setBaseMedia([]);
  setHiddenMedia([]);
  setGymFoods([]);
}
