// Motor de sincronización: sube lo que cambió en el celular y baja lo nuevo de la nube.
// No depende de Supabase directamente: recibe un `Transport` (en pruebas, un Postgres local).
import type { SQLiteDatabase } from 'expo-sqlite';

import { notifyRemoteChange } from './events';

export type PullRow = { t: string; rev: number; data: Record<string, unknown> };
export type PullResult = {
  rows: PullRow[];
  rev: number;
  more: boolean;
  profile: { display_name: string; settings: Record<string, string>; settings_updated_at: string | null } | null;
};
export type PushPayload = {
  tables: Record<string, Record<string, unknown>[]>;
  settings?: Record<string, string>;
  settings_updated_at?: string;
};

export interface Transport {
  push(p: PushPayload): Promise<void>;
  pull(since: number, limit: number): Promise<PullResult>;
}

/** Tablas que viajan a la nube, con su llave en el celular. */
export const SYNC_TABLES: { name: string; pk: string }[] = [
  { name: 'routines', pk: 'id' },
  { name: 'routine_exercises', pk: 'id' },
  { name: 'workouts', pk: 'id' },
  { name: 'workout_exercises', pk: 'id' },
  { name: 'sets', pk: 'id' },
  { name: 'exercise_notes', pk: 'exercise_id' },
  { name: 'exercise_prefs', pk: 'exercise_id' },
  { name: 'body_measurements', pk: 'id' },
  { name: 'progress_photos', pk: 'id' },
  { name: 'achievements', pk: 'key' },
  { name: 'nutrition_intake', pk: 'key' },
  { name: 'nutrition_logs', pk: 'id' },
  { name: 'nutrition_days', pk: 'date' },
  { name: 'nutrition_checkins', pk: 'week' },
];

/** Ajustes del usuario que lo siguen a cualquier celular (el resto son del aparato). */
export const SYNC_SETTINGS = [
  'onboarded',
  'experience',
  'unit',
  'weekly_goal',
  'gym',
  'track_rir',
  'rest_sound',
  'rest_vibrate',
  'reeval_weeks',
  'tips_seen',
  'warmup_mode',
];

const PUSH_CHUNK = 400;
const PULL_PAGE = 500;
/** Al bajar se repiten las últimas 100 versiones por si un cambio del servidor llegó tarde. */
const PULL_OVERLAP = 100;

// ───────────── Estado local de la sincronización (no se sube ni entra al respaldo) ─────────────

export async function getLocal(db: SQLiteDatabase, key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return r?.value ?? null;
}

export async function setLocal(db: SQLiteDatabase, key: string, value: string | null) {
  if (value == null) await db.runAsync('DELETE FROM settings WHERE key = ?', key);
  else await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

/** Cambios del celular que todavía no subieron. */
export async function pendingCount(db: SQLiteDatabase): Promise<number> {
  const seq = Number((await getLocal(db, 'sync_push_seq')) ?? 0);
  const r = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(DISTINCT table_name || ':' || row_id) AS n FROM outbox
     WHERE seq > ? AND (table_name != 'settings' OR row_id IN (${SYNC_SETTINGS.map(() => '?').join(',')}))`,
    seq,
    ...SYNC_SETTINGS,
  );
  return r?.n ?? 0;
}

// ───────────────────────── Subir ─────────────────────────

async function rowsOf(db: SQLiteDatabase, table: string, pk: string, ids: string[] | null) {
  if (ids && ids.length === 0) return [];
  const out: Record<string, unknown>[] = [];
  if (!ids) return db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${table}`);
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    out.push(...(await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${table} WHERE ${pk} IN (${part.map(() => '?').join(',')})`, ...part)));
  }
  return out;
}

function forServer(table: string, row: Record<string, unknown>) {
  // Los logros no tienen updated_at en el celular: su fecha es la de desbloqueo.
  if (table === 'achievements') return { ...row, updated_at: row.unlocked_at };
  return row;
}

export async function push(
  db: SQLiteDatabase,
  transport: Transport,
  opts: { full: boolean; skip?: Map<string, string | null> },
): Promise<number> {
  const fromSeq = Number((await getLocal(db, 'sync_push_seq')) ?? 0);
  const entries = await db.getAllAsync<{ seq: number; table_name: string; row_id: string }>(
    'SELECT seq, table_name, row_id FROM outbox WHERE seq > ? ORDER BY seq',
    opts.full ? -1 : fromSeq,
  );
  const maxSeq = entries.reduce((m, e) => Math.max(m, e.seq), fromSeq);
  // Una importación de respaldo reemplazó todo: se sube completo.
  const full = opts.full || entries.some((e) => e.table_name === '*');

  const tables: Record<string, Record<string, unknown>[]> = {};
  let count = 0;
  for (const t of SYNC_TABLES) {
    const ids = full ? null : [...new Set(entries.filter((e) => e.table_name === t.name).map((e) => e.row_id))];
    const rows = (await rowsOf(db, t.name, t.pk, ids))
      // En la primera conexión no se re-suben filas que acaban de bajar idénticas.
      .filter((r) => !opts.skip || opts.skip.get(`${t.name}:${r[t.pk]}`) !== (r.updated_at ?? r.unlocked_at ?? null))
      .map((r) => forServer(t.name, r));
    if (rows.length) tables[t.name] = rows;
    count += rows.length;
  }

  // Ajustes: si cambiaron aquí; en la primera conexión, solo si la cuenta todavía no tenía.
  const settingsChanged = opts.skip
    ? !(await getLocal(db, 'sync_settings_at'))
    : full || entries.some((e) => e.table_name === 'settings' && SYNC_SETTINGS.includes(e.row_id));
  let settings: Record<string, string> | undefined;
  if (settingsChanged) {
    const rows = await db.getAllAsync<{ key: string; value: string }>(
      `SELECT key, value FROM settings WHERE key IN (${SYNC_SETTINGS.map(() => '?').join(',')})`,
      ...SYNC_SETTINGS,
    );
    if (rows.length) settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }

  // De a pedazos, para no mandar un entreno gigante en una sola llamada.
  const flat = SYNC_TABLES.flatMap((t) => (tables[t.name] ?? []).map((row) => ({ t: t.name, row })));
  const at = new Date().toISOString();
  for (let i = 0; i < Math.max(flat.length, settings ? 1 : 0); i += PUSH_CHUNK) {
    const part = flat.slice(i, i + PUSH_CHUNK);
    const payload: PushPayload = { tables: {} };
    for (const { t, row } of part) (payload.tables[t] ??= []).push(row);
    if (settings && i === 0) {
      payload.settings = settings;
      payload.settings_updated_at = at;
    }
    await transport.push(payload);
  }

  if (settings) await setLocal(db, 'sync_settings_at', at);
  await setLocal(db, 'sync_push_seq', String(maxSeq));
  await db.runAsync('DELETE FROM outbox WHERE seq <= ?', maxSeq); // ya están en la nube
  return count + (settings ? 1 : 0);
}

// ───────────────────────── Bajar ─────────────────────────

const columnsCache = new Map<string, string[]>();
async function columnsOf(db: SQLiteDatabase, table: string) {
  if (!columnsCache.has(table)) {
    const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    columnsCache.set(table, cols.map((c) => c.name));
  }
  return columnsCache.get(table)!;
}

/** Guarda una fila que llegó de la nube SIN anotarla para subir (ya está allá). Gana la más reciente. */
async function applyRow(db: SQLiteDatabase, table: string, pk: string, data: Record<string, unknown>) {
  const cols = await columnsOf(db, table);
  const keys = Object.keys(data).filter((k) => cols.includes(k));
  if (!keys.includes(pk)) return;
  const values = keys.map((k) => {
    const v = data[k];
    return v == null ? null : typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : String(v);
  });
  const updates = keys.filter((k) => k !== pk).map((k) => `${k} = excluded.${k}`);
  const newer = cols.includes('updated_at') ? ` WHERE ${table}.updated_at IS NULL OR ${table}.updated_at <= excluded.updated_at` : '';
  await db.runAsync(
    `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})
     ON CONFLICT(${pk}) DO ${updates.length ? `UPDATE SET ${updates.join(', ')}${newer}` : 'NOTHING'}`,
    ...values,
  );
}

export async function pull(db: SQLiteDatabase, transport: Transport, seen?: Map<string, string | null>): Promise<number> {
  const saved = Number((await getLocal(db, 'sync_pull_rev')) ?? 0);
  let since = Math.max(0, saved - PULL_OVERLAP);
  let applied = 0;
  // La nube manda las filas en el orden en que cambiaron, no padres antes que hijos
  // (una rutina renombrada llega DESPUÉS de sus ejercicios). Mientras se baja, no se
  // revisan las referencias entre tablas; al final todo queda completo.
  await db.execAsync('PRAGMA foreign_keys = OFF;');
  try {
  for (let page = 0; page < 10000; page++) {
    const res = await transport.pull(since, PULL_PAGE);
    if (res.rows.length || res.profile) {
      await db.withTransactionAsync(async () => {
        for (const r of res.rows) {
          const t = SYNC_TABLES.find((x) => x.name === r.t);
          if (!t) continue;
          await applyRow(db, t.name, t.pk, r.data);
          seen?.set(`${t.name}:${r.data[t.pk]}`, (r.data.updated_at ?? r.data.unlocked_at ?? null) as string | null);
        }
        if (res.profile) {
          await setLocal(db, 'sync_display_name', res.profile.display_name ?? '');
          const mine = await getLocal(db, 'sync_settings_at');
          const theirs = res.profile.settings_updated_at;
          // Ajustes: si los de la nube son más nuevos que los últimos que subió este celular.
          if (theirs && (!mine || theirs > mine)) {
            for (const [k, v] of Object.entries(res.profile.settings ?? {})) {
              if (SYNC_SETTINGS.includes(k) && v != null) await setLocal(db, k, String(v));
            }
            await setLocal(db, 'sync_settings_at', theirs);
          }
        }
      });
    }
    applied += res.rows.filter((r) => r.rev > saved).length + (res.profile ? 1 : 0);
    since = res.rev;
    if (!res.more) break;
  }
  } finally {
    await db.execAsync('PRAGMA foreign_keys = ON;');
  }
  await setLocal(db, 'sync_pull_rev', String(Math.max(saved, since)));
  return applied;
}

// ───────────────────────── Todo junto ─────────────────────────

export type SyncResult = { pushed: number; pulled: number };

/**
 * Una pasada completa: primero sube (para que lo de este celular gane si es más nuevo),
 * después baja. Si este celular es nuevo para la cuenta, sube TODO lo que tenga.
 */
export async function syncOnce(db: SQLiteDatabase, transport: Transport, userId: string): Promise<SyncResult> {
  const linked = await getLocal(db, 'sync_user');
  let pushed: number;
  let pulled: number;
  if (linked !== userId) {
    // Primera vez de este celular con esta cuenta: primero baja lo que la cuenta ya tenía
    // (ajustes incluidos), después sube lo de este celular que la nube no tenga.
    await setLocal(db, 'sync_push_seq', '0');
    await setLocal(db, 'sync_pull_rev', '0');
    await setLocal(db, 'sync_settings_at', null);
    const seen = new Map<string, string | null>();
    pulled = await pull(db, transport, seen);
    pushed = await push(db, transport, { full: true, skip: seen });
    await setLocal(db, 'sync_user', userId);
  } else {
    pushed = await push(db, transport, { full: false });
    pulled = await pull(db, transport);
  }
  await setLocal(db, 'sync_last_at', new Date().toISOString());
  if (pulled > 0) notifyRemoteChange();
  return { pushed, pulled };
}

/** Al cerrar sesión: este celular queda limpio (los datos siguen en la nube). */
export async function wipeLocal(db: SQLiteDatabase) {
  await db.withTransactionAsync(async () => {
    for (const t of [...SYNC_TABLES].reverse()) await db.runAsync(`DELETE FROM ${t.name}`);
    await db.runAsync('DELETE FROM outbox');
    await db.runAsync('DELETE FROM synced_files');
    await db.runAsync('DELETE FROM gym_catalog');
    await db.runAsync('DELETE FROM base_media');
    await db.runAsync('DELETE FROM gym_foods');
    await db.runAsync('DELETE FROM settings');
  });
  notifyRemoteChange();
}
