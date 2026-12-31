// Prueba de la sincronización de punta a punta, sin celular:
//   dos "celulares" (SQLite real) ↔ la base de la nube (Postgres real con el SQL de Supabase).
//   npx tsx scripts/test-sync.ts
/* eslint-disable @typescript-eslint/no-require-imports */
import assert from 'node:assert/strict';

import { FakeDb } from './harness';
import { TestServer } from './pg-server';

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log('✓', name);
}

async function main() {
  const { migrate } = require('../src/db/schema');
  const repo = require('../src/db/repo') as typeof import('../src/db/repo');
  const progress = require('../src/db/progress') as typeof import('../src/db/progress');
  const engine = require('../src/sync/engine') as typeof import('../src/sync/engine');
  const { TEMPLATES } = require('../src/lib/templates') as typeof import('../src/lib/templates');

  const server = await TestServer.start();
  const transportFor = (uid: string): import('../src/sync/engine').Transport => ({
    push: async (p) => {
      await server.rpc(uid, 'sync_push', { p_changes: p });
    },
    pull: (since, limit) => server.rpc(uid, 'sync_pull', { p_since: since, p_limit: limit }),
  });
  const phone = async () => {
    const db = new FakeDb() as never;
    await migrate(db);
    return db;
  };

  const ana = await server.signUp('ana@x.co', 'Ana');
  const coach = await server.signUp('coach@x.co', 'Coach Juan');

  // Celular A: Ana usó la app sin cuenta (fases 1–3) y ya tiene historial.
  const A = await phone();
  await repo.setSetting(A, 'experience', 'intermedio');
  await repo.setSetting(A, 'unit', 'lb');
  await repo.setSetting(A, 'weekly_goal', '4');
  await repo.setSetting(A, 'onboarded', '1');
  await repo.setSetting(A, 'rest', '{"endAt":1}'); // del aparato: no viaja
  await repo.addTemplate(A, TEMPLATES.find((t) => t.key === 'torso-pierna')!);
  const torso = (await repo.listRoutines(A))[0];
  const w = await repo.startWorkout(A, torso.id);
  let d = (await repo.getWorkout(A, w))!;
  for (const s of d.exercises[0].sets) await repo.updateSet(A, s.id, { weightKg: 60, reps: 8, done: true });
  await repo.finishWorkout(A, w);
  await progress.addMeasurement(A, { weightKg: 75, waist_cm: 84, chest_cm: null, arm_cm: null, thigh_cm: null, hip_cm: null, neck_cm: null, body_fat: null });
  await repo.setExerciseNote(A, '0025', 'Banco en 3');
  await progress.syncAchievements(A, 4);

  await test('Primer inicio de sesión: sube TODO lo que ya había en el celular', async () => {
    assert.ok((await engine.pendingCount(A)) > 0);
    const r = await engine.syncOnce(A, transportFor(ana), ana);
    assert.ok(r.pushed > 10);
    assert.equal(await engine.pendingCount(A), 0);
  });

  const B = await phone();
  await test('Celular nuevo: inicia sesión y recupera todo (historial, rutinas, medidas, ajustes, logros)', async () => {
    await engine.syncOnce(B, transportFor(ana), ana);
    const hA = await repo.listHistory(A);
    const hB = await repo.listHistory(B);
    assert.deepEqual(hB.map((h) => [h.id, h.sets, h.volumeKg]), hA.map((h) => [h.id, h.sets, h.volumeKg]));
    assert.deepEqual((await repo.listRoutines(B)).map((r) => r.name), ['Torso', 'Pierna']);
    assert.equal((await progress.listMeasurements(B))[0].waist_cm, 84);
    assert.equal(await repo.getExerciseNote(B, '0025'), 'Banco en 3');
    const sB = await repo.getSettings(B);
    assert.equal(sB.unit, 'lb');
    assert.equal(sB.weeklyGoal, 4);
    assert.equal(sB.onboarded, true);
    assert.equal(await engine.getLocal(B, 'rest'), null, 'lo del aparato no viaja');
    assert.deepEqual(Object.keys(await progress.unlockedAchievements(B)).sort(), Object.keys(await progress.unlockedAchievements(A)).sort());
    assert.equal(await engine.pendingCount(B), 0, 'lo que bajó no se vuelve a subir');
  });

  await test('Lo que hago en un celular llega al otro', async () => {
    const w2 = await repo.startWorkout(B, torso.id);
    const d2 = (await repo.getWorkout(B, w2))!;
    assert.equal(d2.exercises[0].sets[0].weightKg, 60, 'el celular B también prellena con la vez pasada');
    for (const s of d2.exercises[0].sets) await repo.updateSet(B, s.id, { weightKg: 65, reps: 8, done: true });
    await repo.finishWorkout(B, w2);
    await repo.setSetting(B, 'weekly_goal', '5');
    await engine.syncOnce(B, transportFor(ana), ana);
    const r = await engine.syncOnce(A, transportFor(ana), ana);
    assert.ok(r.pulled > 0);
    assert.equal((await repo.listHistory(A)).length, 2);
    assert.equal((await repo.getSettings(A)).weeklyGoal, 5);
  });

  await test('Si los dos editan lo mismo, gana el cambio más reciente', async () => {
    const hid = (await repo.listHistory(A))[0].id;
    const sid = (await repo.getWorkout(A, hid))!.exercises[0].sets[0].id;
    await repo.updateSet(A, sid, { reps: 9 });
    await new Promise((r) => setTimeout(r, 5));
    await repo.updateSet(B, sid, { reps: 10 }); // más reciente
    await engine.syncOnce(A, transportFor(ana), ana);
    await engine.syncOnce(B, transportFor(ana), ana);
    await engine.syncOnce(A, transportFor(ana), ana);
    const repsA = (await repo.getWorkout(A, hid))!.exercises[0].sets[0].reps;
    const repsB = (await repo.getWorkout(B, hid))!.exercises[0].sets[0].reps;
    assert.equal(repsA, 10);
    assert.equal(repsB, 10);
  });

  await test('Borrar en un celular borra en el otro', async () => {
    const m = (await progress.listMeasurements(A))[0];
    await progress.deleteMeasurement(A, m.id);
    await engine.syncOnce(A, transportFor(ana), ana);
    await engine.syncOnce(B, transportFor(ana), ana);
    assert.equal((await progress.listMeasurements(B)).length, 0);
  });

  await test('Rutina del entrenador: llega al celular de Ana con sus reglas y se usan al entrenar', async () => {
    const g = await server.rpc<{ member_code: string }>(coach, 'create_gym', { p_name: 'Gym La Estrella' });
    await server.rpc(ana, 'join_gym', { p_code: g.member_code });
    const rid = await server.rpc<string>(coach, 'trainer_save_routine', {
      p_member: ana,
      p_routine: { name: 'Fuerza A', note: 'Controla la bajada', exercises: [{ exercise_id: '0025', sets: 4, rep_min: 5, rep_max: 8, increment_kg: 2.27, rest_seconds: 150, warmup: 'manual' }] },
    });
    await engine.syncOnce(A, transportFor(ana), ana);
    const r = (await repo.getRoutine(A, rid))!;
    assert.equal(r.assignedByName, 'Coach Juan');
    assert.equal(r.note, 'Controla la bajada');
    assert.equal(r.exercises[0].incrementKg, 2.27);
    assert.equal(r.exercises[0].sets, 4);
    assert.equal(r.exercises[0].warmup, 'manual');
    const w3 = await repo.startWorkout(A, rid);
    const d3 = (await repo.getWorkout(A, w3))!;
    assert.equal(d3.exercises[0].restSeconds, 150);
    assert.equal(d3.exercises[0].incrementKg, 2.27);
    assert.equal(d3.exercises[0].sets.length, 4);
    assert.equal(d3.exercises[0].warmup, 'manual');
    await repo.discardWorkout(A, w3);
    // El entrenador la borra → desaparece del celular
    await server.rpc(coach, 'trainer_delete_routine', { p_member: ana, p_routine_id: rid });
    await engine.syncOnce(A, transportFor(ana), ana);
    assert.equal(await repo.getRoutine(A, rid), null);
  });

  await test('Aproximación: el ajuste, el modo del ejercicio y las series llegan a un celular nuevo', async () => {
    await repo.setSetting(A, 'warmup_mode', 'off');
    const wa = await repo.startWorkout(A, null);
    await repo.addWorkoutExercises(A, wa, ['0047']);
    const ex = (await repo.getWorkout(A, wa))!.exercises[0];
    await repo.addWarmups(A, ex.id, [{ id: 'aprox-a', weightKg: 50, reps: 8 }, { id: 'aprox-b', weightKg: 75, reps: 3 }]);
    await repo.updateSet(A, 'aprox-a', { done: true });
    await repo.clearWarmups(A, ex.id);
    await engine.syncOnce(A, transportFor(ana), ana);
    const nuevo = await phone();
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    assert.equal((await repo.getSettings(nuevo)).warmupMode, 'off');
    const got = (await repo.getWorkout(nuevo, wa))!.exercises[0];
    assert.equal(got.warmup, 'manual');
    assert.deepEqual(got.sets.map((s) => [s.type, s.done]), [['warmup', true], ['normal', false], ['normal', false], ['normal', false]]);
    await repo.discardWorkout(A, wa);
    await engine.syncOnce(A, transportFor(ana), ana);
  });

  await test('Cardio: los minutos del entrenador bajan y el tiempo llega a un celular nuevo', async () => {
    const rid = await server.rpc<string>(coach, 'trainer_save_routine', {
      p_member: ana,
      p_routine: { name: 'Con cardio', exercises: [{ exercise_id: '3666', sets: 1, rep_min: 8, rep_max: 12, cardio_min: 25 }] },
    });
    await engine.syncOnce(A, transportFor(ana), ana);
    assert.equal((await repo.getRoutine(A, rid))!.exercises[0].cardioMin, 25);
    const w = await repo.startWorkout(A, rid);
    const we = (await repo.getWorkout(A, w))!.exercises[0];
    assert.equal(we.cardioMin, 25);
    await repo.updateSet(A, we.sets[0].id, { durationS: 1510, done: true });
    // El cronómetro es de este celular: no viaja.
    await repo.setSetting(A, 'cardio', JSON.stringify({ setId: 'x' }));
    await engine.syncOnce(A, transportFor(ana), ana);
    const nuevo = await phone();
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    const got = (await repo.getWorkout(nuevo, w))!.exercises[0];
    assert.deepEqual([got.cardioMin, got.sets.length, got.sets[0].durationS, got.sets[0].done], [25, 1, 1510, true]);
    const local = await (nuevo as unknown as { getFirstAsync: (q: string) => Promise<unknown> }).getFirstAsync("SELECT value FROM settings WHERE key = 'cardio'");
    assert.ok(!local);
    await repo.discardWorkout(A, w);
    await server.rpc(coach, 'trainer_delete_routine', { p_member: ana, p_routine_id: rid });
    await engine.syncOnce(A, transportFor(ana), ana);
  });

  await test('Videos: ocultar viaja a un celular nuevo; el video del entrenador solo le llega a quien eligió', async () => {
    const catalog = require('../src/gym/catalog') as typeof import('../src/gym/catalog');
    const data = require('../src/data/exercises') as typeof import('../src/data/exercises');
    await catalog.hideMedia(A, '0043', true);
    await engine.syncOnce(A, transportFor(ana), ana);
    const gymId = (await server.rpc<{ gym_id: string }>(coach, 'my_gym')).gym_id;
    const path = `${gymId}/0025/1733500000001-abc123.mp4`;
    await server.rpc(coach, 'trainer_set_member_media', { p_members: `{${ana}}`, p_exercise_id: '0025', p_patch: { video_path: path } });

    const nuevo = await phone();
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    await catalog.syncCatalog(nuevo, (since) => server.rpc(ana, 'gym_catalog', { p_since: since }));
    await catalog.syncBase(nuevo, (since) => server.rpc(ana, 'base_catalog', { p_since: since }));
    assert.equal(data.mediaFor('0043', 0).source, 'oculto');
    assert.deepEqual([data.mediaFor('0025', 0).source, data.mediaFor('0025', 0).video?.path], ['persona', path]);

    const delCoach = await phone();
    await catalog.syncCatalog(delCoach, (since) => server.rpc(coach, 'gym_catalog', { p_since: since }));
    assert.equal(data.mediaFor('0025', 0).source, 'gif', 'a los demás no les llega');

    await server.rpc(coach, 'trainer_clear_member_media', { p_members: `{${ana}}`, p_exercise_id: '0025' });
    await catalog.syncCatalog(nuevo, (since) => server.rpc(ana, 'gym_catalog', { p_since: since }));
    assert.equal(data.mediaFor('0025', 0).source, 'gif');
    await catalog.hideMedia(A, '0043', false);
    await engine.syncOnce(A, transportFor(ana), ana);
    catalog.clearCatalog();
  });

  const nutrition = require('../src/nutrition/state') as typeof import('../src/nutrition/state');
  const food = require('../src/db/nutrition') as typeof import('../src/db/nutrition');
  const { bogotaDay, addDays } = require('../src/lib/nutrition') as typeof import('../src/lib/nutrition');
  const fetchFood = (since: number) => server.rpc<import('../src/nutrition/state').RemoteNutrition>(ana, 'my_nutrition', { p_since: since });
  const DATOS = { height_cm: 165, birth_year: 1995, sex: 'f' as const, activity: 'media' as const, goal: 'bajar' as const, allergies: 'maní', intolerances: null, preferences: null, schedule: null, budget: 'Normal', conditions: null };

  await test('Alimentación: apagada para todos; al activarla llegan el acceso y el plan, y quedan sin señal', async () => {
    assert.equal(await nutrition.syncNutrition(A, fetchFood), false);
    assert.equal(nutrition.getNutrition().active, false);
    const until = addDays(bogotaDay(), 30);
    await server.rpc(coach, 'trainer_set_nutrition_access', { p_member: ana, p_enabled: true, p_until: until, p_note: 'pagó' });
    assert.equal(await nutrition.syncNutrition(A, fetchFood), true);
    assert.deepEqual([nutrition.getNutrition().active, nutrition.getNutrition().plan], [true, null]);
    const plan = { name: 'Déficit', goal: 'bajar', kcal: 1800, protein_g: 130, carbs_g: 180, fat_g: 60, meals: [{ slot: 'almuerzo', options: [{ foods: [{ id: 'arroz-blanco', g: 158, q: 1, u: 'taza' }] }] }], supplements: [] };
    await server.rpc(coach, 'trainer_save_nutrition_plan', { p_member: ana, p_plan: plan });
    assert.equal(await nutrition.syncNutrition(A, fetchFood), true);
    assert.equal(await nutrition.syncNutrition(A, fetchFood), false, 'sin cambios no se toca nada');
    nutrition.clearNutrition();
    await nutrition.loadNutrition(A); // abre la app sin señal
    assert.deepEqual([nutrition.getNutrition().active, nutrition.getNutrition().plan?.kcal, nutrition.getNutrition().plan?.meals[0].options[0].foods[0].u], [true, 1800, 'taza']);
  });

  await test('Alimentos propios del gimnasio: llegan al celular, quedan sin señal y se van al salir', async () => {
    const foods = require('../src/data/foods') as typeof import('../src/data/foods');
    const catalog = require('../src/gym/catalog') as typeof import('../src/gym/catalog');
    const nuevo = await phone();
    const pull = () => catalog.syncCatalog(nuevo, (since) => server.rpc(ana, 'gym_catalog', { p_since: since }));
    const id = await server.rpc<string>(coach, 'gym_save_food', { p_food_id: null, p_patch: { name: 'Arepa de la casa', grp: 'Panes y arepas', kcal: 210, protein: 5, carbs: 42, fat: 2, measure: 'arepa', measure_g: 90 } });
    assert.equal(await pull(), true);
    foods.setGymFoods([]);
    await catalog.loadCatalog(nuevo); // abre la app sin señal
    assert.deepEqual([foods.getFood(id)?.name, foods.getFood(id)?.measures], ['Arepa de la casa', [{ u: 'arepa', g: 90 }]]);
    await server.rpc(coach, 'gym_save_food', { p_food_id: id, p_patch: { hidden: true } });
    await pull();
    assert.ok(!foods.searchFoods('arepa de la casa', null).some((f) => f.id === id));
    await catalog.syncCatalog(nuevo, async () => null); // salió del gimnasio
    assert.equal(foods.getFood(id), undefined);
  });

  await test('Plan del entrenador: lo que se está armando no se pierde, y al enviarlo llega completo', async () => {
    const draft = require('../src/nutrition/draft') as typeof import('../src/nutrition/draft');
    const { draftFrom, newDraft, readyDraft } = require('../src/lib/nutrition') as typeof import('../src/lib/nutrition');
    const cel = await phone();
    const open = (d = newDraft(null, 'bajar')) => draft.openDraft(cel, { key: ana, member: ana, first: 'Ana', body: null, allergies: null, avoid: null, isNew: true, draft: d });
    const saved = async () => (await cel.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', `sync_plan_draft:${ana}`))?.value;
    const now = () => draft.getDraft()!;
    await open();
    assert.deepEqual([now().restored, draft.isDirty(now())], [false, false]);
    draft.updateMeal('almuerzo', (m) => ({ ...m, options: [{ foods: [{ id: 'arroz-blanco', g: 158, q: 1, u: 'taza' }] }] }));
    draft.updateDraft({ notes: 'Come despacio' });
    await new Promise((r) => setTimeout(r, 400));
    draft.clearDraft(); // se cerró la app
    await open();
    assert.deepEqual([now().restored, now().draft.notes, now().draft.meals.find((m) => m.slot === 'almuerzo')!.options[0].foods.length], [true, 'Come despacio', 1]);
    await server.rpc(coach, 'trainer_save_nutrition_plan', { p_member: ana, p_plan: readyDraft(now().draft) });
    await draft.closeDraft(cel);
    assert.equal(await saved(), undefined);
    await nutrition.syncNutrition(A, fetchFood);
    const got = nutrition.getNutrition().plan!;
    assert.deepEqual([got.meals.map((m) => m.slot), got.notes, got.name, got.water_ml], [['almuerzo'], 'Come despacio', 'Bajar grasa · 2.000', 2500]);
    await open(draftFrom(got));
    assert.equal(draft.isDirty(now()), false);
    draft.updateDraft({ notes: 'otra cosa' });
    await draft.resetDraft(cel);
    assert.deepEqual([now().draft.notes, await saved()], ['Come despacio', undefined]);
    draft.clearDraft();
  });

  await test('Alimentación: los datos iniciales y la autorización llegan a un celular nuevo; quitarla le cierra la puerta al entrenador', async () => {
    type Seen = { consent: boolean; intake?: { allergies: string } };
    const seen = () => server.rpc<Seen>(coach, 'member_nutrition', { p_member: ana });
    await food.saveIntake(A, DATOS);
    await engine.syncOnce(A, transportFor(ana), ana);
    const nuevo = await phone();
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    const got = (await food.getIntake(nuevo))!;
    assert.deepEqual([got.allergies, got.birth_year, !!got.consent_at], ['maní', 1995, true]);
    assert.equal((await seen()).intake?.allergies, 'maní');
    await food.revokeConsent(nuevo);
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    assert.deepEqual([(await seen()).consent, (await seen()).intake], [false, undefined]);
    await engine.syncOnce(A, transportFor(ana), ana);
    assert.equal((await food.getIntake(A))!.consent_at, null, 'el otro celular también se entera');
    await food.saveIntake(A, DATOS);
    await engine.syncOnce(A, transportFor(ana), ana);
    assert.equal((await seen()).consent, true);
  });

  await test('Comidas del día: se registran sin señal, llegan a otro celular y el entrenador las ve; deshacer también viaja', async () => {
    const hoy = bogotaDay();
    const ayer = addDays(hoy, -1);
    await food.logMeal(A, { date: hoy, slot: 'almuerzo', status: 'ok', option: 0, foods: [{ id: 'arroz-blanco', g: 158, q: 1, u: 'taza' }], kcal: 205, protein_g: 4 });
    await food.logMeal(A, { date: hoy, slot: 'cena', status: 'skip', option: null, foods: [], kcal: 0, protein_g: 0 });
    await food.saveDay(A, hoy, { water_ml: 750, supplements: ['s1'] });
    await food.saveDay(A, ayer, { water_ml: 99999, supplements: [] });
    await engine.syncOnce(A, transportFor(ana), ana);
    const nuevo = await phone();
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    const got = await food.listLogs(nuevo, ayer, hoy);
    assert.deepEqual(got.map((l) => [l.slot, l.status, l.option, l.kcal, l.foods.length]).sort(), [['almuerzo', 'ok', 0, 205, 1], ['cena', 'skip', null, 0, 0]]);
    assert.deepEqual([got.find((l) => l.slot === 'almuerzo')!.foods[0].u, await food.getDay(nuevo, hoy), (await food.getDay(nuevo, ayer)).water_ml], ['taza', { water_ml: 750, supplements: ['s1'] }, 15000]);
    type Seen = { logs: { slot: string; status: string }[]; days: { water_ml: number }[] };
    const seen = () => server.rpc<Seen>(coach, 'member_nutrition', { p_member: ana });
    assert.deepEqual((await seen()).logs.map((l) => l.slot).sort(), ['almuerzo', 'cena']);
    // Se equivocó: deshace la cena en el celular nuevo y corrige el almuerzo.
    await food.clearMeal(nuevo, hoy, 'cena');
    await food.logMeal(nuevo, { date: hoy, slot: 'almuerzo', status: 'swap', option: null, foods: [{ id: 'papa', g: 130 }], kcal: 112, protein_g: 2 });
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    await engine.syncOnce(A, transportFor(ana), ana);
    assert.deepEqual((await food.listLogs(A, hoy, hoy)).map((l) => [l.slot, l.status, l.foods[0]?.id]), [['almuerzo', 'swap', 'papa']]);
    assert.deepEqual((await seen()).logs.map((l) => [l.slot, l.status]), [['almuerzo', 'swap']]);
    // Volver a registrar lo que se había deshecho.
    await food.logMeal(A, { date: hoy, slot: 'cena', status: 'ok', option: 1, foods: [], kcal: 400, protein_g: 30 });
    assert.equal((await food.listLogs(A, hoy, hoy)).length, 2);
    assert.equal(typeof (await food.trainedOn(A, hoy)), 'boolean');
    assert.equal(await food.trainedOn(A, '2001-01-01'), false);
  });

  await test('Fotos de comidas: suben una vez, reemplazar o deshacer borra la vieja y a los 30 días se van solas', async () => {
    const photos = require('../src/sync/meal-photos') as typeof import('../src/sync/meal-photos');
    const hoy = bogotaDay();
    const nube = new Set<string>();
    const celular = new Set<string>();
    let caida = false;
    let subidas = 0;
    const files = {
      upload: async (p: string) => { if (caida) throw new Error('sin señal'); subidas++; nube.add(p); },
      remove: async (p: string) => { if (caida) throw new Error('sin señal'); nube.delete(p); },
    };
    const local = { uri: (f: string) => (celular.has(f) ? `file:///${f}` : null), remove: (f: string) => { celular.delete(f); } };
    const sync = (today = hoy) => photos.syncMealPhotos(A, files, local, ana, today);
    const take = async (slot: 'almuerzo' | 'cena', n: number) => {
      const path = `${ana}/${hoy}/${1700000000000 + n}-abcd123${n}.jpg`;
      celular.add(photos.localPhoto(path));
      return { path, prev: await food.attachPhoto(A, hoy, slot, path, new Date().toISOString()) };
    };
    const uno = await take('almuerzo', 1);
    assert.equal(uno.prev, null);
    caida = true;
    assert.equal(await sync(), 0, 'sin señal no pasa nada');
    caida = false;
    assert.deepEqual([await sync(), await sync(), subidas, [...nube]], [1, 0, 1, [uno.path]]);
    // El servidor le pone la hora de llegada y el entrenador recibe la ruta.
    await engine.syncOnce(A, transportFor(ana), ana);
    type Seen = { logs: { slot: string; photo_path: string | null; taken_at: string | null; photo_received_at: string | null }[] };
    const seen = async () => (await server.rpc<Seen>(coach, 'member_nutrition', { p_member: ana })).logs.find((l) => l.slot === 'almuerzo')!;
    assert.deepEqual([(await seen()).photo_path, !!(await seen()).taken_at, !!(await seen()).photo_received_at], [uno.path, true, true]);
    // Corregir la comida conserva la foto; tomar otra borra la anterior.
    await food.logMeal(A, { date: hoy, slot: 'almuerzo', status: 'ok', option: 0, foods: [], kcal: 1, protein_g: 1 });
    assert.equal((await food.listLogs(A, hoy, hoy)).find((l) => l.slot === 'almuerzo')!.photo_path, uno.path);
    const dos = await take('almuerzo', 2);
    assert.equal(dos.prev, uno.path);
    await sync();
    assert.deepEqual([[...nube], [...celular]], [[dos.path], [photos.localPhoto(dos.path)]]);
    // Deshacer la comida también la borra.
    const cena = await take('cena', 3);
    await sync();
    assert.ok(nube.has(cena.path));
    await food.clearMeal(A, hoy, 'cena');
    await sync();
    assert.deepEqual([...nube], [dos.path]);
    // Un celular nuevo no la vuelve a subir, y a los 31 días la borra aunque no la tenga.
    await engine.syncOnce(A, transportFor(ana), ana);
    const nuevo = await phone();
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    const vacio = { uri: () => null, remove: () => {} };
    assert.equal(await photos.syncMealPhotos(nuevo, files, vacio, ana, addDays(hoy, 30)), 0, 'el día 30 todavía está');
    assert.equal(await photos.syncMealPhotos(nuevo, files, vacio, ana, addDays(hoy, 31)), 1);
    assert.equal(nube.size, 0);
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    assert.equal((await seen()).photo_path, null, 'la comida queda, la foto no');
  });

  await test('Cómo te fue esta semana: llega al entrenador y a otro celular', async () => {
    const { mondayOf } = require('../src/lib/nutrition') as typeof import('../src/lib/nutrition');
    const week = mondayOf(bogotaDay());
    assert.equal(await food.getCheckin(A, week), null);
    await food.saveCheckin(A, { week, weight_kg: 61.4, feeling: 2, note: 'Mucha hambre de noche' });
    await engine.syncOnce(A, transportFor(ana), ana);
    const nuevo = await phone();
    await engine.syncOnce(nuevo, transportFor(ana), ana);
    assert.deepEqual({ ...(await food.getCheckin(nuevo, week)) }, { week, weight_kg: 61.4, feeling: 2, note: 'Mucha hambre de noche' });
    const seen = await server.rpc<{ checkins: { week: string; feeling: number }[] }>(coach, 'member_nutrition', { p_member: ana });
    assert.deepEqual(seen.checkins.map((c) => [c.week, c.feeling]), [[week, 2]]);
  });

  await test('El entrenador ve el progreso de Ana tal como entrenó', async () => {
    const o = await server.rpc<{ name: string; last_28: number; weekly_goal: number; unit: string }[]>(coach, 'gym_overview');
    const a = o.find((x) => x.name === 'Ana')!;
    assert.equal(a.last_28, 2);
    assert.equal(a.weekly_goal, 5);
    assert.equal(a.unit, 'lb');
  });

  await test('Importar un respaldo con sesión iniciada sube todo otra vez', async () => {
    const backup = require('../src/db/backup') as typeof import('../src/db/backup');
    const b = await backup.exportData(A);
    await backup.importData(A, b);
    assert.ok((await engine.pendingCount(A)) >= 0);
    const r = await engine.syncOnce(A, transportFor(ana), ana);
    assert.ok(r.pushed > 10, 'la marca de importación fuerza subida completa');
  });

  await test('Celular nuevo: restaura aunque una rutina se haya editado después de sus ejercicios', async () => {
    const id = await repo.createRoutine(A, 'Pierna vieja');
    await repo.addRoutineExercises(A, id, [{ id: '0043' }, { id: '0032' }]);
    await repo.renameRoutine(A, id, 'Pierna nueva'); // la rutina queda con un cambio MÁS reciente que sus ejercicios
    await engine.syncOnce(A, transportFor(ana), ana);
    const C = await phone();
    await engine.syncOnce(C, transportFor(ana), ana);
    const r = (await repo.getRoutine(C, id))!;
    assert.equal(r.name, 'Pierna nueva');
    assert.equal(r.exercises.length, 2);
  });

  await test('Cerrar sesión deja el celular limpio; al volver a entrar, todo regresa', async () => {
    await engine.wipeLocal(A);
    assert.equal((await repo.listHistory(A)).length, 0);
    assert.equal((await repo.getSettings(A)).onboarded, false);
    await engine.syncOnce(A, transportFor(ana), ana);
    assert.equal((await repo.listHistory(A)).length, 2);
    assert.equal((await repo.getSettings(A)).onboarded, true);
  });

  console.log(`\n${passed} pruebas de sincronización pasaron`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
