// Supabase de mentiras para probar la app web de punta a punta sin internet:
// misma base de datos (PGlite con las migraciones reales), login con correo y contraseña,
// llamadas RPC y Storage, con las mismas rutas HTTP que usa supabase-js.
//   npx tsx scripts/fake-supabase.ts   →  http://127.0.0.1:54321
import { randomUUID } from 'node:crypto';
import http from 'node:http';

import { DEMO_PASSWORD, DEMO_USERS, seedDemo } from './demo-data';
import { TestServer } from './pg-server';

const PORT = Number(process.env.PORT ?? 54321);

type User = { id: string; email: string; password: string; name: string; created_at: string };

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function main() {
  const pg = await TestServer.start();
  const users = new Map<string, User>(); // por correo
  const tokens = new Map<string, string>(); // token → user id
  const files = new Map<string, Buffer>();

  function session(u: User) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const access = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, exp, role: 'authenticated', aud: 'authenticated', email: u.email })}.firma`;
    const refresh = randomUUID();
    tokens.set(access, u.id);
    tokens.set(`r:${refresh}`, u.id);
    return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: refresh, user: userJson(u) };
  }
  const userJson = (u: User) => ({
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email,
    email_confirmed_at: u.created_at,
    user_metadata: { name: u.name },
    app_metadata: { provider: 'email' },
    identities: [],
    created_at: u.created_at,
    updated_at: u.created_at,
  });
  const byId = (id: string) => [...users.values()].find((u) => u.id === id);

  const demo = {} as Record<keyof typeof DEMO_USERS, string>;
  for (const [key, u] of Object.entries(DEMO_USERS)) {
    const id = await pg.signUp(u.email, u.name);
    demo[key as keyof typeof DEMO_USERS] = id;
    users.set(u.email, { id, email: u.email, password: DEMO_PASSWORD, name: u.name, created_at: new Date().toISOString() });
  }
  const gym = await seedDemo(pg, demo);

  const server = http.createServer(async (req, res) => {
    const cors = {
      'Access-Control-Allow-Origin': req.headers.origin ?? '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '*',
      'Access-Control-Expose-Headers': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    };
    const send = (code: number, body?: unknown, type = 'application/json') => {
      res.writeHead(code, { ...cors, ...(body === undefined ? {} : { 'Content-Type': type }) });
      res.end(body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return send(204);

    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks);
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
    const path = url.pathname;
    const bearer = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    const uid = tokens.get(bearer) ?? null;
    const json = () => (raw.length ? JSON.parse(raw.toString('utf8')) : {});

    try {
      // ── Auth ──
      if (path === '/auth/v1/signup' && req.method === 'POST') {
        const { email, password, data } = json();
        const key = String(email).toLowerCase();
        if (users.has(key)) return send(422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' });
        if (String(password).length < 6) return send(422, { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' });
        const id = await pg.signUp(key, data?.name ?? '');
        const u = { id, email: key, password, name: data?.name ?? '', created_at: new Date().toISOString() };
        users.set(key, u);
        return send(200, session(u));
      }
      if (path === '/auth/v1/token' && req.method === 'POST') {
        const grant = url.searchParams.get('grant_type');
        const body = json();
        if (grant === 'password') {
          const u = users.get(String(body.email).toLowerCase());
          if (!u || u.password !== body.password) return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
          return send(200, session(u));
        }
        if (grant === 'refresh_token') {
          const u = byId(tokens.get(`r:${body.refresh_token}`) ?? '');
          if (!u) return send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
          return send(200, session(u));
        }
      }
      // ── "Google" de mentiras: autoriza al instante y vuelve con un código (PKCE) ──
      if (path === '/auth/v1/authorize' && req.method === 'GET') {
        const email = 'laura.google@gmail.com';
        let u = users.get(email);
        if (!u) {
          const id = await pg.signUp(email, 'Laura Gómez');
          u = { id, email, password: randomUUID(), name: 'Laura Gómez', created_at: new Date().toISOString() };
          users.set(email, u);
        }
        const code = randomUUID();
        tokens.set(`c:${code}`, u.id);
        const back = new URL(url.searchParams.get('redirect_to') ?? 'http://127.0.0.1:8765/');
        back.searchParams.set('code', code);
        res.writeHead(302, { ...cors, Location: back.toString() });
        return res.end();
      }
      if (path === '/auth/v1/token' && req.method === 'POST' && url.searchParams.get('grant_type') === 'pkce') {
        const u = byId(tokens.get(`c:${json().auth_code}`) ?? '');
        if (!u) return send(400, { code: 400, error_code: 'flow_state_not_found', msg: 'invalid flow state' });
        const sess = session(u);
        return send(200, { ...sess, user: { ...sess.user, user_metadata: { name: u.name, full_name: u.name } } });
      }
      if (path === '/auth/v1/user' && req.method === 'GET') {
        const u = uid ? byId(uid) : undefined;
        return u ? send(200, userJson(u)) : send(401, { code: 401, msg: 'invalid JWT' });
      }
      if (path === '/auth/v1/logout') {
        tokens.delete(bearer);
        return send(204);
      }

      // ── RPC (PostgREST) ──
      const rpc = path.match(/^\/rest\/v1\/rpc\/(\w+)$/);
      if (rpc && req.method === 'POST') {
        try {
          const out = await pg.rpc(uid, rpc[1], json());
          return send(200, out ?? null);
        } catch (e) {
          const err = e as { message: string; code?: string };
          return send(err.code === '42501' ? 403 : 400, { code: err.code ?? 'P0001', message: err.message, details: null, hint: null });
        }
      }

      // ── Storage: "fotos" (cada uno en su carpeta) y "gimnasio" (por gimnasio, mismas reglas que 0004) ──
      const canRead = async (key: string) => {
        const [bucket, folder] = key.split('/');
        if (!uid) return false;
        if (bucket === 'fotos') return folder === uid;
        if (bucket === 'nutricion') return !!(await pg.rpc(uid, 'storage_see_meals', { p_folder: folder }));
        return !!(await pg.rpc(uid, 'storage_gym_member', { p_gym: folder }));
      };
      const canWrite = async (key: string) => {
        const [bucket, folder] = key.split('/');
        if (!uid) return false;
        if (bucket === 'fotos') return folder === uid;
        if (bucket === 'catalogo') return !!(await pg.rpc(uid, 'is_platform_admin')) && /^[A-Za-z0-9_-]{1,80}\/[0-9]{10,16}-[a-z0-9]{6,12}\.(mp4|mov|jpg)$/.test(key.slice(9));
        const name = key.slice(bucket.length + 1);
        if (bucket === 'nutricion') return !!(await pg.rpc(uid, 'storage_add_meals', { p_folder: folder })) && /^[0-9a-f-]{36}\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/[0-9]{10,16}-[a-z0-9]{6,12}\.jpg$/.test(name);
        return !!(await pg.rpc(uid, 'storage_gym_staff', { p_gym: folder })) && /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,80}\/[0-9]{10,16}-[a-z0-9]{6,12}\.(mp4|mov|jpg)$/.test(name);
      };
      const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', mov: 'video/quicktime' };
      // "catalogo" es de lectura pública (0008).
      const pub = path.match(/^\/storage\/v1\/object\/public\/(catalogo\/.+)$/);
      if (pub && req.method === 'GET') return files.has(pub[1]) ? send(200, files.get(pub[1]), TYPES[pub[1].split('.').pop()!]) : send(404, { message: 'not found' });
      const obj = path.match(/^\/storage\/v1\/object\/((?:fotos|gimnasio|catalogo|nutricion)\/.+)$/);
      if (obj && (req.method === 'POST' || req.method === 'PUT')) {
        if (!(await canWrite(obj[1]))) return send(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
        files.set(obj[1], raw);
        return send(200, { Key: obj[1], Id: randomUUID() });
      }
      const sign = path.match(/^\/storage\/v1\/object\/sign\/((?:fotos|gimnasio|nutricion)\/.+)$/);
      if (sign && req.method === 'POST') {
        if (!(await canRead(sign[1])) || !files.has(sign[1])) return send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
        const t = randomUUID();
        tokens.set(`f:${t}`, sign[1]);
        return send(200, { signedURL: `/object/sign/${sign[1]}?token=${t}` });
      }
      if (sign && req.method === 'GET') {
        const f = tokens.get(`f:${url.searchParams.get('token')}`);
        return f && files.has(f) ? send(200, files.get(f), TYPES[f.split('.').pop()!] ?? 'application/octet-stream') : send(404, { message: 'not found' });
      }
      // Lista de una carpeta (solo la propia): la usa el borrado de la cuenta.
      const ls = path.match(/^\/storage\/v1\/object\/list\/(nutricion|fotos)$/);
      if (ls && req.method === 'POST') {
        const prefix = `${String(json().prefix ?? '').replace(/\/$/, '')}/`;
        if (!uid || prefix.split('/')[0] !== uid) return send(200, []);
        const names = new Set([...files.keys()].filter((k) => k.startsWith(`${ls[1]}/${prefix}`)).map((k) => k.slice(ls[1].length + 1 + prefix.length).split('/')[0]));
        return send(200, [...names].map((name) => ({ name, id: null })));
      }
      const del = path.match(/^\/storage\/v1\/object\/(fotos|gimnasio|catalogo|nutricion)$/);
      if (del && req.method === 'DELETE') {
        for (const p of json().prefixes ?? []) if (del[1] === 'nutricion' ? p.split('/')[0] === uid : await canWrite(`${del[1]}/${p}`)) files.delete(`${del[1]}/${p}`);
        return send(200, []);
      }

      return send(404, { message: `No existe ${req.method} ${path}` });
    } catch (e) {
      return send(500, { message: (e as Error).message });
    }
  });
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Supabase de prueba en http://127.0.0.1:${PORT}`);
    console.log(`Gimnasio de prueba (contraseña de todos: ${DEMO_PASSWORD}):`);
    for (const [role, u] of Object.entries(DEMO_USERS)) console.log(`  ${role.padEnd(11)} ${u.email}`);
    console.log(`  código de miembros ${gym.member_code} · código de entrenadores ${gym.trainer_code}`);
  });
}

main();
