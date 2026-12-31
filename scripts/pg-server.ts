// Servidor de pruebas: Postgres real (PGlite) con la misma base de datos que Supabase.
// Simula `auth.users` y `auth.uid()`, y llama a las funciones como lo haría la app.
import { readdirSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const AUTH_STUB = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
`;

export class TestServer {
  db = new PGlite();

  static async start(root = process.cwd()) {
    const s = new TestServer();
    await s.db.exec(AUTH_STUB);
    // Todas las migraciones de la base (las de Storage necesitan el Storage real de Supabase).
    for (const f of readdirSync(`${root}/supabase/migrations`).filter((x) => x.endsWith('.sql') && !x.includes('storage')).sort()) {
      await s.db.exec(readFileSync(`${root}/supabase/migrations/${f}`, 'utf8'));
    }
    return s;
  }

  async signUp(email: string, name: string): Promise<string> {
    const id = randomUUID();
    await this.db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, email, { name }]);
    return id;
  }

  /** Llama una función RPC como el usuario `uid` (o sin sesión si es null). Igual que supabase.rpc(fn, args). */
  async rpc<T = unknown>(uid: string | null, fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const names = Object.keys(args);
    const sql = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`;
    return this.db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
      const res = await tx.query<{ r: T }>(sql, names.map((n) => {
        const v = args[n];
        // Lista de ids → arreglo de Postgres, como hace la API de Supabase.
        if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return `{${v.join(',')}}`;
        return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
      }));
      return res.rows[0]?.r as T;
    });
  }
}
