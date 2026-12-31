// Prueba de la base de datos de la nube (el SQL que va a Supabase) con Postgres real:
//   npx tsx scripts/test-server.ts
import assert from 'node:assert/strict';
import { TestServer } from './pg-server';

const iso = (d = new Date()) => d.toISOString();
let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log('✓', name);
}

async function main() {
  const s = await TestServer.start();
  const ana = await s.signUp('ana@x.co', 'Ana');
  const beto = await s.signUp('beto@x.co', 'Beto');
  const coach = await s.signUp('coach@x.co', 'Coach Juan');
  const otroCoach = await s.signUp('otro@x.co', 'Otro Coach');

  type Pull = { rows: { t: string; rev: number; data: Record<string, unknown> }[]; rev: number; more: boolean; profile: { settings: Record<string, string>; display_name: string } | null };

  await test('Sin sesión no se puede sincronizar', async () => {
    await assert.rejects(s.rpc(null, 'sync_pull', { p_since: 0 }), /Inicia sesión/);
  });

  const t0 = iso(new Date(Date.now() - 60000));
  const w1 = { id: 'w1', routine_id: null, name: 'Torso', started_at: t0, finished_at: t0, notes: null, created_at: t0, updated_at: t0, deleted_at: null };
  const we1 = { id: 'we1', workout_id: 'w1', exercise_id: '0025', position: 0, rep_min: 6, rep_max: 10, rest_seconds: null, superset_group: null, increment_kg: null, progression: 'double', created_at: t0, updated_at: t0, deleted_at: null };
  const set1 = { id: 's1', workout_exercise_id: 'we1', position: 0, type: 'normal', weight_kg: 80, reps: 8, rir: null, duration_s: null, done: 1, done_at: t0, created_at: t0, updated_at: t0, deleted_at: null };

  await test('Subir y bajar: lo de Ana vuelve igual', async () => {
    await s.rpc(ana, 'sync_push', {
      p_changes: {
        tables: { workouts: [w1], workout_exercises: [we1], sets: [set1], achievements: [{ key: 'entrenos-1', unlocked_at: t0, updated_at: t0 }], exercise_notes: [{ exercise_id: '0025', note: 'Banco 3', updated_at: t0 }] },
        settings: { unit: 'kg', weekly_goal: '3', experience: 'intermedio' },
        settings_updated_at: t0,
      },
    });
    const p = await s.rpc<Pull>(ana, 'sync_pull', { p_since: 0 });
    assert.equal(p.rows.length, 5);
    assert.deepEqual(p.rows.find((r) => r.t === 'sets')!.data, set1);
    assert.equal(p.profile?.settings.weekly_goal, '3');
    assert.equal(p.more, false);
    const again = await s.rpc<Pull>(ana, 'sync_pull', { p_since: p.rev });
    assert.equal(again.rows.length, 0, 'nada nuevo desde el cursor');
    assert.equal(again.profile, null);
  });

  await test('Beto no ve nada de Ana, y no puede pisar sus filas', async () => {
    const p = await s.rpc<Pull>(beto, 'sync_pull', { p_since: 0 });
    assert.equal(p.rows.length, 0);
    await s.rpc(beto, 'sync_push', { p_changes: { tables: { sets: [{ ...set1, weight_kg: 1, updated_at: iso() }] } } });
    const a = await s.rpc<Pull>(ana, 'sync_pull', { p_since: 0 });
    assert.equal(a.rows.find((r) => r.t === 'sets')!.data.weight_kg, 80, 'la fila de Ana sigue igual');
  });

  await test('Gana el cambio más reciente (updated_at)', async () => {
    const newer = iso();
    await s.rpc(ana, 'sync_push', { p_changes: { tables: { sets: [{ ...set1, reps: 9, updated_at: newer }] } } });
    await s.rpc(ana, 'sync_push', { p_changes: { tables: { sets: [{ ...set1, reps: 7, updated_at: t0 }] } } });
    const a = await s.rpc<Pull>(ana, 'sync_pull', { p_since: 0 });
    assert.equal(a.rows.find((r) => r.t === 'sets')!.data.reps, 9);
  });

  await test('Paginación: baja de a pedazos sin perder filas', async () => {
    const many = Array.from({ length: 23 }, (_, i) => ({ ...set1, id: `p${i}`, updated_at: iso() }));
    await s.rpc(ana, 'sync_push', { p_changes: { tables: { sets: many } } });
    let since = 0;
    const seen = new Set<string>();
    for (let k = 0; k < 20; k++) {
      const p = await s.rpc<Pull>(ana, 'sync_pull', { p_since: since, p_limit: 5 });
      p.rows.forEach((r) => seen.add(`${r.t}:${r.data.id ?? r.data.key ?? r.data.exercise_id}`));
      since = p.rev;
      if (!p.more) break;
    }
    assert.ok([...Array(23).keys()].every((i) => seen.has(`sets:p${i}`)));
  });

  let codes: { member_code: string; trainer_code: string; gym_id: string } = { member_code: '', trainer_code: '', gym_id: '' };
  await test('Gimnasio: el dueño crea, entrenador y miembros se unen con su código', async () => {
    const g = await s.rpc<{ member_code: string; trainer_code: string; gym_id: string; role: string }>(coach, 'create_gym', { p_name: 'Gym La Estrella' });
    assert.equal(g.role, 'owner');
    assert.match(g.member_code, /^[A-Z2-9]{6}$/);
    assert.match(g.trainer_code, /^[A-Z2-9]{10}$/, 'el código de entrenadores es más largo');
    codes = g;
    const m = await s.rpc<{ role: string; member_code: string | null; trainer_code: string | null }>(ana, 'join_gym', { p_code: g.member_code.toLowerCase() });
    assert.equal(m.role, 'member');
    assert.equal(m.member_code, null, 'el miembro no ve códigos');
    await s.rpc(beto, 'join_gym', { p_code: g.member_code });
    assert.match((await s.rpc<{ error: string }>(ana, 'join_gym', { p_code: 'XXXXXX' })).error, /no existe/);
    await assert.rejects(s.rpc(coach, 'create_gym', { p_name: 'Otro' }), /Ya perteneces/);
    await s.rpc(otroCoach, 'create_gym', { p_name: 'Otro gym' });
    await assert.rejects(s.rpc(coach, 'leave_gym'), /dueño no puede salir/);
  });

  await test('Panel: el entrenador ve a sus miembros; un miembro no', async () => {
    const o = await s.rpc<{ name: string; this_week: number; last_workout_at: string | null; weekly_goal: number }[]>(coach, 'gym_overview');
    assert.deepEqual(o.map((x) => x.name).sort(), ['Ana', 'Beto']);
    const a = o.find((x) => x.name === 'Ana')!;
    assert.equal(a.weekly_goal, 3);
    assert.ok(a.last_workout_at);
    await assert.rejects(s.rpc(ana, 'gym_overview'), /Solo para entrenadores/);
    await assert.rejects(s.rpc(otroCoach, 'member_detail', { p_member: ana }), /Solo para entrenadores/);
  });

  await test('Récords y estancamiento calculados en el servidor', async () => {
    // Beto: 6 sesiones de sentadilla; récord en la 2.ª, después se estanca 4 sesiones.
    const kgs = [100, 110, 105, 105, 108, 106];
    const tables: Record<string, unknown[]> = { workouts: [], workout_exercises: [], sets: [] };
    kgs.forEach((kg, i) => {
      const d = iso(new Date(Date.now() - (kgs.length - i) * 2 * 86400000));
      (tables.workouts as unknown[]).push({ ...w1, id: `bw${i}`, name: 'Pierna', started_at: d, finished_at: d, created_at: d, updated_at: d });
      (tables.workout_exercises as unknown[]).push({ ...we1, id: `bwe${i}`, workout_id: `bw${i}`, exercise_id: '0043', created_at: d, updated_at: d });
      (tables.sets as unknown[]).push({ ...set1, id: `bs${i}`, workout_exercise_id: `bwe${i}`, weight_kg: kg, reps: 5, created_at: d, updated_at: d });
    });
    await s.rpc(beto, 'sync_push', { p_changes: { tables } });
    const o = await s.rpc<{ name: string; stalled: string[]; records_14d: number }[]>(coach, 'gym_overview');
    const b = o.find((x) => x.name === 'Beto')!;
    assert.deepEqual(b.stalled, ['0043']);
    assert.equal(b.records_14d, 1);
    const d = await s.rpc<{ exercises: { exercise_id: string; stalled: boolean; sessions: number; trend: number[] }[]; workouts: unknown[] }>(coach, 'member_detail', { p_member: beto });
    const sq = d.exercises.find((e) => e.exercise_id === '0043')!;
    assert.equal(sq.stalled, true);
    assert.equal(sq.sessions, 6);
    assert.equal(sq.trend.length, 6);
    assert.ok(Math.abs(sq.trend[0] - 100 * (1 + 5 / 30)) < 0.01, 'la tendencia va de la más vieja a la más nueva');
    assert.equal(d.workouts.length, 6);
  });

  await test('El entrenador asigna una rutina y le llega a Ana al sincronizar', async () => {
    const before = await s.rpc<Pull>(ana, 'sync_pull', { p_since: 0 });
    const id = await s.rpc<string>(coach, 'trainer_save_routine', {
      p_member: ana,
      p_routine: {
        name: 'Fuerza A',
        note: 'Controla la bajada',
        exercises: [
          { exercise_id: '0025', sets: 4, rep_min: 5, rep_max: 8, increment_kg: 2.5 },
          { exercise_id: '0334', sets: 3, rep_min: 12, rep_max: 15, increment_kg: 1, progression: 'none' },
        ],
      },
    });
    const p = await s.rpc<Pull>(ana, 'sync_pull', { p_since: before.rev });
    const r = p.rows.find((x) => x.t === 'routines')!.data;
    assert.equal(r.id, id);
    assert.equal(r.assigned_by, coach);
    assert.equal(r.assigned_by_name, 'Coach Juan');
    assert.equal(r.note, 'Controla la bajada');
    const ex = p.rows.filter((x) => x.t === 'routine_exercises').map((x) => x.data);
    assert.equal(ex.length, 2);
    assert.equal(ex.find((e) => e.exercise_id === '0334')!.progression, 'none');

    // Edición: quita un ejercicio → en el celular queda borrado
    const r2 = await s.rpc<{ routines: { id: string; exercises: { id: string; exercise_id: string }[] }[] }>(coach, 'member_detail', { p_member: ana });
    const keep = r2.routines.find((x) => x.id === id)!.exercises.find((e) => e.exercise_id === '0025')!;
    await s.rpc(coach, 'trainer_save_routine', { p_member: ana, p_routine: { id, name: 'Fuerza A', exercises: [{ id: keep.id, exercise_id: '0025', sets: 5, rep_min: 5, rep_max: 8 }] } });
    const p2 = await s.rpc<Pull>(ana, 'sync_pull', { p_since: p.rev });
    const gone = p2.rows.find((x) => x.t === 'routine_exercises' && x.data.exercise_id === '0334')!.data;
    assert.ok(gone.deleted_at, 'el ejercicio quitado llega borrado');
    assert.equal(p2.rows.find((x) => x.t === 'routine_exercises' && x.data.exercise_id === '0025')!.data.sets, 5);

    await assert.rejects(s.rpc(otroCoach, 'trainer_save_routine', { p_member: ana, p_routine: { name: 'x', exercises: [] } }), /Solo para entrenadores/);
    await assert.rejects(s.rpc(beto, 'trainer_save_routine', { p_member: ana, p_routine: { name: 'x', exercises: [] } }), /Solo para entrenadores/);
    await s.rpc(coach, 'trainer_delete_routine', { p_member: ana, p_routine_id: id });
    const p3 = await s.rpc<Pull>(ana, 'sync_pull', { p_since: p2.rev });
    assert.ok(p3.rows.find((x) => x.t === 'routines')!.data.deleted_at);
  });


  // ─────────── Seguridad: los 15 ataques del video, aplicados a Fierro ───────────
  const gymId = codes.gym_id;

  await test('Ataque 1 (ID ajeno): nadie lee ni toca lo de otro, ni con el id exacto', async () => {
    await assert.rejects(s.rpc(beto, 'member_detail', { p_member: ana }), /Solo para entrenadores/);
    await assert.rejects(s.rpc(otroCoach, 'trainer_delete_routine', { p_member: ana, p_routine_id: 'x' }), /Solo para entrenadores/);
    // Beto intenta sobrescribir el entreno de Ana con su id: no pasa nada.
    await s.rpc(beto, 'sync_push', { p_changes: { tables: { workouts: [{ ...w1, name: 'HACKEADO', updated_at: iso() }] } } });
    const r = await s.db.query<{ name: string; user_id: string }>(`select name, user_id from workouts where id = 'w1'`);
    assert.equal(r.rows[0].name, 'Torso');
    assert.equal(r.rows[0].user_id, ana);
  });

  await test('Ataque 2 (registrarse como admin): el rol nunca sale del registro', async () => {
    const id = await s.signUp('pillo@x.co', 'Pillo');
    await s.db.query(`update auth.users set raw_user_meta_data = '{"name":"Pillo","role":"owner","gym_id":"${gymId}"}' where id = $1`, [id]);
    assert.equal(await s.rpc(id, 'my_gym'), null);
    await assert.rejects(s.rpc(id, 'gym_overview'), /Solo para entrenadores/);
    const largo = await s.signUp('largo@x.co', 'x'.repeat(5000));
    const p = await s.db.query<{ n: number }>(`select char_length(display_name) as n from profiles where id = $1`, [largo]);
    assert.equal(p.rows[0].n, 60, 'el nombre se recorta');
  });

  await test('Ataque 6 (confiar en el cliente): un miembro no puede falsificar una rutina "del entrenador" ni editar la suya', async () => {
    const t = iso();
    await s.rpc(beto, 'sync_push', {
      p_changes: { tables: { routines: [{ id: 'falsa', name: 'Del profe', position: 0, assigned_by: coach, assigned_by_name: 'Coach Juan', note: 'confía', created_at: t, updated_at: t }] } },
    });
    const f = await s.db.query<{ assigned_by: string | null; note: string | null }>(`select assigned_by, note from routines where id = 'falsa'`);
    assert.equal(f.rows[0].assigned_by, null);
    assert.equal(f.rows[0].note, null);
    const rid = await s.rpc<string>(coach, 'trainer_save_routine', { p_member: ana, p_routine: { name: 'Fuerza', exercises: [{ exercise_id: '0043', sets: 3, rep_min: 5, rep_max: 8 }] } });
    const later = new Date(Date.now() + 60000).toISOString();
    await s.rpc(ana, 'sync_push', {
      p_changes: { tables: {
        routines: [{ id: rid, name: 'Me la cambié', position: 0, created_at: later, updated_at: later }],
        routine_exercises: [{ id: 'intrusa', routine_id: rid, exercise_id: '0001', position: 9, sets: 9, rep_min: 1, rep_max: 2, progression: 'double', created_at: later, updated_at: later }],
      } },
    });
    const r = await s.db.query<{ name: string }>(`select name from routines where id = $1`, [rid]);
    assert.equal(r.rows[0].name, 'Fuerza');
    const n = await s.db.query<{ n: number }>(`select count(*)::int as n from routine_exercises where routine_id = $1`, [rid]);
    assert.equal(n.rows[0].n, 1);
  });

  await test('Ataque 6 (valores imposibles): pesos, textos y ajustes se limpian; el panel no se cae', async () => {
    const t = iso();
    await s.rpc(beto, 'sync_push', {
      p_changes: {
        tables: { sets: [{ id: 'loco', workout_exercise_id: 'nada', position: 0, type: 'normal', weight_kg: 1e9, reps: -5, done: 1, created_at: t, updated_at: t }],
                  exercise_notes: [{ exercise_id: '0025', note: 'z'.repeat(50000), updated_at: t }] },
        settings: { weekly_goal: 'abc', unit: 'toneladas', experience: 'dios', onboarded: '1', inventado: 'x' },
        settings_updated_at: t,
      },
    });
    const st = await s.db.query<{ weight_kg: number; reps: number }>(`select weight_kg, reps from sets where id = 'loco'`);
    assert.equal(st.rows[0].weight_kg, 1000);
    assert.equal(st.rows[0].reps, 0);
    const nt = await s.db.query<{ n: number }>(`select char_length(note) as n from exercise_notes where user_id = $1`, [beto]);
    assert.equal(nt.rows[0].n, 1000);
    const pr = await s.db.query<{ settings: Record<string, string> }>(`select settings from profiles where id = $1`, [beto]);
    assert.deepEqual(pr.rows[0].settings, { onboarded: '1' });
    await s.rpc(coach, 'gym_overview'); // no revienta
    await assert.rejects(
      s.rpc(beto, 'sync_push', { p_changes: { tables: { sets: Array.from({ length: 2001 }, (_, i) => ({ ...set1, id: `x${i}` })) } } }),
      /Demasiadas filas/,
    );
  });

  await test('Aproximación: el entrenador fija el modo por ejercicio; nadie más puede y lo inválido se limpia', async () => {
    type Ex = { id: string; exercise_id: string; warmup: string | null };
    const ejercicios = async (rid: string) =>
      (await s.rpc<{ routines: { id: string; exercises: Ex[] }[] }>(coach, 'member_detail', { p_member: ana })).routines.find((r) => r.id === rid)!.exercises;
    const base = { sets: 3, rep_min: 5, rep_max: 8 };
    const rutina = (exercises: unknown[], id: string | null = null) => ({ p_member: ana, p_routine: { id, name: 'Aprox', exercises } });
    const rid = await s.rpc<string>(coach, 'trainer_save_routine', rutina([
      { ...base, exercise_id: '0043', warmup: 'auto' },
      { ...base, exercise_id: '0025', warmup: 'off' },
      { ...base, exercise_id: '0027', warmup: 'lo que sea' },
      { ...base, exercise_id: '0085' },
    ]));
    let ex = await ejercicios(rid);
    assert.deepEqual(ex.map((e) => e.warmup), ['auto', 'off', null, null]);

    // Una app sin actualizar no manda el modo: se conserva. Mandar null sí lo quita.
    await s.rpc(coach, 'trainer_save_routine', rutina([{ ...base, id: ex[0].id, exercise_id: '0043' }, { ...base, id: ex[1].id, exercise_id: '0025', warmup: null }], rid));
    ex = await ejercicios(rid);
    assert.deepEqual(ex.map((e) => e.warmup), ['auto', null]);

    // El miembro no lo cambia ni por sync_push ni por la función del entrenador; otro gimnasio y sin sesión, tampoco.
    const later = iso(new Date(Date.now() + 60000));
    await s.rpc(ana, 'sync_push', { p_changes: { tables: { routine_exercises: [{ ...base, id: ex[0].id, routine_id: rid, exercise_id: '0043', position: 0, progression: 'double', warmup: 'off', created_at: later, updated_at: later }] } } });
    assert.equal((await ejercicios(rid))[0].warmup, 'auto');
    const cambio = rutina([{ ...base, exercise_id: '0043', warmup: 'off' }], rid);
    await assert.rejects(s.rpc(ana, 'trainer_save_routine', cambio), /Solo para entrenadores/);
    await assert.rejects(s.rpc(otroCoach, 'trainer_save_routine', cambio), /Solo para entrenadores/);
    await assert.rejects(s.rpc(null, 'trainer_save_routine', cambio), /Inicia sesión/);

    // Lo propio sí se guarda, pero solo con valores que existen. El ajuste, igual.
    const t = iso();
    const we = (id: string, warmup: string) => ({ ...we1, id, workout_id: 'wb', warmup, created_at: t, updated_at: t });
    await s.rpc(beto, 'sync_push', { p_changes: { tables: { workout_exercises: [we('wb1', 'manual'), we('wb2', 'x'.repeat(5000))] }, settings: { onboarded: '1', warmup_mode: 'off' }, settings_updated_at: later } });
    const saved = await s.db.query<{ warmup: string | null }>(`select warmup from workout_exercises where id in ('wb1', 'wb2') order by id`);
    assert.deepEqual(saved.rows.map((r) => r.warmup), ['manual', null]);
    const ajustes = async () => (await s.db.query<{ settings: Record<string, string> }>(`select settings from profiles where id = $1`, [beto])).rows[0].settings;
    assert.equal((await ajustes()).warmup_mode, 'off');
    await s.rpc(beto, 'sync_push', { p_changes: { tables: {}, settings: { onboarded: '1', warmup_mode: 'siempre' }, settings_updated_at: later } });
    assert.deepEqual(await ajustes(), { onboarded: '1' });
    await s.rpc(coach, 'trainer_delete_routine', { p_member: ana, p_routine_id: rid });
  });

  await test('Cardio: el entrenador pone solo los minutos; los límites los pone el servidor; la ficha suma por semana', async () => {
    type D = {
      routines: { id: string; exercises: { id: string; cardio_min: number | null }[] }[];
      workouts: { id: string; sets: number; volume_kg: number; cardio_s: number }[];
      exercises: { exercise_id: string }[];
      cardio: { week: string; minutes: number }[];
    };
    const ficha = (m: string) => s.rpc<D>(coach, 'member_detail', { p_member: m });
    const base = { sets: 1, rep_min: 8, rep_max: 12 };
    const rutina = (exercises: unknown[], id: string | null = null) => ({ p_member: ana, p_routine: { id, name: 'Cardio', exercises } });
    const minutos = async (rid: string) => (await ficha(ana)).routines.find((r) => r.id === rid)!.exercises;
    const rid = await s.rpc<string>(coach, 'trainer_save_routine', rutina([
      { ...base, exercise_id: '3666', cardio_min: 20 },
      { ...base, exercise_id: '2138', cardio_min: 9999 },
      { ...base, exercise_id: '2141', cardio_min: 0 },
      { ...base, exercise_id: '2612' },
    ]));
    let ex = await minutos(rid);
    assert.deepEqual(ex.map((e) => e.cardio_min), [20, 240, 1, null]);
    // Una app sin actualizar no manda los minutos: se conservan. Mandar null los quita.
    await s.rpc(coach, 'trainer_save_routine', rutina([{ ...base, id: ex[0].id, exercise_id: '3666' }, { ...base, id: ex[1].id, exercise_id: '2138', cardio_min: null }], rid));
    ex = await minutos(rid);
    assert.deepEqual(ex.map((e) => e.cardio_min), [20, null]);
    // Ana no cambia lo que puso el entrenador; tampoco otro gimnasio ni alguien sin sesión.
    const later = iso(new Date(Date.now() + 60000));
    await s.rpc(ana, 'sync_push', { p_changes: { tables: { routine_exercises: [{ ...base, id: ex[0].id, routine_id: rid, exercise_id: '3666', position: 0, progression: 'double', cardio_min: 5, created_at: later, updated_at: later }] } } });
    assert.equal((await minutos(rid))[0].cardio_min, 20);
    const cambio = rutina([{ ...base, exercise_id: '3666', cardio_min: 5 }], rid);
    await assert.rejects(s.rpc(ana, 'trainer_save_routine', cambio), /Solo para entrenadores/);
    await assert.rejects(s.rpc(otroCoach, 'trainer_save_routine', cambio), /Solo para entrenadores/);
    await assert.rejects(s.rpc(null, 'trainer_save_routine', cambio), /Inicia sesión/);
    await s.rpc(coach, 'trainer_delete_routine', { p_member: ana, p_routine_id: rid });

    // Beto hace 20 min hoy y 15 min hace una semana; sube tiempos imposibles y se recortan.
    const antes = await ficha(beto);
    const hoy = iso();
    const hace7 = iso(new Date(Date.now() - 7 * 86400000));
    const w = (id: string, d: string) => ({ ...w1, id, name: 'Cardio', started_at: d, finished_at: d, created_at: d, updated_at: d });
    const we = (id: string, workout_id: string, cardio_min: number) => ({ ...we1, id, workout_id, exercise_id: '3666', cardio_min, created_at: hoy, updated_at: hoy });
    const st = (id: string, workout_exercise_id: string, duration_s: number, done = 1) => ({ ...set1, id, workout_exercise_id, weight_kg: null, reps: null, duration_s, done, created_at: hoy, updated_at: hoy });
    await s.rpc(beto, 'sync_push', { p_changes: { tables: {
      workouts: [w('cw1', hoy), w('cw2', hace7)],
      workout_exercises: [we('cwe1', 'cw1', 20), we('cwe2', 'cw2', 99999)],
      sets: [st('cs1', 'cwe1', 1200), st('cs2', 'cwe2', 900), st('cs3', 'cwe2', 600, 0)],
    } } });
    const d = await ficha(beto);
    assert.equal(d.cardio.length, 4);
    assert.deepEqual(d.cardio.map((c) => c.minutes), [0, 0, 15, 20], 'de la semana más vieja a la actual; lo no hecho no cuenta');
    const mio = d.workouts.find((x) => x.id === 'cw1')!;
    assert.deepEqual([mio.sets, mio.volume_kg, mio.cardio_s], [0, 0, 1200]);
    assert.deepEqual(d.exercises.map((e) => e.exercise_id), antes.exercises.map((e) => e.exercise_id), 'el cardio no entra en la fuerza');
    assert.equal((await s.db.query<{ cardio_min: number }>(`select cardio_min from workout_exercises where id = 'cwe2'`)).rows[0].cardio_min, 240);
    await s.rpc(beto, 'sync_push', { p_changes: { tables: { sets: [{ ...st('cs3', 'cwe2', 999999), updated_at: later }] } } });
    assert.equal((await s.db.query<{ duration_s: number }>(`select duration_s from sets where id = 'cs3'`)).rows[0].duration_s, 21600);
    await assert.rejects(s.rpc(ana, 'member_detail', { p_member: beto }), /Solo para entrenadores/);
  });

  await test('Ataque 9 (fuerza bruta): 5 códigos malos y espera 15 minutos; queda registrado', async () => {
    const intruso = await s.signUp('intruso@x.co', 'Intruso');
    for (let i = 0; i < 5; i++) assert.match((await s.rpc<{ error: string }>(intruso, 'join_gym', { p_code: `MAL${i}AA` })).error, /no existe/);
    const bloqueado = await s.rpc<{ error: string }>(intruso, 'join_gym', { p_code: codes.member_code });
    assert.match(bloqueado.error, /Espera 15 minutos/, 'ni con el código bueno mientras está bloqueado');
    const log = await s.db.query<{ n: number }>(`select count(*)::int as n from audit_log where user_id = $1 and action = 'join_failed'`, [intruso]);
    assert.equal(log.rows[0].n, 5);
    const c = await s.db.query<{ code: string }>(`select random_code(10) as code from generate_series(1, 200)`);
    assert.equal(new Set(c.rows.map((x) => x.code)).size, 200, 'códigos distintos');
    assert.ok(c.rows.every((x) => /^[A-HJ-NP-Z2-9]{10}$/.test(x.code)));
  });

  await test('Dueño: cambia códigos, asciende, saca gente y ve la actividad; nadie más puede', async () => {
    const antes = codes.member_code;
    const g = await s.rpc<{ member_code: string }>(coach, 'regenerate_code', { p_which: 'member' });
    assert.notEqual(g.member_code, antes);
    assert.match((await s.rpc<{ error: string }>(await s.signUp('tarde@x.co', 'Tarde'), 'join_gym', { p_code: antes })).error, /no existe/, 'el código viejo ya no sirve');
    await assert.rejects(s.rpc(ana, 'regenerate_code', { p_which: 'member' }), /Solo para entrenadores/);
    await s.rpc(coach, 'set_member_role', { p_user: beto, p_role: 'trainer' });
    await assert.rejects(s.rpc(beto, 'remove_member', { p_user: coach }), /dueño/);
    await assert.rejects(s.rpc(beto, 'set_member_role', { p_user: ana, p_role: 'trainer' }), /Solo el dueño/);
    await assert.rejects(s.rpc(beto, 'gym_activity'), /Solo el dueño/);
    await assert.rejects(s.rpc(otroCoach, 'remove_member', { p_user: ana }), /no está en tu gimnasio/);
    await s.rpc(coach, 'member_detail', { p_member: ana });
    const act = await s.rpc<{ action: string; actor: string; target: string | null }[]>(coach, 'gym_activity');
    const acciones = act.map((a) => a.action);
    for (const a of ['gym_created', 'joined', 'routine_assigned', 'code_changed', 'role_changed', 'member_viewed']) assert.ok(acciones.includes(a), a);
    assert.ok(act.some((a) => a.action === 'member_viewed' && a.actor === 'Coach Juan' && a.target === 'Ana'));
    await s.rpc(coach, 'set_member_role', { p_user: beto, p_role: 'member' });
  });

  await test('Biblioteca: el gimnasio cambia solo los ejercicios que quiere; los miembros lo ven', async () => {
    const vacio = await s.rpc<{ rows: unknown[]; rev: number; demo_media: boolean }>(ana, 'gym_catalog', { p_since: 0 });
    assert.deepEqual(vacio.rows, []);
    assert.equal(vacio.demo_media, true);
    const vid = `${gymId}/0043/1733500000000-abc123.mp4`;
    const r = await s.rpc<{ name: string; video_version: number; replaced: string[] }>(coach, 'gym_save_exercise', {
      p_exercise_id: '0043', p_patch: { name: 'Sentadilla en Smith', notes: 'Máquina 2, al fondo', video_path: vid, poster_path: vid.replace('.mp4', '.jpg') },
    });
    assert.equal(r.name, 'Sentadilla en Smith');
    assert.equal(r.video_version, 1);
    const nuevo = await s.rpc<{ exercise_id: string; custom: boolean }>(coach, 'gym_save_exercise', {
      p_exercise_id: null, p_patch: { name: 'Prensa Titán 45°', body_part: 'Piernas', kind: 'comp', equipment: 'Máquina' },
    });
    assert.match(nuevo.exercise_id, /^g-/);
    await s.rpc(coach, 'gym_save_exercise', { p_exercise_id: '0001', p_patch: { hidden: true } });
    const cat = await s.rpc<{ rows: { exercise_id: string; hidden: boolean; notes: string | null }[]; rev: number }>(ana, 'gym_catalog', { p_since: 0 });
    assert.equal(cat.rows.length, 3);
    assert.equal(cat.rows.find((x) => x.exercise_id === '0001')!.hidden, true);
    const igual = await s.rpc<{ rows: unknown }>(ana, 'gym_catalog', { p_since: cat.rev });
    assert.equal(igual.rows, null, 'si no cambió nada, no manda la lista');
    // Cambiar el video devuelve los archivos viejos para borrarlos
    const vid2 = `${gymId}/0043/1733600000000-def456.mov`;
    const r2 = await s.rpc<{ video_version: number; replaced: string[] }>(coach, 'gym_save_exercise', { p_exercise_id: '0043', p_patch: { video_path: vid2, poster_path: null } });
    assert.equal(r2.video_version, 2);
    assert.deepEqual(r2.replaced, [vid, vid.replace('.mp4', '.jpg')]);
    // Restablecer deja el original
    const reset = await s.rpc<{ replaced: string[] }>(coach, 'gym_reset_exercise', { p_exercise_id: '0043' });
    assert.deepEqual(reset.replaced, [vid2, null]);
    await s.rpc(coach, 'gym_set_demo_media', { p_on: false });
    const fin = await s.rpc<{ rows: { exercise_id: string }[]; demo_media: boolean }>(ana, 'gym_catalog', { p_since: cat.rev });
    assert.equal(fin.demo_media, false);
    assert.deepEqual(fin.rows.map((x) => x.exercise_id).sort(), ['0001', nuevo.exercise_id].sort());
    assert.equal(await s.rpc(await s.signUp('solo@x.co', 'Solo'), 'gym_catalog', { p_since: 0 }), null);
  });

  await test('Biblioteca: miembros y otros gimnasios no pueden tocarla; rutas de video amarradas', async () => {
    await assert.rejects(s.rpc(ana, 'gym_save_exercise', { p_exercise_id: '0043', p_patch: { hidden: true } }), /Solo para entrenadores/);
    await assert.rejects(s.rpc(ana, 'gym_set_demo_media', { p_on: true }), /Solo para entrenadores/);
    const otro = await s.rpc<{ gym_id: string }>(otroCoach, 'my_gym');
    await assert.rejects(
      s.rpc(coach, 'gym_save_exercise', { p_exercise_id: '0043', p_patch: { video_path: `${otro.gym_id}/0043/1733500000000-abc123.mp4` } }),
      /Ruta de video inválida/, 'no puede apuntar a videos de otro gimnasio',
    );
    await assert.rejects(s.rpc(coach, 'gym_save_exercise', { p_exercise_id: '0043', p_patch: { video_path: `${gymId}/0043/../../x.mp4` } }), /Ruta de video inválida/);
    await assert.rejects(s.rpc(coach, 'gym_save_exercise', { p_exercise_id: "0043'; drop table sets; --", p_patch: {} }), /Ejercicio inválido/);
    const custom = (await s.rpc<{ rows: { exercise_id: string; custom: boolean }[] }>(otroCoach, 'gym_catalog', { p_since: 0 })).rows;
    assert.equal(custom.length, 0, 'cada gimnasio ve solo lo suyo');
    const mio = (await s.rpc<{ rows: { exercise_id: string; custom: boolean }[] }>(ana, 'gym_catalog', { p_since: 0 })).rows.find((x) => x.custom)!;
    await assert.rejects(s.rpc(otroCoach, 'gym_save_exercise', { p_exercise_id: mio.exercise_id, p_patch: { name: 'mío' } }), /Ejercicio inválido/);
    const st = await s.db.query<{ m: boolean; st: boolean; x: boolean }>(
      `select storage_gym_member($1) as m, storage_gym_staff($1) as st, storage_gym_staff($2) as x`, [gymId, otro.gym_id]);
    assert.deepEqual(st.rows[0], { m: false, st: false, x: false }, 'sin sesión, nada');
  });

  await test('Videos: el entrenador pone uno solo para quien elija; cada persona recibe solo lo suyo', async () => {
    type Mine = { exercise_id: string; video_path: string | null; poster_path: string | null; media_off: boolean };
    const mine = async (u: string) => (await s.rpc<{ mine: Mine[] }>(u, 'gym_catalog', { p_since: 0 })).mine;
    const v = (n: number, ext = 'mp4', ex = '0025') => `${gymId}/${ex}/17335000000${String(n).padStart(2, '0')}-abc123.${ext}`;
    const set = (who: string | null, p_members: unknown[], p_patch: unknown, p_exercise_id = '0025') => s.rpc<{ replaced: string[] }>(who, 'trainer_set_member_media', { p_members: `{${p_members.join(',')}}`, p_exercise_id, p_patch });
    const clear = (who: string | null, p_members: unknown[]) => s.rpc<{ replaced: string[] }>(who, 'trainer_clear_member_media', { p_members: `{${p_members.join(',')}}`, p_exercise_id: '0025' });

    assert.deepEqual((await set(coach, [ana, beto], { video_path: v(1), poster_path: v(1, 'jpg') })).replaced, []);
    assert.deepEqual(await mine(ana), [{ exercise_id: '0025', video_path: v(1), poster_path: v(1, 'jpg'), media_off: false }]);
    assert.equal((await mine(beto)).length, 1);
    assert.deepEqual(await mine(coach), [], 'quien no fue elegido no recibe nada');

    // Cambiar solo a Ana: Beto todavía usa el archivo viejo, así que no se borra. Al quitarlo a Beto, sí.
    assert.deepEqual((await set(coach, [ana], { video_path: v(2, 'mov') })).replaced, []);
    assert.deepEqual((await clear(coach, [beto])).replaced.sort(), [v(1), v(1, 'jpg')].sort());
    assert.deepEqual(await mine(beto), []);
    // "Sin video" para Ana: borra el suyo y queda apagado.
    assert.deepEqual((await set(coach, [ana], { media_off: true })).replaced, [v(2, 'mov')]);
    assert.deepEqual(await mine(ana), [{ exercise_id: '0025', video_path: null, poster_path: null, media_off: true }]);
    const ficha = await s.rpc<{ media: Mine[]; role: string }>(coach, 'member_detail', { p_member: ana });
    assert.deepEqual([ficha.media.length, ficha.media[0].media_off, ficha.role], [1, true, 'member']);

    // Quién no puede: un miembro, otro gimnasio, sin sesión. Y nada de rutas ajenas ni gente de otro gimnasio.
    await assert.rejects(set(ana, [ana], { media_off: true }), /Solo para entrenadores/);
    await assert.rejects(clear(ana, [ana]), /Solo para entrenadores/);
    await assert.rejects(set(otroCoach, [ana], { media_off: true }), /no está en tu gimnasio/);
    await assert.rejects(clear(otroCoach, [ana]), /no está en tu gimnasio/);
    await assert.rejects(set(null, [ana], { media_off: true }), /Inicia sesión/);
    await assert.rejects(clear(null, [ana]), /Inicia sesión/);
    await assert.rejects(set(coach, [ana, otroCoach], { media_off: true }), /no está en tu gimnasio/);
    await assert.rejects(set(coach, [], { media_off: true }), /Escoge entre 1 y 200/);
    await assert.rejects(set(coach, [ana], { video_path: v(1, 'mp4', '0043') }), /Ruta de video inválida/, 'video de otro ejercicio');
    await assert.rejects(set(coach, [ana], { video_path: v(1).replace(gymId, '00000000-0000-0000-0000-000000000000') }), /Ruta de video inválida/);
    await assert.rejects(set(coach, [ana], {}), /Ruta de video inválida/);
    await assert.rejects(set(coach, [ana], { video_path: v(1), poster_path: 'x.jpg' }), /Ruta de imagen inválida/);
    await assert.rejects(set(coach, [ana], { media_off: true }, 'g-no-existe'), /Ejercicio inválido/);
    const act = await s.rpc<{ action: string; target: string | null; detail: { count: number } }[]>(coach, 'gym_activity');
    assert.ok(act.some((a) => a.action === 'member_video' && a.detail.count === 2));
    assert.ok(act.some((a) => a.action === 'member_video_removed'));

    // Si sale del gimnasio, sus videos se van con él.
    await set(coach, [beto], { media_off: true });
    await s.rpc(coach, 'remove_member', { p_user: beto });
    assert.equal((await s.db.query(`select 1 from member_media where member_id = $1`, [beto])).rows.length, 0);
    await s.rpc(beto, 'join_gym', { p_code: (await s.rpc<{ member_code: string }>(coach, 'my_gym')).member_code });
    assert.deepEqual(await mine(beto), []);
  });

  await test('Videos: sin video para todo el gimnasio, y cada quien oculta los suyos', async () => {
    type Row = { exercise_id: string; media_off: boolean; video_path: string | null };
    const fila = async () => (await s.rpc<{ rows: Row[] }>(ana, 'gym_catalog', { p_since: 0 })).rows.find((r) => r.exercise_id === '0032');
    await s.rpc(coach, 'gym_save_exercise', { p_exercise_id: '0032', p_patch: { media_off: true } });
    assert.equal((await fila())!.media_off, true);
    await s.rpc(coach, 'gym_save_exercise', { p_exercise_id: '0032', p_patch: { notes: 'Otra cosa' } });
    assert.equal((await fila())!.media_off, true, 'cambiar otra cosa no lo toca');
    await s.rpc(coach, 'gym_save_exercise', { p_exercise_id: '0032', p_patch: { video_path: `${gymId}/0032/1733500000000-abc123.mp4` } });
    assert.equal((await fila())!.media_off, false, 'poner un video lo prende');
    await assert.rejects(s.rpc(ana, 'gym_save_exercise', { p_exercise_id: '0032', p_patch: { media_off: true } }), /Solo para entrenadores/);
    await s.rpc(coach, 'gym_reset_exercise', { p_exercise_id: '0032' });

    const t = iso();
    await s.rpc(ana, 'sync_push', { p_changes: { tables: { exercise_prefs: [{ exercise_id: '0032', rest_seconds: null, hide_media: 7, updated_at: t }] } } });
    const p = await s.rpc<Pull>(ana, 'sync_pull', { p_since: 0 });
    assert.equal(p.rows.find((r) => r.t === 'exercise_prefs' && r.data.exercise_id === '0032')!.data.hide_media, 1);
  });

  await test('Catálogo base: solo lo cambia el administrador de Fierro, y nadie se vuelve administrador desde la app', async () => {
    type Base = { rev: number; rows: { exercise_id: string; video_path: string | null; media_off: boolean }[] };
    const base = (u: string | null, p_since = 0) => s.rpc<Base>(u, 'base_catalog', { p_since });
    const cambiar = (u: string | null, p_exercise_id: string, p_patch: unknown) => s.rpc<{ replaced: string[] }>(u, 'admin_set_base_media', { p_exercise_id, p_patch });
    const v1 = '0025/1733500000000-abc123.mp4';
    // Ni el dueño de un gimnasio, ni un miembro, ni sin sesión.
    for (const u of [coach, ana, otroCoach]) {
      assert.equal(await s.rpc(u, 'is_platform_admin'), false);
      await assert.rejects(cambiar(u, '0025', { video_path: v1 }), /Solo para administradores/);
    }
    await assert.rejects(cambiar(null, '0025', { video_path: v1 }), /Inicia sesión/);
    await assert.rejects(base(null), /Inicia sesión/);
    await assert.rejects(s.db.transaction(async (tx) => {
      await tx.query('set local role authenticated');
      await tx.query('insert into platform_admins (user_id) values ($1)', [ana]);
    }), /permission denied|row-level security/);

    const jefe = await s.signUp('jefe@x.co', 'Jefe');
    await s.db.query('insert into platform_admins (user_id) values ($1)', [jefe]); // a mano, como en el SQL Editor
    assert.equal(await s.rpc(jefe, 'is_platform_admin'), true);
    assert.deepEqual((await cambiar(jefe, '0025', { video_path: v1, poster_path: v1.replace('mp4', 'jpg') })).replaced, []);
    await assert.rejects(cambiar(jefe, '0025', { video_path: '0043/1733500000000-abc123.mp4' }), /Ruta de video inválida/);
    await assert.rejects(cambiar(jefe, 'g-abc', { media_off: true }), /Ejercicio inválido/);
    const a = await base(ana);
    assert.deepEqual(a.rows.map((r) => [r.exercise_id, r.video_path]), [['0025', v1]]);
    assert.deepEqual((await base(ana, a.rev)).rows, [], 'solo manda lo nuevo');
    assert.deepEqual((await cambiar(jefe, '0025', { media_off: true })).replaced, [v1, v1.replace('mp4', 'jpg')]);
    const b = await base(ana, a.rev);
    assert.deepEqual(b.rows.map((r) => [r.video_path, r.media_off]), [[null, true]]);
    await cambiar(jefe, '0025', {});
    assert.deepEqual((await base(ana, b.rev)).rows.map((r) => [r.video_path, r.media_off]), [[null, false]], 'vuelve a como venía');
    assert.ok((await s.db.query(`select 1 from audit_log where action = 'base_media' and user_id = $1`, [jefe])).rows.length >= 3);
  });

  await test('Borrar mi cuenta borra todos mis datos; el dueño primero pasa el gimnasio', async () => {
    const tmp = await s.signUp('borrar@x.co', 'Borrar');
    await s.rpc(tmp, 'sync_push', { p_changes: { tables: { workouts: [{ ...w1, id: 'wb' }] } } });
    await s.rpc(tmp, 'join_gym', { p_code: (await s.rpc<{ member_code: string }>(coach, 'my_gym')).member_code });
    await s.rpc(tmp, 'delete_my_account');
    for (const t of ['workouts', 'profiles', 'gym_members']) {
      const r = await s.db.query<{ n: number }>(`select count(*)::int as n from ${t} where ${t === 'profiles' ? 'id' : 'user_id'} = $1`, [tmp]);
      assert.equal(r.rows[0].n, 0, t);
    }
    await assert.rejects(s.rpc(coach, 'delete_my_account'), /pásale el gimnasio/);
    await assert.rejects(s.rpc(coach, 'transfer_ownership', { p_user: ana }), /tiene que ser entrenador/);
  });

  await test('Las funciones internas no se pueden llamar desde la app', async () => {
    const r = await s.db.query<{ fn: string; ok: boolean }>(
      `select p.proname as fn, has_function_privilege('authenticated', p.oid, 'execute') as ok
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`,
    );
    const allowed = r.rows.filter((x) => x.ok).map((x) => x.fn).sort();
    assert.deepEqual(allowed, [
      'admin_set_base_media', 'base_catalog', 'create_gym', 'delete_my_account', 'gym_activity', 'gym_catalog', 'gym_overview', 'gym_reset_exercise', 'gym_save_exercise',
      'gym_set_demo_media', 'is_platform_admin', 'join_gym', 'leave_gym', 'member_detail', 'my_gym', 'regenerate_code', 'remove_member', 'set_display_name',
      'set_member_role', 'storage_gym_member', 'storage_gym_staff', 'sync_pull', 'sync_push', 'trainer_clear_member_media', 'trainer_delete_routine', 'trainer_save_routine', 'trainer_set_member_media',
      'transfer_ownership',
    ]);
    const anon = await s.db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`,
    );
    assert.equal(anon.rows[0].n, 0);
  });

  console.log(`\n${passed} pruebas del servidor pasaron`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
