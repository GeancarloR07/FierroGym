import type { SQLiteDatabase } from 'expo-sqlite';

import { BACKUP_TABLES, SCHEMA_VERSION } from './schema';

// Ajustes que son del celular, no del usuario: no viajan en el respaldo.
const LOCAL_SETTINGS = ['rest', 'cardio', 'reeval_notification'];
// …ni el estado de la sincronización (sync_*): es de este celular y esta sesión.
const isLocal = (key: unknown) => LOCAL_SETTINGS.includes(String(key)) || String(key).startsWith('sync_');

export type Backup = {
  app: 'fierro';
  schema: number;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
};

export async function exportData(db: SQLiteDatabase): Promise<Backup> {
  const tables: Backup['tables'] = {};
  for (const t of BACKUP_TABLES) {
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${t}`);
    tables[t] = t === 'settings' ? rows.filter((r) => !isLocal(r.key)) : rows;
  }
  return { app: 'fierro', schema: SCHEMA_VERSION, exportedAt: new Date().toISOString(), tables };
}

export function summarize(b: Backup) {
  return {
    workouts: b.tables.workouts?.filter((w) => w.finished_at && !w.deleted_at).length ?? 0,
    routines: b.tables.routines?.filter((r) => !r.deleted_at).length ?? 0,
    measurements: b.tables.body_measurements?.filter((m) => !m.deleted_at).length ?? 0,
    exportedAt: b.exportedAt,
  };
}

/** Revisa que el archivo sea un respaldo de Fierro que esta versión entiende. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un respaldo válido.');
  }
  const b = data as Partial<Backup>;
  if (b?.app !== 'fierro' || typeof b.schema !== 'number' || typeof b.tables !== 'object' || !b.tables) {
    throw new Error('Este archivo no es un respaldo de Fierro.');
  }
  if (b.schema > SCHEMA_VERSION) throw new Error('El respaldo es de una versión más nueva de Fierro. Actualiza la app primero.');
  return b as Backup;
}

/**
 * Reemplaza TODOS los datos por los del respaldo, en una sola transacción:
 * si algo falla, no se cambia nada. Solo acepta columnas que existen en cada tabla.
 */
export async function importData(db: SQLiteDatabase, b: Backup) {
  await db.withTransactionAsync(async () => {
    for (const t of [...BACKUP_TABLES].reverse()) {
      if (t === 'settings') await db.runAsync(`DELETE FROM settings WHERE key NOT IN (${LOCAL_SETTINGS.map(() => '?').join(',')}) AND substr(key, 1, 5) != 'sync_'`, ...LOCAL_SETTINGS);
      else await db.runAsync(`DELETE FROM ${t}`);
    }
    for (const t of BACKUP_TABLES) {
      const rows = b.tables[t] ?? [];
      if (!rows.length) continue;
      const cols = (await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${t})`)).map((c) => c.name);
      for (const row of rows) {
        if (t === 'settings' && isLocal(row.key)) continue;
        const keys = Object.keys(row).filter((k) => cols.includes(k));
        if (!keys.length) continue;
        const values = keys.map((k) => {
          const v = row[k];
          return v == null ? null : typeof v === 'number' ? v : String(v);
        });
        await db.runAsync(
          `INSERT OR REPLACE INTO ${t} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          ...values,
        );
      }
    }
    await db.runAsync("INSERT INTO outbox (table_name, row_id, op, at) VALUES ('*', 'import', 'update', ?)", new Date().toISOString());
  });
}
