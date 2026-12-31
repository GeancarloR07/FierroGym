// Prueba de integración de la base de datos con SQLite real (sin teléfono):
//   npx tsx scripts/test-db.ts
// Imita la API de expo-sqlite con node:sqlite y recorre un entreno completo.
/* eslint-disable @typescript-eslint/no-require-imports */
import assert from 'node:assert/strict';

import { FakeDb } from './harness';

async function main() {
  const { migrate } = require('../src/db/schema');
  const repo = require('../src/db/repo') as typeof import('../src/db/repo');
  const { TEMPLATES } = require('../src/lib/templates') as typeof import('../src/lib/templates');
  const db = new FakeDb() as never;

  await migrate(db);
  await migrate(db); // idempotente

  const s0 = await repo.getSettings(db);
  assert.equal(s0.onboarded, false);
  await repo.setSetting(db, 'experience', 'intermedio');
  await repo.setSetting(db, 'onboarded', '1');
  assert.equal((await repo.getSettings(db)).experience, 'intermedio');

  // Plantilla Torso/Pierna → 2 rutinas
  await repo.addTemplate(db, TEMPLATES.find((t) => t.key === 'torso-pierna')!);
  const routines = await repo.listRoutines(db);
  assert.deepEqual(routines.map((r) => r.name), ['Torso', 'Pierna']);
  const torso = await repo.getRoutine(db, routines[0].id);
  assert.equal(torso!.exercises[0].exerciseId, '0025');

  // Editor: cambiar series y orden
  await repo.updateRoutineExercise(db, torso!.exercises[0].id, { sets: 5, repMin: 12, repMax: 8 });
  const torso2 = await repo.getRoutine(db, torso!.id);
  assert.equal(torso2!.exercises[0].sets, 5);
  assert.ok(torso2!.exercises[0].repMax >= torso2!.exercises[0].repMin);
  await repo.moveRoutineExercise(db, torso!.id, torso2!.exercises[0].id, 1);
  assert.equal((await repo.getRoutine(db, torso!.id))!.exercises[1].exerciseId, '0025');

  // Primer entreno: series vacías
  const w1 = await repo.startWorkout(db, torso!.id);
  assert.equal(await repo.startWorkout(db, torso!.id), w1, 'no abre dos entrenos a la vez');
  let d = (await repo.getWorkout(db, w1))!;
  const bench = d.exercises.find((e) => e.exerciseId === '0025')!;
  assert.equal(bench.sets.length, 5);
  assert.equal(bench.sets[0].weightKg, null);

  // Completar 2 series de press de banca, una con drop
  await repo.updateSet(db, bench.sets[0].id, { weightKg: 80, reps: 8, done: true });
  await repo.updateSet(db, bench.sets[1].id, { weightKg: 80, reps: 7, type: 'drop', done: true });
  const extra = await repo.addSet(db, bench.id);
  d = (await repo.getWorkout(db, w1))!;
  assert.equal(d.exercises.find((e) => e.id === bench.id)!.sets.find((s) => s.id === extra)!.weightKg, null);

  // Superserie y agregar ejercicio suelto
  await repo.toggleSupersetWithNext(db, w1, d.exercises[0].id);
  d = (await repo.getWorkout(db, w1))!;
  assert.ok(d.exercises[0].supersetGroup && d.exercises[0].supersetGroup === d.exercises[1].supersetGroup);
  await repo.toggleSupersetWithNext(db, w1, d.exercises[0].id);
  d = (await repo.getWorkout(db, w1))!;
  assert.equal(d.exercises[0].supersetGroup, null);
  await repo.addWorkoutExercises(db, w1, ['0334']);

  // Terminar: borra pendientes y ejercicios vacíos
  await repo.finishWorkout(db, w1);
  d = (await repo.getWorkout(db, w1))!;
  assert.equal(d.exercises.length, 1);
  assert.equal(d.exercises[0].sets.length, 2);
  assert.equal(await repo.getActiveWorkout(db), null);

  const hist = await repo.listHistory(db);
  assert.equal(hist.length, 1);
  assert.equal(hist[0].sets, 2);
  assert.equal(hist[0].volumeKg, 80 * 8 + 80 * 7);

  // Segundo entreno: viene prellenado con lo de la vez pasada
  const w2 = await repo.startWorkout(db, torso!.id);
  d = (await repo.getWorkout(db, w2))!;
  const bench2 = d.exercises.find((e) => e.exerciseId === '0025')!;
  assert.equal(bench2.sets.length, 5, 'ajusta a las 5 series de la rutina');
  assert.deepEqual(bench2.sets.slice(0, 3).map((s) => [s.type, s.weightKg, s.reps]), [
    ['normal', 80, 8],
    ['drop', 80, 7],
    ['normal', 80, 8],
  ]);
  assert.equal(bench2.previous.length, 2, 'muestra la vez pasada');

  // Notas y descanso por ejercicio
  await repo.setExerciseNote(db, '0025', ' Banco 3 ');
  assert.equal(await repo.getExerciseNote(db, '0025'), 'Banco 3');
  await repo.setRestPref(db, '0025', 150);
  assert.equal((await repo.getRestPrefs(db))['0025'], 150);

  await repo.discardWorkout(db, w2);
  assert.equal(await repo.getActiveWorkout(db), null);
  await repo.deleteRoutine(db, torso!.id);
  assert.equal((await repo.listRoutines(db)).length, 1);

  // ── Fase 2: récords, semana, rotación, medidas, fotos y reporte ──
  const progress = require('../src/db/progress') as typeof import('../src/db/progress');
  const pierna = (await repo.listRoutines(db))[0];
  // Tres entrenos de Pierna: el tercero rompe récord en sentadilla (0043)
  const pesos = [100, 100, 105];
  const wids: string[] = [];
  for (const kg of pesos) {
    const w = await repo.startWorkout(db, pierna.id);
    wids.push(w);
    const dd = (await repo.getWorkout(db, w))!;
    const sq = dd.exercises.find((e) => e.exerciseId === '0043')!;
    for (const s of sq.sets) await repo.updateSet(db, s.id, { weightKg: kg, reps: 10, type: 'normal', done: true });
    await repo.finishWorkout(db, w);
  }
  const recs = await progress.allRecords(db);
  assert.equal(recs.length, 1, 'un récord: el de 105');
  assert.equal(recs[0].weightKg, 105);
  assert.equal(recs[0].workoutId, wids[2]);
  const before = await progress.bestBefore(db, wids[2], ['0043']);
  assert.ok(Math.abs(before['0043'] - 100 * (1 + 10 / 30)) < 1e-6, 'mejor 1RM antes del récord');
  const sessions = await progress.exerciseSessions(db, '0043');
  assert.equal(sessions.length, 3);
  const trained = await progress.trainedExercises(db);
  assert.ok(trained.some((t) => t.exerciseId === '0043' && t.sessions === 3));
  const week = await progress.weekMuscles(db);
  assert.ok(week.workouts >= 3);
  assert.ok((week.sets['Glúteos'] ?? 0) + (week.sets['Cuádriceps'] ?? 0) > 0, 'series por músculo');
  assert.equal(await progress.nextRoutineId(db), pierna.id, 'con una sola rutina, te toca la misma');

  await progress.addMeasurement(db, { measuredAt: new Date(Date.now() - 80 * 86400000).toISOString(), weightKg: 80, waist_cm: 90, chest_cm: null, arm_cm: 35, thigh_cm: null, hip_cm: null, neck_cm: null, body_fat: null });
  await progress.addMeasurement(db, { weightKg: 77.5, waist_cm: 86, chest_cm: null, arm_cm: 36, thigh_cm: null, hip_cm: null, neck_cm: null, body_fat: null });
  const ms = await progress.listMeasurements(db);
  assert.equal(ms.length, 2);
  assert.equal(ms[1].waist_cm, 86);

  await progress.addPhoto(db, 's1', 'front', 'fotos/s1/front.jpg', new Date(Date.now() - 70 * 86400000).toISOString());
  await progress.addPhoto(db, 's1', 'side', 'fotos/s1/side.jpg', new Date(Date.now() - 70 * 86400000).toISOString());
  await progress.addPhoto(db, 's2', 'front', 'fotos/s2/front.jpg', new Date().toISOString());
  const ps = await progress.listPhotoSessions(db);
  assert.equal(ps.length, 2);
  assert.equal(ps[0].photos.side, 'fotos/s1/side.jpg');

  const rep = await progress.report(db, 90);
  assert.ok(rep.workouts >= 4);
  assert.equal(rep.first?.weightKg, 80);
  assert.equal(rep.last?.weightKg, 77.5);
  assert.equal(rep.photos.first?.id, 's1');
  assert.equal(rep.photos.last?.id, 's2');
  assert.equal(rep.records.length, 1);

  const files = await progress.deletePhotoSession(db, 's1');
  assert.equal(files.length, 2);
  assert.equal((await progress.listPhotoSessions(db)).length, 1);

  // Descanso fijado en la rutina pasa al entreno
  const rr = (await repo.getRoutine(db, pierna.id))!;
  await repo.setRoutineExerciseRest(db, rr.exercises[0].id, 150);
  const w5 = await repo.startWorkout(db, pierna.id);
  assert.equal((await repo.getWorkout(db, w5))!.exercises[0].restSeconds, 150);
  await repo.discardWorkout(db, w5);

  // ── Fase 3: logros, mes, meta y respaldo ──
  const fresh = await progress.syncAchievements(db, 1);
  assert.ok(fresh.includes('entrenos-1') && fresh.includes('records-1') && fresh.includes('medidas-1') && fresh.includes('fotos-1'), 'logros iniciales');
  assert.deepEqual(await progress.syncAchievements(db, 1), [], 'no se repiten');
  const now = new Date();
  const mes = await progress.monthSummary(db, now.getFullYear(), now.getMonth());
  assert.ok(mes.workouts >= 4);
  assert.equal(mes.records.length, 1);
  assert.ok(mes.trainedDays.includes(now.getDate()));
  assert.ok(mes.topTarget);
  assert.ok((await progress.monthsWithWorkouts(db)).length >= 1);
  const ws = await progress.weekGoalStatus(db, 2);
  assert.ok(ws.thisWeek >= 4 && ws.streak >= 1);

  const backup = require('../src/db/backup') as typeof import('../src/db/backup');
  const b = await backup.exportData(db);
  const json = JSON.stringify(b);
  const parsed = backup.parseBackup(json);
  assert.throws(() => backup.parseBackup('{"hola":1}'), /no es un respaldo/);
  assert.throws(() => backup.parseBackup('no json'), /no es un respaldo válido/);
  const before2 = await repo.listHistory(db);
  // Importar en una base nueva: queda igual
  const db2 = new FakeDb() as never;
  await migrate(db2);
  await backup.importData(db2, parsed);
  const after2 = await repo.listHistory(db2);
  assert.deepEqual(after2.map((h) => [h.id, h.sets, h.volumeKg]), before2.map((h) => [h.id, h.sets, h.volumeKg]), 'historial idéntico tras importar');
  assert.equal((await progress.listMeasurements(db2)).length, 2);
  assert.equal(Object.keys(await progress.unlockedAchievements(db2)).length, Object.keys(await progress.unlockedAchievements(db)).length);
  assert.equal((await repo.getSettings(db2)).experience, 'intermedio');
  // Importar encima de datos existentes los reemplaza (no duplica)
  await backup.importData(db, parsed);
  assert.equal((await repo.listHistory(db)).length, before2.length);

  await testWarmups(db, repo, progress);
  await testCardio(db as never, repo, progress);
  await testMedia();

  const outbox = await (db as unknown as FakeDb).getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox');
  assert.ok(outbox!.n > 20, 'cada cambio queda en la cola para sincronizar');

  console.log(`✓ Flujo completo de base de datos OK (${outbox!.n} cambios en la cola de sincronización)`);
}

/** Las aproximaciones se guardan en orden y no cuentan en ninguna estadística. */
async function testWarmups(db: never, repo: typeof import('../src/db/repo'), progress: typeof import('../src/db/progress')) {
  const EX = '0047'; // press inclinado: nadie lo ha usado en las pruebas de arriba
  const now = new Date();
  const stats = async () => ({
    records: (await progress.allRecords(db)).length,
    sessions: (await progress.exerciseSessions(db, EX)).map((s) => s.sets.length),
    week: (await progress.weekMuscles(db)).sets,
    motivation: await progress.motivationStats(db, 3),
    month: await progress.monthSummary(db, now.getFullYear(), now.getMonth()),
    report: await progress.report(db, 90),
  });
  assert.equal((await repo.getSettings(db)).warmupMode, 'auto', 'por defecto, sugerir');
  await repo.setSetting(db, 'warmup_mode', 'manual');
  assert.equal((await repo.getSettings(db)).warmupMode, 'manual');
  await repo.setSetting(db, 'warmup_mode', 'cualquier cosa');
  assert.equal((await repo.getSettings(db)).warmupMode, 'auto');

  const bench = async (w: string) => (await repo.getWorkout(db, w))!.exercises[0];
  // Una sesión previa, para que un récord falso se note.
  const w0 = await repo.startWorkout(db, null);
  await repo.addWorkoutExercises(db, w0, [EX]);
  for (const s of (await bench(w0)).sets) await repo.updateSet(db, s.id, { weightKg: 100, reps: 5, done: true });
  await repo.finishWorkout(db, w0);

  const w = await repo.startWorkout(db, null);
  await repo.addWorkoutExercises(db, w, [EX]);
  let ex = await bench(w);
  assert.equal(ex.warmup, null);
  await repo.addWarmups(db, ex.id, [{ id: 'ap1', weightKg: 50, reps: 8 }, { id: 'ap2', weightKg: 75, reps: 3 }]);
  await repo.addWarmups(db, ex.id, [{ id: 'ap3', weightKg: 87.5, reps: 3 }]);
  ex = await bench(w);
  assert.deepEqual(ex.sets.map((s) => s.type), ['warmup', 'warmup', 'warmup', 'normal', 'normal', 'normal'], 'van antes de las de trabajo');
  assert.deepEqual(ex.sets.slice(0, 3).map((s) => s.id), ['ap1', 'ap2', 'ap3']);
  assert.deepEqual(ex.sets.map((s) => s.position), [0, 1, 2, 3, 4, 5]);

  // Una aproximación absurda (500 kg): si alguna consulta la contara, se notaría.
  const work = ex.sets.filter((s) => s.type === 'normal');
  for (const s of work) await repo.updateSet(db, s.id, { weightKg: 100, reps: 5, done: true });
  await repo.finishWorkout(db, w);
  const without = await stats();
  const histWithout = (await repo.listHistory(db)).find((h) => h.id === w)!;
  await (db as unknown as FakeDb).runAsync("UPDATE sets SET deleted_at = NULL, done = 1, weight_kg = 500, reps = 20 WHERE id IN ('ap1', 'ap2', 'ap3')");
  const histWith = (await repo.listHistory(db)).find((h) => h.id === w)!;
  assert.equal((await repo.getWorkout(db, w))!.exercises[0].sets.length, 6, 'las aproximaciones sí quedaron en el entreno');
  const { from: _f, to: _t, ...r0 } = without.report;
  const after = await stats();
  const { from: _f2, to: _t2, ...r1 } = after.report;
  assert.deepEqual({ ...after, report: r1 }, { ...without, report: r0 }, 'récords, volumen, logros, mes y mapa muscular no cambian');
  assert.deepEqual(histWith, histWithout, 'el historial no las cuenta');
  assert.equal(histWith.sets, 3);

  // La próxima vez no se copian; y un día de solo aproximaciones no borra el peso de trabajo anterior.
  const w2 = await repo.startWorkout(db, null);
  await repo.addWorkoutExercises(db, w2, [EX]);
  ex = await bench(w2);
  assert.deepEqual(ex.sets.map((s) => [s.type, s.weightKg]), [['normal', 100], ['normal', 100], ['normal', 100]]);
  await repo.addWarmups(db, ex.id, [{ id: 'ap4', weightKg: 50, reps: 8 }]);
  await repo.updateSet(db, 'ap4', { done: true });
  await repo.finishWorkout(db, w2);
  const w3 = await repo.startWorkout(db, null);
  await repo.addWorkoutExercises(db, w3, [EX]);
  ex = await bench(w3);
  assert.equal(ex.sets[0].weightKg, 100);

  // Quitar: borra las pendientes, deja las hechas y no vuelve a sugerir hoy. "Agregar serie" copia la de trabajo.
  await repo.addWarmups(db, ex.id, [{ id: 'ap5', weightKg: 50, reps: 8 }, { id: 'ap6', weightKg: 75, reps: 3 }]);
  await repo.updateSet(db, 'ap5', { done: true });
  await repo.clearWarmups(db, ex.id);
  ex = await bench(w3);
  assert.deepEqual(ex.sets.filter((s) => s.type === 'warmup').map((s) => s.id), ['ap5']);
  assert.equal(ex.warmup, 'manual');
  const extra = await repo.addSet(db, ex.id);
  const added = (await bench(w3)).sets.at(-1)!;
  assert.deepEqual([added.id, added.type, added.weightKg], [extra, 'normal', 100]);
  await repo.discardWorkout(db, w3);
  console.log('✓ Aproximaciones: en orden, sin copiarse y sin contar en ninguna estadística');
}

/** El cardio se mide en tiempo y no entra en ninguna cuenta de fuerza. */
async function testCardio(db: never, repo: typeof import('../src/db/repo'), progress: typeof import('../src/db/progress')) {
  // Las máquinas de siempre están, en español y con sus pasos.
  const { CARDIO_PICKS } = require('../src/data/cardio') as typeof import('../src/data/cardio');
  const { getExercise, searchExercises } = require('../src/data/exercises') as typeof import('../src/data/exercises');
  const picks = CARDIO_PICKS.map((id) => getExercise(id));
  assert.ok(picks.every((e) => e?.kind === 'cardio' && e.steps.length > 0));
  assert.deepEqual(picks.map((e) => e!.name).sort(), ['Bicicleta estática', 'Caminadora', 'Caminar', 'Correr', 'Elíptica', 'Escaladora', 'Remo', 'Saltar lazo']);
  assert.ok(searchExercises('caminadora', null).some((e) => e.id === '3666'));

  const now = new Date();
  const strength = async () => {
    const { from: _f, to: _t, ...report } = await progress.report(db, 90);
    const { sets, volumeKg } = await progress.monthSummary(db, now.getFullYear(), now.getMonth());
    return {
      records: (await progress.allRecords(db)).length,
      trained: (await progress.trainedExercises(db)).map((e) => e.exerciseId),
      week: (await progress.weekMuscles(db)).sets,
      month: { sets, volumeKg },
      report: { ...report, workouts: 0 },
    };
  };
  const before = await strength();
  const weekBefore = await progress.weekCardio(db);

  // Con meta en la rutina: una sola serie, con los minutos del plan.
  const rid = await repo.createRoutine(db, 'Con cardio');
  await repo.addRoutineExercises(db, rid, [{ id: '3666', sets: 3 }]);
  let re = (await repo.getRoutine(db, rid))!.exercises[0];
  assert.deepEqual([re.sets, re.cardioMin], [1, 20]);
  await repo.setRoutineExerciseCardio(db, re.id, 35);
  re = (await repo.getRoutine(db, rid))!.exercises[0];
  assert.equal(re.cardioMin, 35);
  const w = await repo.startWorkout(db, rid);
  let we = (await repo.getWorkout(db, w))!.exercises[0];
  assert.equal(we.cardioMin, 35);
  assert.deepEqual(we.sets.map((s) => [s.type, s.weightKg, s.reps, s.durationS, s.done]), [['normal', null, null, null, false]]);
  await repo.setWorkoutExerciseCardio(db, we.id, null);

  // Quedó en pausa sin tocar "Terminar": al terminar el entreno, el tiempo cuenta igual. Lo que no se hizo, no.
  const [remo] = await repo.addWorkoutExercises(db, w, ['fierro-remo']);
  await repo.updateSet(db, we.sets[0].id, { durationS: 1230 });
  await repo.finishWorkout(db, w);
  const done = (await repo.getWorkout(db, w))!;
  assert.equal(done.exercises.length, 1);
  assert.ok(!done.exercises.some((e) => e.id === remo));
  assert.deepEqual(done.exercises[0].sets.map((s) => [s.durationS, s.done]), [[1230, true]]);
  assert.equal(done.exercises[0].cardioMin, null);

  assert.deepEqual(await strength(), before, 'récords, volumen, series del mes, reporte y músculos no cambian');
  assert.equal((await progress.weekCardio(db)) - weekBefore, 1230);
  const s = (await progress.cardioSessions(db))[0];
  assert.deepEqual([s.workoutId, s.exerciseId, s.seconds], [w, '3666', 1230]);
  const h = (await repo.listHistory(db)).find((x) => x.id === w)!;
  assert.deepEqual([h.sets, h.volumeKg, h.cardioS], [0, 0, 1230]);

  // Solo cardio desde el inicio; la próxima vez recuerda cuánto hizo.
  await repo.startCardio(db, '3666');
  const active = (await repo.getActiveWorkout(db))!;
  assert.equal(active.name, 'Cardio');
  we = (await repo.getWorkout(db, active.id))!.exercises[0];
  assert.equal(we.previous[0].durationS, 1230);
  await repo.startCardio(db, '2612');
  assert.equal((await repo.getWorkout(db, active.id))!.exercises.length, 2, 'con un entreno en curso, se agrega ahí');
  await repo.discardWorkout(db, active.id);
  await repo.deleteRoutine(db, rid);
  console.log('✓ Cardio: una serie con su tiempo, meta de la rutina y sin contar en fuerza');
}

/** Un celular con la versión 5 se actualiza sin perder nada. */
async function testMedia() {
  const { migrate } = require('../src/db/schema') as typeof import('../src/db/schema');
  const repo = require('../src/db/repo') as typeof import('../src/db/repo');
  const catalog = require('../src/gym/catalog') as typeof import('../src/gym/catalog');
  const data = require('../src/data/exercises') as typeof import('../src/data/exercises');
  const raw = new FakeDb();
  const db = raw as never;
  await migrate(db);
  const see = (id: string) => data.mediaFor(id, 0);

  // Ocultar un video no toca el descanso ni la nota que la persona ya tenía.
  await repo.setRestPref(db, '0025', 90);
  await catalog.hideMedia(db, '0025', true);
  assert.deepEqual(await repo.getHiddenMedia(db), ['0025']);
  assert.equal(see('0025').source, 'oculto');
  assert.equal((await raw.getFirstAsync<{ s: number }>("SELECT rest_seconds AS s FROM exercise_prefs WHERE exercise_id = '0025'"))!.s, 90);
  await catalog.hideMedia(db, '0025', false);
  assert.deepEqual(await repo.getHiddenMedia(db), []);

  // Catálogo base: baja solo lo nuevo, funciona sin señal y se puede devolver a como venía.
  let asked = -1;
  const base = (rev: number, rows: unknown[]) => async (since: number) => ((asked = since), { rev, rows }) as never;
  assert.equal(await catalog.syncBase(db, base(4, [{ exercise_id: '0025', video_path: '0025/1-abc.mp4', poster_path: null, media_off: false }])), true);
  assert.deepEqual([see('0025').source, see('0025').video?.path], ['base', 'catalogo/0025/1-abc.mp4']);
  assert.equal(await catalog.syncBase(db, base(4, [])), false);
  assert.equal(asked, 4);

  // Gana lo del gimnasio, y por encima lo que el entrenador puso solo para esta persona.
  const row = { exercise_id: '0025', video_path: 'g/0025/2-abc.mp4', poster_path: null, media_off: false, hidden: false, custom: false, video_version: 1 };
  const gym = (mine: unknown[]) => async () => ({ gym_id: 'g', gym_name: 'Gym', rev: 1, demo_media: true, rows: [row], mine }) as never;
  await catalog.syncCatalog(db, gym([]));
  assert.equal(see('0025').source, 'gimnasio');
  assert.equal(await catalog.syncCatalog(db, gym([{ exercise_id: '0025', video_path: 'g/0025/3-abc.mp4', poster_path: null, media_off: false }])), true);
  assert.deepEqual([see('0025').source, see('0025').video?.path], ['persona', 'g/0025/3-abc.mp4']);
  assert.equal(data.gymMediaFor('0025', 0).source, 'gimnasio', 'el equipo ve lo que ven todos');
  catalog.clearCatalog();
  await catalog.loadCatalog(db);
  assert.equal(see('0025').source, 'persona', 'sigue ahí al abrir la app sin señal');
  await catalog.syncCatalog(db, gym([{ exercise_id: '0025', video_path: null, poster_path: null, media_off: true }]));
  assert.equal(see('0025').source, 'nada');

  await catalog.syncCatalog(db, async () => null); // salió del gimnasio
  assert.equal(see('0025').source, 'base');
  await catalog.syncBase(db, base(5, [{ exercise_id: '0025', video_path: null, poster_path: null, media_off: false }]));
  assert.equal(see('0025').source, 'gif');
  catalog.clearCatalog();
  console.log('✓ Videos: ocultar, catálogo base, gimnasio y solo para una persona, sin señal');
}

async function testMigrationV6() {
  const { migrate, SCHEMA_VERSION } = require('../src/db/schema') as typeof import('../src/db/schema');
  const repo = require('../src/db/repo') as typeof import('../src/db/repo');
  const raw = new FakeDb();
  const db = raw as never;
  await migrate(db);
  // Vuelve a dejar la base como estaba en la versión 5, con datos.
  for (const t of ['nutrition_intake', 'nutrition_logs', 'nutrition_days', 'nutrition_checkins', 'gym_foods']) await raw.execAsync(`DROP TABLE ${t}`);
  await raw.execAsync('ALTER TABLE exercise_prefs DROP COLUMN hide_media; DROP TABLE base_media;');
  await raw.execAsync('ALTER TABLE sets DROP COLUMN duration_s; ALTER TABLE routine_exercises DROP COLUMN cardio_min; ALTER TABLE workout_exercises DROP COLUMN cardio_min;');
  await raw.execAsync('ALTER TABLE routine_exercises DROP COLUMN warmup; ALTER TABLE workout_exercises DROP COLUMN warmup; PRAGMA user_version = 5;');
  const t = new Date().toISOString();
  await raw.runAsync("INSERT INTO routines (id, name, created_at, updated_at) VALUES ('r', 'Pecho', ?, ?)", t, t);
  await raw.runAsync("INSERT INTO routine_exercises (id, routine_id, exercise_id, position, sets, created_at, updated_at) VALUES ('re', 'r', '0025', 0, 4, ?, ?)", t, t);
  await migrate(db);
  assert.equal((await raw.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))!.user_version, SCHEMA_VERSION);
  const r = (await repo.getRoutine(db, 'r'))!;
  assert.deepEqual([r.name, r.exercises[0].sets, r.exercises[0].warmup, r.exercises[0].cardioMin], ['Pecho', 4, null, null]);
  // Lo que fijó el entrenador en la rutina pasa al entreno.
  await raw.runAsync("UPDATE routine_exercises SET warmup = 'off' WHERE id = 're'");
  const w = await repo.startWorkout(db, 'r');
  assert.equal((await repo.getWorkout(db, w))!.exercises[0].warmup, 'off');
  console.log('✓ Migración de la versión 5 a la de hoy: conserva los datos');
}

async function testSessionStorage() {
  const { EncryptedStorage } = require('../src/sync/secure-storage') as typeof import('../src/sync/secure-storage');
  const keys = new Map<string, string>();
  const plain = new Map<string, string>();
  const ks = { getItemAsync: async (k: string) => keys.get(k) ?? null, setItemAsync: async (k: string, v: string) => void keys.set(k, v), deleteItemAsync: async (k: string) => void keys.delete(k) };
  const ps = { getItem: (k: string) => plain.get(k) ?? null, setItem: (k: string, v: string) => void plain.set(k, v), removeItem: (k: string) => void plain.delete(k) };
  const st = new EncryptedStorage(ks, ps, (n) => new Uint8Array(require('node:crypto').randomBytes(n)));
  const session = JSON.stringify({ access_token: 'eyJ.secreto.token', refresh_token: 'r3fr3sh', user: { email: 'ana@x.co' } });
  await st.setItem('sb-xsx-auth-token', session);
  const guardado = plain.get('sb-xsx-auth-token')!;
  assert.ok(!guardado.includes('secreto') && !guardado.includes('ana@x.co'), 'en el almacenamiento normal solo queda texto cifrado');
  assert.equal(keys.get('sb-xsx-auth-token')!.length, 64, 'llave de 256 bits en el almacenamiento seguro');
  assert.equal(await st.getItem('sb-xsx-auth-token'), session);
  keys.clear();
  assert.equal(await st.getItem('sb-xsx-auth-token'), null, 'sin la llave no se puede leer');
  plain.set('vieja', session); // sesión de una versión anterior, sin cifrar
  assert.equal(await st.getItem('vieja'), session);
  assert.notEqual(plain.get('vieja'), session, 'se vuelve a guardar cifrada');
  await st.removeItem('vieja');
  assert.equal(plain.get('vieja'), undefined);
  console.log('✓ La sesión se guarda cifrada (AES-256, llave en el almacenamiento seguro)');
}

main().then(testMigrationV6).then(testSessionStorage).catch((e) => {
  console.error(e);
  process.exit(1);
});
