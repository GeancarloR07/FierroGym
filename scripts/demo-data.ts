// Gimnasio de prueba para el Supabase falso: un equipo completo con historial, para probar cada rol
// sin tener que registrar tres personas a mano. Solo existe en la memoria de scripts/fake-supabase.ts.
import { randomUUID } from 'node:crypto';

import { getFood } from '../src/data/foods';
import { snapshot } from '../src/lib/nutrition-day';
import { DEMO_PLAN } from './demo-plan';
import type { TestServer } from './pg-server';

export const DEMO_PASSWORD = 'prueba1234';
export const DEMO_USERS = {
  dueno: { email: 'dueno@prueba.co', name: 'Ana Dueña' },
  entrenador: { email: 'entrenador@prueba.co', name: 'Tomás Coach' },
  miembro: { email: 'miembro@prueba.co', name: 'Leo Miembro' },
  nuevo: { email: 'nuevo@prueba.co', name: 'Sara Nueva' },
  /** Administrador de Fierro (no es de ningún gimnasio): cambia el catálogo base. */
  admin: { email: 'admin@prueba.co', name: 'Geo Fierro' },
} as const;

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString();
const pick = (s: { kcal: number; protein_g: number }) => ({ kcal: s.kcal, protein_g: s.protein_g });

export async function seedDemo(pg: TestServer, ids: Record<keyof typeof DEMO_USERS, string>) {
  const settings = { onboarded: '1', unit: 'kg', weekly_goal: '3', experience: 'intermedio' };
  const ready = (uid: string, tables: Record<string, unknown[]> = {}) =>
    pg.rpc(uid, 'sync_push', { p_changes: { tables, settings, settings_updated_at: iso(Date.now()) } });

  const gym = await pg.rpc<{ member_code: string; trainer_code: string }>(ids.dueno, 'create_gym', { p_name: 'Gym Prueba' });
  await pg.rpc(ids.entrenador, 'join_gym', { p_code: gym.trainer_code });
  await pg.rpc(ids.miembro, 'join_gym', { p_code: gym.member_code });
  await pg.rpc(ids.nuevo, 'join_gym', { p_code: gym.member_code });
  await pg.db.query('insert into public.platform_admins (user_id) values ($1)', [ids.admin]);
  for (const id of [ids.dueno, ids.entrenador, ids.nuevo, ids.admin]) await ready(id);

  // Leo: 6 semanas entrenando tres veces por semana, con cardio al final y una medida por semana.
  const t: Record<string, Record<string, unknown>[]> = { workouts: [], workout_exercises: [], sets: [], body_measurements: [] };
  const now = Date.now();
  for (let week = 5; week >= 0; week--) {
    for (const day of [6, 4, 1]) {
      const at = now - (week * 7 + day) * DAY;
      const stamp = { created_at: iso(at), updated_at: iso(at), deleted_at: null };
      const w = randomUUID();
      t.workouts.push({ id: w, routine_id: null, name: 'Fuerza', started_at: iso(at), finished_at: iso(at + 50 * 60000), notes: null, ...stamp });
      [['0025', 60, 1.25], ['0043', 80, 2.5], ['3666', 0, 0]].forEach(([ex, kg, step], position) => {
        const we = randomUUID();
        const cardio = ex === '3666';
        t.workout_exercises.push({ id: we, workout_id: w, exercise_id: ex, position, rep_min: cardio ? null : 6, rep_max: cardio ? null : 10, rest_seconds: null, superset_group: null, increment_kg: null, progression: 'double', warmup: null, cardio_min: cardio ? 20 : null, ...stamp });
        for (let k = 0; k < (cardio ? 1 : 3); k++) {
          t.sets.push({
            id: randomUUID(), workout_exercise_id: we, position: k, type: 'normal', done: 1, done_at: iso(at), rir: null, ...stamp,
            weight_kg: cardio ? null : Number(kg) + (5 - week) * Number(step), reps: cardio ? null : 8, duration_s: cardio ? (12 + (5 - week) * 2) * 60 : null,
          });
        }
      });
    }
    const at = now - week * 7 * DAY;
    t.body_measurements.push({ id: randomUUID(), measured_at: iso(at), weight_kg: [82, 80.7, 80.6, 80.7, 80.5, 80.6][5 - week], created_at: iso(at), updated_at: iso(at), deleted_at: null });
  }
  // Alimentación activa para Leo, con sus datos llenos. Sara (nuevo) la tiene sin activar.
  t.nutrition_intake = [{
    key: 'yo', height_cm: 176, birth_year: 1996, sex: 'm', activity: 'ligera', goal: 'bajar', allergies: 'Mariscos', intolerances: 'La leche entera', preferences: null,
    schedule: 'Entro a las 7, almuerzo a las 12:30 y entreno a las 6', budget: 'Normal', conditions: null, consent_at: iso(now), updated_at: iso(now),
  }];
  const until = new Date(now - 5 * 3600000 + 20 * DAY).toISOString().slice(0, 10);
  await pg.rpc(ids.entrenador, 'trainer_set_nutrition_access', { p_member: ids.miembro, p_enabled: true, p_until: until, p_note: 'Pagó por fuera' });
  await ready(ids.miembro, t);
  // Su plan ya enviado, y el mismo guardado como plantilla del gimnasio.
  await pg.rpc(ids.entrenador, 'trainer_save_nutrition_plan', { p_member: ids.miembro, p_plan: DEMO_PLAN });
  await pg.rpc(ids.entrenador, 'trainer_save_nutrition_plan', { p_member: null, p_plan: { ...DEMO_PLAN, name: 'Bajar grasa 2.200', notes: '' } });
  // 24 días siguiendo el plan casi completo (hoy queda sin registrar, para probarlo).
  const logs: Record<string, unknown>[] = [];
  const days: Record<string, unknown>[] = [];
  for (let d = 24; d >= 1; d--) {
    const date = new Date(now - 5 * 3600000 - d * DAY).toISOString().slice(0, 10);
    const at = iso(now - d * DAY);
    DEMO_PLAN.meals.forEach((m, i) => {
      const status = d % 8 === 3 && m.slot === 'cena' ? 'skip' : d % 5 === 2 && m.slot === 'algo' ? 'swap' : 'ok';
      const option = status === 'ok' ? (d + i) % m.options.length : null;
      const foods = status === 'skip' ? [] : status === 'swap' ? [{ id: 'empanada', g: 90, q: 1, u: 'empanada' }] : m.options[option!].foods;
      logs.push({ id: `${date}:${m.slot}`, date, slot: m.slot, status, option, foods: foods.length ? JSON.stringify(foods) : null, ...pick(snapshot(foods, getFood)), photo_path: null, taken_at: null, note: null, updated_at: at, deleted_at: null });
    });
    days.push({ date, water_ml: 1750 + (d % 4) * 500, supplements: d % 6 ? '["s1"]' : '[]', hunger: null, energy: null, note: null, updated_at: at });
  }
  // Lo que contó las semanas pasadas (la última queda sin responder, para probarlo un domingo, lunes o martes).
  const monday = new Date(now - 5 * 3600000 - ((new Date(now - 5 * 3600000).getUTCDay() + 6) % 7) * DAY).getTime();
  const checkins = [[14, 80.6, 3, 'Me costó el fin de semana'], [21, 80.7, 4, null]].map(([ago, weight_kg, feeling, note]) => ({ week: new Date(monday - Number(ago) * DAY).toISOString().slice(0, 10), weight_kg, feeling, note, updated_at: iso(now) }));
  await ready(ids.miembro, { nutrition_logs: logs, nutrition_days: days, nutrition_checkins: checkins });
  // La autorización y el plan los fecha el servidor: aquí se corren hacia atrás para que haya historia que ver.
  await pg.db.exec('alter table nutrition_intake disable trigger nutrition_intake_guard');
  await pg.db.query('update nutrition_intake set consent_at = $1 where user_id = $2', [iso(now - 25 * DAY), ids.miembro]);
  await pg.db.exec('alter table nutrition_intake enable trigger nutrition_intake_guard');
  await pg.db.query('update nutrition_plans set created_at = $1 where member_id = $2', [iso(now - 25 * DAY), ids.miembro]);
  await pg.rpc(ids.entrenador, 'trainer_save_routine', {
    p_member: ids.miembro,
    p_routine: {
      name: 'Pierna y cardio', note: 'Baja lento en la sentadilla',
      exercises: [
        { exercise_id: '0043', sets: 4, rep_min: 6, rep_max: 8, rest_seconds: 150 },
        { exercise_id: '3666', sets: 1, rep_min: 8, rep_max: 12, cardio_min: 20 },
      ],
    },
  });
  return gym;
}
