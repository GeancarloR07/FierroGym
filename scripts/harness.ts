// Arnés para correr el código de la app en Node: SQLite real (node:sqlite) con la API de expo-sqlite,
// y reemplazos de los módulos nativos que no existen fuera del celular.
/* eslint-disable @typescript-eslint/no-require-imports */
import { randomBytes, randomUUID } from 'node:crypto';
import Module from 'node:module';
import { DatabaseSync } from 'node:sqlite';

// Módulos nativos que no existen en Node: los reemplazamos.
const M = Module as unknown as { _resolveFilename: (r: string, ...a: unknown[]) => string; _cache: Record<string, unknown> };
const origResolve = M._resolveFilename;
M._resolveFilename = function (request: string, ...rest: unknown[]) {
  if (request === 'expo-crypto') return 'expo-crypto-shim';
  if (request === 'expo-image') return 'expo-image-shim';
  if (request === 'expo-secure-store') return 'expo-secure-store-shim';
  if (request === 'react-native') return 'react-native-shim';
  return origResolve.call(this, request, ...rest);
};
(require.cache as Record<string, unknown>)['expo-crypto-shim'] = { id: 'x', filename: 'x', loaded: true, exports: { randomUUID, getRandomBytes: (n: number) => new Uint8Array(randomBytes(n)) } };
(require.cache as Record<string, unknown>)['expo-image-shim'] = { id: 'y', filename: 'y', loaded: true, exports: { Image: { prefetch: async () => true } } };
(require.cache as Record<string, unknown>)['expo-secure-store-shim'] = { id: 'z', filename: 'z', loaded: true, exports: {} };
(require.cache as Record<string, unknown>)['react-native-shim'] = { id: 'r', filename: 'r', loaded: true, exports: { Platform: { OS: 'android' } } };
for (const ext of ['.jpg', '.png']) (require as unknown as { extensions: Record<string, (m: { exports: unknown }) => void> }).extensions[ext] = (m) => { m.exports = 0; };

type Params = unknown[];
function flat(params: Params): (string | number | null)[] {
  return (params.length === 1 && Array.isArray(params[0]) ? params[0] : params) as (string | number | null)[];
}
export class FakeDb {
  raw = new DatabaseSync(':memory:');
  async execAsync(sql: string) { this.raw.exec(sql); }
  async runAsync(sql: string, ...p: Params) { return this.raw.prepare(sql).run(...flat(p)); }
  async getAllAsync<T>(sql: string, ...p: Params) { return this.raw.prepare(sql).all(...flat(p)) as T[]; }
  async getFirstAsync<T>(sql: string, ...p: Params) { return (this.raw.prepare(sql).get(...flat(p)) ?? null) as T | null; }
  async withTransactionAsync(fn: () => Promise<void>) {
    this.raw.exec('BEGIN');
    try { await fn(); this.raw.exec('COMMIT'); } catch (e) { this.raw.exec('ROLLBACK'); throw e; }
  }
}

