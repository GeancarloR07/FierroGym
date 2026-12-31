import type { SQLiteDatabase } from 'expo-sqlite';

import { track } from '@/db/repo';
import { addDays, bogotaDay } from '@/lib/nutrition';

// Fotos de las comidas ↔ Storage (bucket privado "nutricion"). Se toman sin señal, suben después
// y se borran solas a los 30 días. Sin nada de Expo aquí: así se prueba sin teléfono.

/** Días que dura una foto. Con eso el almacenamiento no crece sin fin. */
export const KEEP_DAYS = 30;

export interface MealFiles {
  upload(path: string, localUri: string): Promise<void>;
  remove(path: string): Promise<void>;
}
export interface LocalFiles {
  /** Dirección del archivo si está en este celular. */
  uri(local: string): string | null;
  remove(local: string): void;
}

/** `<persona>/<fecha>/<archivo>.jpg` en la nube → `comidas/<fecha>/<archivo>.jpg` en el celular. */
export const localPhoto = (path: string) => `comidas/${path.split('/').slice(1).join('/')}`;

export async function syncMealPhotos(db: SQLiteDatabase, files: MealFiles, local: LocalFiles, userId: string, today: string = bogotaDay()): Promise<number> {
  let moved = 0;
  const rows = await db.getAllAsync<{ id: string; date: string; photo_path: string }>('SELECT id, date, photo_path FROM nutrition_logs WHERE photo_path IS NOT NULL AND deleted_at IS NULL');
  const done = new Set((await db.getAllAsync<{ file: string }>("SELECT file FROM synced_files WHERE file LIKE 'comidas/%'")).map((r) => r.file));
  const oldest = addDays(today, -KEEP_DAYS);
  const live = new Set<string>();

  async function drop(path: string, id?: string) {
    const file = localPhoto(path);
    await files.remove(path);
    local.remove(file);
    await db.runAsync('DELETE FROM synced_files WHERE file = ?', file);
    if (id) {
      await db.runAsync('UPDATE nutrition_logs SET photo_path = NULL, updated_at = ? WHERE id = ?', new Date().toISOString(), id);
      await track(db, 'nutrition_logs', id, 'update');
    }
    moved++;
  }

  for (const r of rows) {
    const file = localPhoto(r.photo_path);
    try {
      if (r.date < oldest) {
        await drop(r.photo_path, r.id);
        continue;
      }
      live.add(file);
      const uri = local.uri(file);
      if (!uri || done.has(file)) continue;
      await files.upload(r.photo_path, uri);
      await db.runAsync('INSERT OR REPLACE INTO synced_files (file, at) VALUES (?, ?)', file, new Date().toISOString());
      moved++;
    } catch {
      live.add(file); // falló: se intenta en la próxima sincronización
    }
  }
  // Fotos que se cambiaron por otra o de comidas que se deshicieron.
  for (const file of done) {
    if (live.has(file) || rows.some((r) => localPhoto(r.photo_path) === file)) continue;
    await drop(`${userId}/${file.slice('comidas/'.length)}`).catch(() => {});
  }
  return moved;
}
