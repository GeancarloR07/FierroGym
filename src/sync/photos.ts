import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

// Fotos de progreso ↔ Storage (bucket privado "fotos", carpeta del usuario).
// Se suben las que faltan, se bajan las que no están en este celular y se borran las eliminadas.

export interface FileTransport {
  upload(path: string, localUri: string): Promise<void>;
  download(path: string, dest: File): Promise<void>;
  remove(path: string): Promise<void>;
}

export async function syncPhotos(db: SQLiteDatabase, files: FileTransport, userId: string): Promise<number> {
  if (Platform.OS === 'web') return 0; // en la web no hay archivos locales
  let moved = 0;
  const done = new Set(
    (await db.getAllAsync<{ file: string }>('SELECT file FROM synced_files')).map((r) => r.file),
  );
  const rows = await db.getAllAsync<{ file: string; deleted: number }>(
    'SELECT file, deleted_at IS NOT NULL AS deleted FROM progress_photos',
  );
  const now = new Date().toISOString();
  for (const r of rows) {
    const remote = `${userId}/${r.file}`;
    const local = new File(Paths.document, r.file);
    try {
      if (r.deleted) {
        if (done.has(r.file)) {
          await files.remove(remote);
          await db.runAsync('DELETE FROM synced_files WHERE file = ?', r.file);
          moved++;
        }
        if (local.exists) local.delete();
        continue;
      }
      if (local.exists && !done.has(r.file)) {
        await files.upload(remote, local.uri);
      } else if (!local.exists) {
        // Celular nuevo: la foto está en la nube pero no aquí.
        const dir = new Directory(Paths.document, r.file.split('/').slice(0, -1).join('/'));
        dir.create({ intermediates: true, idempotent: true });
        await files.download(remote, local);
      } else continue;
      await db.runAsync('INSERT OR REPLACE INTO synced_files (file, at) VALUES (?, ?)', r.file, now);
      moved++;
    } catch {
      // Una foto que falla no detiene el resto: se reintenta en la próxima sincronización.
    }
  }
  return moved;
}

/** Al cerrar sesión: borra las fotos de este celular (quedan en la nube). */
export function deleteLocalPhotoFiles() {
  if (Platform.OS === 'web') return;
  try {
    for (const name of ['fotos', 'comidas']) {
      const dir = new Directory(Paths.document, name);
      if (dir.exists) dir.delete();
    }
  } catch {
    // si no se pudo, no impide cerrar sesión
  }
}
