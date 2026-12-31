// Pruebas de la lógica pura (sin teléfono): npx tsx scripts/test-logic.ts
import assert from 'node:assert/strict';

import { FOODS, getFood, searchFoods, setGymFoods } from '../src/data/foods';
import {
  addDays, addMonths, allergenWarnings, bogotaDay, bumpPortion, changeGoal, compliance, dayText, dayTotals, defaultPortion, diffDays, fitOf, goalWarnings, inMeasure, isActive, kcalOf, mayBeAllergen, measureText, mondayOf, newDraft,
  mismatch, weightTrend, nutritionAlerts, portionText, readyDraft, restingKcal, sortMeals, suggestFor, suggestGoals, suggestRest, timeText, unevenOptions, type Food, type NutritionOverview, type PlanMeal,
} from '../src/lib/nutrition';
import {
  bogotaMinutes, currentMeal, dayProgress, foodsJson, goalsFor, marketList, marketText, matchOption, mealReminders, newFoods, pointsOf, proteinStreak, snapshot, weekOf, weightText, type MealLog,
  checkinWeek, coachDays, followUp, logText, photoFor, photoTimes, readLogs,
} from '../src/lib/nutrition-day';
import { DEMO_PLAN } from './demo-plan';
import { bucketOf, resolveMedia } from '../src/lib/media';
import { cardioLine, cardioMinutes, correctWatch, elapsedOf, formatStopwatch, MAX_CARDIO_S, minutesByWeek, sessionLine, shouldRing, startWatch, untilGoal } from '../src/lib/cardio';
import { DEFAULT_GYM, solvePlates, type GymConfig } from '../src/lib/plates';
import { buildSets, previousFor, volumeKg, type PrevSet, type SetType } from '../src/lib/prefill';
import { formatClock, formatDuration, recommendedRest, resolveRest } from '../src/lib/rest';
import { canContinue, currentRole, roleStep } from '../src/lib/role';
import { formatNumber, fromKg, parseNumber, toKg } from '../src/lib/units';
import { afterSet, firstPending, progressOf, upcoming, type FlowExercise, type FlowSet } from '../src/lib/workout-flow';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log('✓', name);
}

// ── Discos ──
test('80 kg con barra de 20 → 25 + 5 por lado', () => {
  const r = solvePlates(80, DEFAULT_GYM.kg);
  assert.equal(r.kind, 'ok');
  if (r.kind === 'ok') assert.deepEqual(r.load.perSide, [25, 5]);
});
test('100 kg → 2 discos por lado, los más pesados primero', () => {
  const r = solvePlates(100, DEFAULT_GYM.kg);
  assert.equal(r.kind, 'ok');
  if (r.kind === 'ok') {
    assert.equal(r.load.perSide.reduce((a, b) => a + b, 0), 40);
    assert.deepEqual(r.load.perSide, [25, 15]);
  }
});
test('Solo la barra', () => assert.equal(solvePlates(20, DEFAULT_GYM.kg).kind, 'empty-bar'));
test('Menos que la barra', () => assert.equal(solvePlates(10, DEFAULT_GYM.kg).kind, 'below-bar'));
test('Respeta el inventario: sin discos de 2,5 no se arman 25 kg exactos', () => {
  const gym: GymConfig = { unit: 'kg', bar: 20, plates: [{ weight: 5, pairs: 2 }, { weight: 1.25, pairs: 1 }] };
  const r = solvePlates(25, gym);
  assert.equal(r.kind, 'closest');
  if (r.kind === 'closest') {
    assert.equal(r.below?.total, 22.5);
    assert.equal(r.above?.total, 30);
  }
});
test('Gimnasio en libras: 225 lb = 45 + 45 por lado', () => {
  const r = solvePlates(toKg(225, 'lb'), DEFAULT_GYM.lb);
  assert.equal(r.kind, 'ok');
  if (r.kind === 'ok') assert.deepEqual(r.load.perSide, [45, 45]);
});
test('Registras en kg pero los discos son en lb: 100 kg ≈ lo más cercano en lb', () => {
  const r = solvePlates(100, DEFAULT_GYM.lb);
  assert.ok(r.kind === 'ok' || r.kind === 'closest');
});
test('Más peso del que hay en el gimnasio → solo opción por debajo', () => {
  const r = solvePlates(1000, DEFAULT_GYM.kg);
  assert.equal(r.kind, 'closest');
  if (r.kind === 'closest') assert.equal(r.above, null);
});

// ── Prellenado ──
const prev: PrevSet[] = [
  { type: 'warmup', weightKg: 40, reps: 10 },
  { type: 'normal', weightKg: 80, reps: 8 },
  { type: 'normal', weightKg: 80, reps: 7 },
];
test('Sin historial: N series vacías', () => {
  assert.deepEqual(buildSets([], 3), [
    { type: 'normal', weightKg: null, reps: null },
    { type: 'normal', weightKg: null, reps: null },
    { type: 'normal', weightKg: null, reps: null },
  ]);
});
test('Con historial: rellena hasta las series de la rutina y NO copia las aproximaciones', () => {
  const s = buildSets(prev, 3);
  assert.ok(s.every((x) => x.type === 'normal'));
  assert.deepEqual(s.map((x) => x.reps), [8, 7, 7]);
  assert.equal(buildSets([prev[0]], 2).length, 2, 'solo aproximaciones = sin historial');
});
test('Con historial y menos series en la rutina: recorta', () => {
  assert.equal(buildSets(prev, 1).length, 1);
});
test('“La vez pasada” empareja por tipo y orden', () => {
  const today = [{ type: 'warmup' as const }, { type: 'normal' as const }, { type: 'normal' as const }];
  assert.equal(previousFor(today, 0, prev)?.weightKg, 40);
  assert.equal(previousFor(today, 2, prev)?.reps, 7);
});
test('Volumen ignora calentamientos y series sin completar', () => {
  assert.equal(
    volumeKg([
      { type: 'warmup', weightKg: 40, reps: 10, done: true },
      { type: 'normal', weightKg: 80, reps: 8, done: true },
      { type: 'normal', weightKg: 80, reps: 8, done: false },
    ]),
    640,
  );
});

// ── Descanso ──
test('Descanso recomendado según experiencia y tipo', () => {
  assert.equal(recommendedRest('comp', 'principiante'), 90);
  assert.equal(recommendedRest('comp', 'avanzado'), 180);
  assert.equal(recommendedRest('iso', 'intermedio'), 75);
});
test('Prioridad: rutina > preferencia del ejercicio > recomendación', () => {
  assert.equal(resolveRest({ routineRest: 45, exercisePref: 100, kind: 'comp', experience: 'avanzado' }), 45);
  assert.equal(resolveRest({ routineRest: null, exercisePref: 100, kind: 'comp', experience: 'avanzado' }), 100);
  assert.equal(resolveRest({ kind: 'comp', experience: 'avanzado' }), 180);
});
test('Formatos de tiempo', () => {
  assert.equal(formatClock(125), '2:05');
  assert.equal(formatDuration(75), '1 h 15 min');
  assert.equal(formatDuration(42), '42 min');
});

// ── Unidades ──
test('Coma decimal y conversión', () => {
  assert.equal(formatNumber(82.5), '82,5');
  assert.equal(formatNumber(80), '80');
  assert.equal(parseNumber('82,5'), 82.5);
  assert.equal(parseNumber(''), null);
  assert.equal(Math.round(fromKg(toKg(225, 'lb'), 'lb')), 225);
});

// ── Progresión (fase 2) ──
import { bestOf, defaultRange, doubleProgression, e1rm, estimateMinutes, gainOf, movingAverage, recordsOf, routineLine, stagnation, startOfWeek } from '../src/lib/progression';
test('1RM estimado (Epley)', () => {
  assert.equal(e1rm(100, 1), 100);
  assert.ok(Math.abs(e1rm(100, 10) - 133.33) < 0.01);
  assert.equal(e1rm(null, 5), 0);
});
test('Doble progresión: todas en el tope → sube peso y vuelve al mínimo', () => {
  const s = doubleProgression(
    [{ type: 'normal', weightKg: 80, reps: 10 }, { type: 'normal', weightKg: 80, reps: 10 }, { type: 'warmup', weightKg: 40, reps: 5 }],
    6, 10, 'kg',
  );
  assert.equal(s?.kind, 'up-weight');
  if (s?.kind === 'up-weight') {
    assert.equal(s.weightKg, 82.5);
    assert.equal(s.repMin, 6);
  }
});
test('Doble progresión: si una serie no llegó, meta de +1 rep sin pasarse del tope', () => {
  const s = doubleProgression([{ type: 'normal', weightKg: 80, reps: 10 }, { type: 'normal', weightKg: 80, reps: 8 }, { type: 'normal', weightKg: 80, reps: 5 }], 6, 10, 'kg');
  assert.equal(s?.kind, 'reps');
  if (s?.kind === 'reps') assert.deepEqual(s.targets, [10, 9, 6]);
  assert.equal(doubleProgression([], 6, 10, 'kg'), null);
  assert.equal(doubleProgression([{ type: 'normal', weightKg: 80, reps: 12 }], null, null, 'kg'), null);
});
test('Incremento por ejercicio (2 kg en mancuernas) y progresión manual', () => {
  const s = doubleProgression([{ type: 'normal', weightKg: 20, reps: 12 }], 8, 12, 'kg', { incrementKg: 2 });
  assert.ok(s?.kind === 'up-weight' && s.weightKg === 22);
  assert.equal(doubleProgression([{ type: 'normal', weightKg: 20, reps: 12 }], 8, 12, 'kg', { progression: 'none' }), null);
});
test('Peso corporal: primero reps, al tope agrega lastre (5 lb si registras en libras)', () => {
  const r = doubleProgression([{ type: 'normal', weightKg: null, reps: 6 }], 6, 10, 'kg');
  assert.ok(r?.kind === 'reps' && r.targets[0] === 7);
  const kg = doubleProgression([{ type: 'normal', weightKg: null, reps: 10 }, { type: 'normal', weightKg: null, reps: 10 }], 6, 10, 'kg');
  assert.ok(kg?.kind === 'up-weight' && kg.bodyweight && kg.weightKg === 2.5 && kg.repMin === 6);
  const lb = doubleProgression([{ type: 'normal', weightKg: null, reps: 10 }], 6, 10, 'lb');
  assert.ok(lb?.kind === 'up-weight' && Math.round(fromKg(lb.weightKg, 'lb')) === 5);
});
test('Rango por defecto para ejercicios sueltos', () => {
  assert.deepEqual(defaultRange('comp'), { min: 6, max: 10 });
  assert.deepEqual(defaultRange('iso'), { min: 10, max: 15 });
  assert.equal(defaultRange('cardio'), null);
});
test('Doble progresión en libras sube 5 lb', () => {
  const s = doubleProgression([{ type: 'normal', weightKg: toKg(135, 'lb'), reps: 12 }], 8, 12, 'lb');
  assert.ok(s?.kind === 'up-weight' && Math.round(fromKg(s.weightKg, 'lb')) === 140);
});
const ses = (kg: number, i: number) => ({ workoutId: 'w' + i, date: `2026-01-${String(i + 1).padStart(2, '0')}`, sets: [{ type: 'normal' as const, weightKg: kg, reps: 5 }] });
test('Récords: la primera sesión no cuenta; luego solo cuando supera', () => {
  const r = recordsOf([ses(100, 0), ses(100, 1), ses(102.5, 2), ses(101, 3), ses(105, 4)]);
  assert.deepEqual(r.map((x) => x.workoutId), ['w2', 'w4']);
});
test('Un drop set no cuenta como récord', () => {
  assert.equal(bestOf([{ type: 'drop', weightKg: 200, reps: 10 }, { type: 'normal', weightKg: 100, reps: 5 }])?.weightKg, 100);
});
test('Estancamiento: 3 sesiones sin mejorar → descarga al 90 %', () => {
  const s = stagnation([ses(100, 0), ses(110, 1), ses(110, 2), ses(105, 3), ses(110, 4)], 'kg');
  assert.equal(s?.kind, 'deload');
  if (s) assert.equal(s.weightKg, 100);
  assert.equal(stagnation([ses(100, 0), ses(102.5, 1), ses(105, 2), ses(107.5, 3), ses(110, 4)], 'kg'), null);
  assert.equal(stagnation([ses(100, 0)], 'kg'), null);
});
test('Media móvil y semana que empieza el lunes', () => {
  assert.deepEqual(movingAverage([2, 4, 6], 2), [2, 3, 5]);
  const monday = startOfWeek(new Date(2026, 10, 27)); // viernes 27 nov 2026
  assert.equal(monday.getDay(), 1);
  assert.equal(monday.getDate(), 23);
  assert.equal(startOfWeek(new Date(2026, 10, 29)).getDate(), 23, 'el domingo es de la misma semana');
});
test('Duración estimada de la rutina', () => {
  assert.equal(estimateMinutes([{ sets: 4, restSeconds: 120 }, { sets: 3, restSeconds: 60 }]), 15);
});

// ── Motivación (fase 3) ──
import { ACHIEVEMENTS, earned, statsFromWorkouts, weekStatus } from '../src/lib/motivation';
const day = (y: number, m: number, d: number, h = 18) => new Date(y, m - 1, d, h);
test('Racha: semanas seguidas cumpliendo la meta; la semana en curso no la rompe', () => {
  // Meta 2. Semanas del 2, 9 y 16 de nov 2026 cumplidas; la del 23 lleva 1 (aún en curso).
  const dates = [day(2026, 11, 3), day(2026, 11, 5), day(2026, 11, 10), day(2026, 11, 12), day(2026, 11, 17), day(2026, 11, 19), day(2026, 11, 24)];
  const s = weekStatus(dates, 2, day(2026, 11, 25));
  assert.equal(s.thisWeek, 1);
  assert.equal(s.streak, 3);
  assert.deepEqual(s.days, [false, true, false, false, false, false, false]);
  // Ya cumplida esta semana: suma
  assert.equal(weekStatus([...dates, day(2026, 11, 26)], 2, day(2026, 11, 27)).streak, 4);
});
test('Racha: una semana sin cumplir la corta', () => {
  const dates = [day(2026, 11, 3), day(2026, 11, 5), day(2026, 11, 17), day(2026, 11, 19)];
  const s = weekStatus(dates, 2, day(2026, 11, 25));
  assert.equal(s.streak, 1);
  assert.equal(s.best, 1);
  assert.equal(weekStatus(dates, 2, day(2026, 12, 10)).streak, 0, 'dos semanas después ya no hay racha');
});
test('Mejor racha histórica (atraviesa el cambio de mes)', () => {
  const dates = [day(2026, 10, 26), day(2026, 11, 2), day(2026, 11, 9), day(2026, 11, 23)];
  assert.equal(weekStatus(dates, 1, day(2026, 11, 25)).best, 3);
});
test('Logros: se ganan al llegar a la meta', () => {
  const st = { ...statsFromWorkouts([{ startedAt: '2026-11-03T06:00:00' }]), records: 1, bestStreak: 0, volumeKg: 12000, measurements: 0, photoSessions: 0 };
  const k = earned(st);
  assert.ok(k.includes('entrenos-1') && k.includes('records-1') && k.includes('toneladas-10'));
  assert.ok(!k.includes('entrenos-10') && !k.includes('racha-4'));
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.key)).size, ACHIEVEMENTS.length, 'claves únicas');
});
test('Madrugador y entrenos por mes', () => {
  const ws = ['2026-11-03T05:30:00', '2026-11-04T21:30:00', '2026-11-05T12:00:00', '2026-12-01T06:59:00'].map((startedAt) => ({ startedAt }));
  const s = statsFromWorkouts(ws);
  assert.equal(s.earlyWorkouts, 2);
  assert.equal(s.lateWorkouts, 1);
  assert.equal(s.maxMonthWorkouts, 3);
});

// ── Aproximación (fase 5.1) ──
import { firstForMuscle, nextWarmup, parseWarmupMode, resolveWarmupMode, suggestWarmups, warmupSummary } from '../src/lib/warmup';
type WarmOpts = Parameters<typeof suggestWarmups>[0];
const BARRA: Omit<WarmOpts, 'workKg'> = { kind: 'comp', equipment: 'Barra', barbell: true, gym: DEFAULT_GYM.kg, unit: 'kg', firstForMuscle: true };
const MANCUERNAS = { ...BARRA, equipment: 'Mancuernas', barbell: false };
const MAQUINA = { ...BARRA, equipment: 'Máquina', barbell: false };
const warm = (workKg: number | null, o: Partial<WarmOpts> = {}) => suggestWarmups({ ...BARRA, ...o, workKg }).map((w) => [Math.round(w.kg * 100) / 100, w.reps]);
const warmLb = (lb: number, o: Partial<WarmOpts> = {}) =>
  suggestWarmups({ ...BARRA, ...o, gym: DEFAULT_GYM.lb, unit: 'lb', workKg: toKg(lb, 'lb') }).map((w) => [Math.round(fromKg(w.kg, 'lb') * 100) / 100, w.reps]);

test('Aproximación: compuesto pesado y primero del músculo → 50 % × 8 y 75 % × 3', () => {
  assert.deepEqual(warm(100), [[50, 8], [75, 3]]);
  assert.deepEqual(warm(140), [[70, 8], [105, 3]]);
  assert.deepEqual(warm(60), [[30, 8], [45, 3]], '60 kg ya es pesado');
});
test('Aproximación: compuesto pesado con el músculo ya caliente → solo 70 % × 3', () => {
  assert.deepEqual(warm(100, { firstForMuscle: false }), [[70, 3]]);
  assert.deepEqual(warm(140, { ...MAQUINA, firstForMuscle: false }), [[97.5, 3]], 'máquina: pasos de 2,5 kg');
});
test('Aproximación: compuesto de menos de 60 kg → 1 serie al 50 %', () => {
  assert.deepEqual(warm(57.5), [[27.5, 8]], '28,75 no se puede armar: el más cercano por debajo');
  assert.deepEqual(warm(50, { firstForMuscle: false }), [[25, 8]]);
});
test('Aproximación: si el 50 % es menos que la barra → barra sola × 10', () => {
  assert.deepEqual(warm(30), [[20, 10]]);
  assert.deepEqual(warm(22), [], 'la barra ya es más del 90 % del trabajo');
});
test('Aproximación: aislamiento solo si es el primero del músculo', () => {
  assert.deepEqual(warm(20, { ...MANCUERNAS, kind: 'iso' }), [[10, 10]]);
  assert.deepEqual(warm(20, { ...MANCUERNAS, kind: 'iso', firstForMuscle: false }), []);
});
test('Aproximación: nada en cardio, barra sola, poco peso, sin peso o con el propio cuerpo', () => {
  assert.deepEqual(warm(100, { kind: 'cardio' }), []);
  assert.deepEqual(warm(20), []);
  assert.deepEqual(warm(9, MANCUERNAS), []);
  assert.deepEqual(warm(null), []);
  for (const equipment of ['Peso corporal', 'Con lastre', 'Asistido']) assert.deepEqual(warm(40, { ...MAQUINA, equipment }), [], equipment);
});
test('Aproximación con mancuernas: pasos de 2 kg o 5 lb', () => {
  assert.deepEqual(warm(26, MANCUERNAS), [[12, 8]], '13 empata: el más liviano');
  assert.deepEqual(warmLb(50, MANCUERNAS), [[25, 8]]);
});
test('Aproximación en libras: 225 lb, y pesado desde 135 lb', () => {
  assert.deepEqual(warmLb(225), [[110, 8], [170, 3]], '112,5 → 110 y 168,75 → 170');
  assert.equal(warmLb(135).length, 2);
  assert.equal(warmLb(130).length, 1);
});
test('Aproximación: solo pesos que se pueden armar con los discos que hay', () => {
  const gym: GymConfig = { unit: 'kg', bar: 20, plates: [{ weight: 20, pairs: 3 }, { weight: 10, pairs: 1 }] };
  assert.deepEqual(warm(100, { gym }), [[40, 8], [80, 3]]);
});
test('Aproximación: NINGÚN caso sugiere más de 2; siempre suben, se pueden armar y quedan bajo el 90 %', () => {
  const pocos: GymConfig = { unit: 'kg', bar: 15, plates: [{ weight: 20, pairs: 2 }, { weight: 5, pairs: 1 }] };
  const sinDiscos: GymConfig = { unit: 'kg', bar: 20, plates: [] };
  let cases = 0;
  const seen = new Set<number>();
  for (const gym of [DEFAULT_GYM.kg, DEFAULT_GYM.lb, pocos, sinDiscos])
    for (const unit of ['kg', 'lb'] as const)
      for (const kind of ['comp', 'iso', 'cardio'] as const)
        for (const equipment of ['Barra', 'Smith', 'Mancuernas', 'Máquina', 'Polea', 'Peso corporal', 'Asistido'])
          for (const first of [true, false])
            for (let workKg = 0; workKg <= 300; workKg += 7.25) {
              const barbell = equipment === 'Barra' || equipment === 'Smith';
              const s = suggestWarmups({ workKg, kind, equipment, barbell, gym, unit, firstForMuscle: first });
              const id = `${workKg} kg ${kind} ${equipment} ${unit} primero=${first}`;
              assert.ok(s.length <= 2, id);
              s.forEach((w, i) => {
                assert.ok(w.kg > (s[i - 1]?.kg ?? 0) && w.kg < workKg * 0.9 && w.reps > 0, id);
                if (barbell) assert.notEqual(solvePlates(w.kg, gym).kind, 'closest', `se puede armar: ${id}`);
              });
              seen.add(s.length);
              cases++;
            }
  assert.ok(cases > 10000);
  assert.deepEqual([...seen].sort(), [0, 1, 2]);
});
test('¿Primero del músculo? Sentadilla calienta la prensa y la extensión, pero no el pecho', () => {
  const ex = (target: string, started = false, kind: 'comp' | 'cardio' = 'comp') => ({ target, started, kind });
  const day = [ex('Glúteos'), ex('Pectorales'), ex('Glúteos'), ex('Cuádriceps')];
  assert.deepEqual(day.map((_, i) => firstForMuscle(day, i)), [true, true, false, false]);
  assert.equal(firstForMuscle([ex('Glúteos'), ex('Glúteos', true)], 0), false, 'si empezó por el segundo, el músculo ya está caliente');
  assert.equal(firstForMuscle([ex(''), ex('')], 1), true, 'sin músculo definido no se adivina');
});
test('"+ Aproximación": a mitad de camino entre la última y el trabajo, sin tope', () => {
  const next = (workKg: number | null, lastKg: number | null, o = {}) => nextWarmup({ ...BARRA, ...o, workKg, lastKg });
  assert.deepEqual(next(100, null), { kg: 50, reps: 8 });
  assert.deepEqual(next(100, 75), { kg: 87.5, reps: 3 });
  assert.deepEqual(next(20, null), { kg: 20, reps: 8 }, 'barra sola');
  assert.deepEqual(next(100, 100), { kg: 100, reps: 3 }, 'nunca se pasa del trabajo');
  assert.deepEqual(next(null, null), { kg: null, reps: 8 }, 'sin peso todavía: lo pone el usuario');
  assert.deepEqual(next(null, null, { equipment: 'Peso corporal', barbell: false }), { kg: null, reps: 8 });
});
test('Modo de aproximación: el del entrenador gana; valores raros se ignoran', () => {
  assert.equal(resolveWarmupMode(null, 'auto'), 'auto');
  assert.equal(resolveWarmupMode('off', 'auto'), 'off');
  assert.equal(resolveWarmupMode('auto', 'off'), 'auto');
  assert.equal(parseWarmupMode('hola'), null);
});
test('Resumen de la fila plegada', () => {
  const s = [{ weightKg: 50, done: false }, { weightKg: 75, done: false }];
  assert.equal(warmupSummary(s, 'kg'), '2 · 50 → 75 kg');
  assert.equal(warmupSummary([{ ...s[0], done: true }, s[1]], 'kg'), '1 de 2 · 50 → 75 kg');
  assert.equal(warmupSummary([{ weightKg: null, done: false }], 'kg'), '1');
});

// ── Entreno: un ejercicio a la vez ──
const fs = (id: string, type: SetType = 'normal', done = false): FlowSet => ({ id, type, done });
const fe = (id: string, sets: FlowSet[], supersetGroup: string | null = null): FlowExercise => ({ id, sets, supersetGroup });
test('Entreno: al completar sigue la próxima serie y, al acabar, el próximo ejercicio', () => {
  const day = [fe('A', [fs('a1'), fs('a2')]), fe('B', [fs('b1')])];
  assert.deepEqual(afterSet(day, 'A', 'a1'), { focus: { weId: 'A', setId: 'a2' }, rest: 'normal' });
  day[0].sets[0].done = true;
  assert.deepEqual(afterSet(day, 'A', 'a2').focus, { weId: 'B', setId: 'b1' });
  day[0].sets[1].done = true;
  assert.equal(afterSet(day, 'B', 'b1').focus, null, 'ya no queda nada');
});
test('Entreno: lo que se saltó vuelve al final', () => {
  const day = [fe('A', [fs('a1')]), fe('B', [fs('b1')]), fe('C', [fs('c1', 'normal', true)])];
  assert.deepEqual(afterSet(day, 'B', 'b1').focus, { weId: 'A', setId: 'a1' });
  assert.equal(upcoming(day, 'A'), 'B');
  assert.equal(upcoming([day[2]], 'C'), null);
});
test('Entreno: las aproximaciones descansan poco y no se imponen', () => {
  const day = [fe('A', [fs('w1', 'warmup'), fs('w2', 'warmup'), fs('a1')])];
  assert.deepEqual(firstPending(day), { weId: 'A', setId: 'a1' });
  assert.deepEqual(afterSet(day, 'A', 'w1'), { focus: { weId: 'A', setId: 'w2' }, rest: 'warmup' });
  day[0].sets[0].done = true;
  assert.deepEqual(afterSet(day, 'A', 'w2').focus, { weId: 'A', setId: 'a1' });
  assert.deepEqual(progressOf(day[0]), { done: 0, total: 1, complete: false });
});
test('Entreno: la superserie va y vuelve, y solo descansa al cerrar la vuelta', () => {
  const day = [fe('A', [fs('a1'), fs('a2')], 'g'), fe('B', [fs('b1'), fs('b2')], 'g'), fe('C', [fs('c1')])];
  const go = (we: string, set: string) => {
    const r = afterSet(day, we, set);
    day.find((e) => e.id === we)!.sets.find((s) => s.id === set)!.done = true;
    return `${r.focus?.setId} ${r.rest}`;
  };
  assert.equal(go('A', 'a1'), 'b1 none');
  assert.equal(go('B', 'b1'), 'a2 normal');
  assert.equal(go('A', 'a2'), 'b2 none');
  assert.equal(go('B', 'b2'), 'c1 normal');
});
test('Entreno: superserie con distinta cantidad de series', () => {
  const day = [fe('A', [fs('a1', 'normal', true), fs('a2')], 'g'), fe('B', [fs('b1', 'normal', true)], 'g')];
  assert.deepEqual(afterSet(day, 'A', 'a2'), { focus: null, rest: 'normal' });
});

test('Progreso: cuánto subió y en cuántas semanas', () => {
  assert.equal(gainOf([{ date: '2026-12-01T10:00:00Z', kg: 100 }]), null);
  assert.deepEqual(gainOf([{ date: '2026-11-01T10:00:00Z', kg: 100 }, { date: '2026-12-13T10:00:00Z', kg: 112.5 }]), { deltaKg: 12.5, weeks: 6 });
  assert.equal(gainOf([{ date: '2026-12-01T10:00:00Z', kg: 100 }, { date: '2026-12-03T10:00:00Z', kg: 95 }])!.weeks, 1);
});
test('Rutina: cada ejercicio se lee como una frase', () => {
  assert.equal(routineLine({ sets: 3, repMin: 8, repMax: 10 }, 120), '3 series de 8 a 10 · descanso 2:00');
  assert.equal(routineLine({ sets: 1, repMin: 5, repMax: 5 }, 90), '1 serie de 5 · descanso 1:30');
});

// ── Rol ──
test('Rol: sin gimnasio, el código es opcional para entrenar y obligatorio para ser entrenador', () => {
  const entreno = roleStep('entreno', null);
  assert.equal(entreno.kind, 'codigo');
  assert.equal(canContinue(entreno, '', ''), true);
  const coach = roleStep('entrenador', null);
  assert.equal(canContinue(coach, '', ''), false);
  assert.equal(canContinue(coach, 'ABCD234X', ''), true);
  const dueno = roleStep('dueno', null);
  assert.equal(canContinue(dueno, '', ''), false);
  assert.equal(canContinue(dueno, '', 'Titán'), true);
});
test('Rol: dentro de un gimnasio, cambiar exige lo que toca', () => {
  const miembro = { name: 'Titán', role: 'member' as const };
  assert.equal(roleStep('entreno', miembro).kind, 'listo');
  assert.equal(roleStep('entrenador', miembro).kind, 'codigo');
  const crear = roleStep('dueno', miembro);
  assert.ok(crear.kind === 'bloqueado' && crear.leave);
  const dueno = { name: 'Titán', role: 'owner' as const };
  const dejar = roleStep('entreno', dueno);
  assert.ok(dejar.kind === 'bloqueado' && !dejar.leave, 'el dueño no puede salirse: primero pasa el gimnasio');
  assert.equal(currentRole({ name: 'Titán', role: 'trainer' }), 'entrenador');
});

// ── Cardio ──
test('Cardio: el tiempo sale de la hora de inicio (no se pierde al bloquear la pantalla)', () => {
  const t0 = 1_000_000;
  const w = startWatch('s', 'Caminadora', 0, 1200, t0);
  assert.equal(elapsedOf(w, t0 + 750_000), 750);
  assert.equal(untilGoal(w, t0 + 750_000), 450);
  // Pausar guarda el tiempo; al seguir, arranca desde ahí.
  const w2 = startWatch('s', 'Caminadora', elapsedOf(w, t0 + 750_000), 1200, t0 + 9_000_000);
  assert.equal(elapsedOf(w2, t0 + 9_000_000 + 60_000), 810);
  assert.equal(elapsedOf(w, t0 - 5000), 0, 'si cambian la hora del celular, nunca da negativo');
  assert.equal(elapsedOf(w, t0 + 99 * 3600_000), MAX_CARDIO_S, 'olvidado prendido: máximo 6 horas');
});
test('Cardio: la campana suena una sola vez al llegar a la meta y el tiempo sigue', () => {
  const w = startWatch('s', 'Remo', 0, 600, 0);
  assert.equal(shouldRing(w, 599_000), false);
  assert.equal(shouldRing(w, 600_000), true);
  assert.equal(shouldRing({ ...w, rang: true }, 700_000), false);
  assert.equal(elapsedOf(w, 700_000), 700);
  assert.equal(startWatch('s', 'Remo', 650, 600, 0).rang, true, 'si ya la había cumplido, no vuelve a sonar');
  assert.equal(shouldRing(startWatch('s', 'Remo', 0, null, 0), 9e6), false, 'sin meta no suena');
});
test('Cardio: corregir el tiempo no para el cronómetro', () => {
  const w = correctWatch(startWatch('s', 'Elíptica', 0, 1200, 0), 900, 60_000);
  assert.equal(elapsedOf(w, 60_000), 900);
  assert.equal(elapsedOf(w, 90_000), 930);
  assert.equal(untilGoal(w, 90_000), 270);
  assert.equal(elapsedOf(correctWatch(w, -5, 0), 0), 0);
});
test('Cardio: cómo se lee', () => {
  assert.equal(formatStopwatch(750), '12:30');
  assert.equal(formatStopwatch(5), '0:05');
  assert.equal(formatStopwatch(3725), '1:02:05');
  assert.deepEqual([cardioMinutes(0), cardioMinutes(10), cardioMinutes(1230)], [0, 1, 21]);
  assert.equal(cardioLine(20), '20 min de cardio');
  assert.equal(sessionLine(12, 1200), '12 series · 20 min de cardio');
  assert.equal(sessionLine(0, 1200), '20 min de cardio');
  assert.equal(sessionLine(1, 0), '1 serie');
});
test('Cardio: minutos por semana', () => {
  const monday = startOfWeek(new Date('2026-12-16T12:00:00'));
  const prev = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7);
  const at = (d: Date, h: number) => new Date(d.getTime() + h * 3600_000).toISOString();
  const s = [{ date: at(monday, 5), seconds: 1200 }, { date: at(monday, 30), seconds: 600 }, { date: at(monday, -1), seconds: 900 }, { date: '2020-01-01T00:00:00Z', seconds: 999 }];
  assert.deepEqual(minutesByWeek(s, [prev.getTime(), monday.getTime()]), [15, 30]);
});
test('Cardio: la rutina suma sus minutos al tiempo estimado', () => {
  assert.equal(estimateMinutes([{ sets: 1, restSeconds: 60, cardio: true, cardioMin: 30 }]), 30);
  assert.equal(estimateMinutes([{ sets: 1, restSeconds: 60, cardio: true, cardioMin: null }]), 20);
});
test('Videos: gana lo más cercano a la persona', () => {
  const v = (p: string) => ({ video_path: p, poster_path: null });
  const off = { video_path: null, poster_path: null, media_off: true };
  const all = { hidden: false, mine: v('m'), gym: v('g'), base: v('b'), gif: true };
  const see = (o: Partial<typeof all> | Record<string, unknown>) => resolveMedia({ ...all, ...o } as never);
  assert.deepEqual(see({ hidden: true }), { source: 'oculto', video: null });
  assert.deepEqual(see({}), { source: 'persona', video: { path: 'm', poster: null } });
  assert.equal(see({ mine: null }).source, 'gimnasio');
  assert.equal(see({ mine: null, gym: null }).source, 'base');
  assert.equal(see({ mine: null, gym: null, base: null }).source, 'gif');
  assert.equal(see({ mine: null, gym: null, base: null, gif: false }).source, 'nada');
  // "Sin video" también gana: no se cae al de más abajo.
  assert.equal(see({ mine: off }).source, 'nada');
  assert.equal(see({ mine: null, gym: off }).source, 'nada');
  assert.equal(see({ mine: null, gym: null, base: off }).source, 'nada');
  // Una fila del gimnasio sin video (solo cambió el nombre) deja ver el de abajo.
  assert.equal(see({ mine: null, gym: { video_path: null, poster_path: null } }).source, 'base');
});
test('Videos: cada archivo va a su carpeta de la nube', () => {
  assert.deepEqual(bucketOf('catalogo/0025/1-a.mp4'), { bucket: 'catalogo', key: '0025/1-a.mp4' });
  assert.deepEqual(bucketOf('gym/0025/1-a.mp4'), { bucket: 'gimnasio', key: 'gym/0025/1-a.mp4' });
});
test('Alimentación: las fechas son las de Bogotá', () => {
  assert.equal(bogotaDay(Date.parse('2026-12-31T04:59:00Z')), '2026-12-30', 'en Bogotá todavía es 30');
  assert.equal(bogotaDay(Date.parse('2026-12-31T05:00:00Z')), '2026-12-31');
  assert.deepEqual([addMonths('2026-01-31', 1), addMonths('2026-11-15', 3), addMonths('2028-01-31', 1)], ['2026-02-28', '2027-02-15', '2028-02-29']);
  assert.deepEqual([diffDays('2026-12-30', '2027-01-02'), mondayOf('2026-12-30'), mondayOf('2027-01-03')], [3, '2026-12-28', '2026-12-28']);
  assert.deepEqual([dayText('2026-01-15', '2026-03-01'), dayText('2027-01-15', '2026-03-01')], ['15 de enero', '15 de enero de 2027']);
});
test('Alimentación: vence sola, también sin señal', () => {
  const a = { active: true, until: '2026-12-30' };
  assert.equal(isActive(a, '2026-12-30'), true, 'el último día todavía cuenta');
  assert.equal(isActive(a, '2026-12-31'), false);
  assert.equal(isActive({ active: false, until: '2027-12-30' }, '2026-12-30'), false);
  assert.equal(isActive(null), false);
});
test('Alimentación: lo que se le avisa al entrenador', () => {
  const o: NutritionOverview = { user_id: 'x', until: '2027-02-01', active: true, consent: true, has_plan: true, goal: 'bajar', meals: 4, days7: 7, days21: 21, points7: 26, points21: 80, weights: [] };
  const on = (e: Partial<NutritionOverview>) => nutritionAlerts({ ...o, ...e }, '2026-12-30').map((a) => a.label);
  assert.deepEqual(on({}), []);
  assert.deepEqual(on({ until: '2027-01-02' }), ['Alimentación vence en 3 días']);
  assert.deepEqual([on({ until: '2026-12-30' }), on({ until: '2026-12-31' })], [['Alimentación vence hoy'], ['Alimentación vence mañana']]);
  assert.deepEqual(on({ until: '2026-12-20', points7: 0 }), ['Alimentación vencida']);
  assert.deepEqual(on({ points7: 11 }), ['Cumplió 39 % de las comidas']);
  assert.deepEqual(on({ points7: 0, days7: 2 }), [], 'muy pronto para regañar');
  assert.deepEqual([on({ consent: false }), on({ has_plan: false, meals: 0 })], [['Faltan sus datos de alimentación'], ['Falta su plan de alimentación']]);
  assert.deepEqual([compliance(null, 4, 7), compliance(5, 0, 7), compliance(40, 4, 7)], [null, null, 100]);
});
test('Alimentación: avisa cuando el peso no cuadra con lo que registra', () => {
  const hoy = '2026-12-30';
  const w = (...l: [number, number][]) => l.map(([ago, kg]) => ({ at: `${addDays(hoy, -ago)}T12:00:00Z`, kg }));
  assert.equal(weightTrend(w([10, 80], [0, 79]), hoy), null, 'diez días es muy poco');
  assert.equal(weightTrend(w([40, 80], [35, 80]), hoy), null, 'pesos viejos no dicen nada de hoy');
  const t = weightTrend(w([28, 81], [26, 80], [14, 78], [1, 80.2], [0, 80.4]), hoy)!;
  assert.deepEqual([t.from, Math.round(t.to * 10) / 10, t.days], [80.5, 80.3, 28], 'promedia los extremos');
  const o = { goal: 'bajar' as const, meals: 4, days21: 21, points21: 80, weights: w([28, 80.6], [14, 80.7], [0, 80.5]) };
  assert.equal(mismatch(o, hoy), 'el peso no baja hace 4 semanas');
  assert.equal(mismatch({ ...o, weights: w([21, 80], [0, 81]) }, hoy), 'el peso sube hace 3 semanas');
  assert.equal(mismatch({ ...o, weights: w([28, 82], [0, 80]) }, hoy), null, 'está bajando');
  assert.equal(mismatch({ ...o, points21: 60 }, hoy), null, 'si no cumple, ya se sabe por qué');
  assert.equal(mismatch({ ...o, days21: 15, points21: 60 }, hoy), null, 'todavía es pronto');
  assert.equal(mismatch({ ...o, weights: [] }, hoy), null);
  assert.deepEqual(
    [mismatch({ ...o, goal: 'subir' }, hoy), mismatch({ ...o, goal: 'subir', weights: w([28, 80], [0, 81]) }, hoy), mismatch({ ...o, goal: 'mantener' }, hoy), mismatch({ ...o, goal: 'mantener', weights: w([28, 80], [0, 82]) }, hoy), mismatch({ ...o, goal: 'recomponer' }, hoy)],
    ['el peso no sube hace 4 semanas', null, null, 'el peso sube hace 4 semanas', null],
  );
  const team: NutritionOverview = { ...o, user_id: 'x', until: '2027-02-01', active: true, consent: true, has_plan: true, days7: 7, points7: 26 };
  assert.deepEqual(nutritionAlerts(team, hoy), [{ label: 'Cumple casi todo, pero el peso no baja hace 4 semanas', tone: 'brasa' }]);
});
test('Alimentación: la foto se pide solo hoy y solo donde el entrenador dijo', () => {
  const req = { photo_mode: 'required' as const, photo_slots: ['almuerzo' as const] };
  assert.deepEqual([photoFor(req, 'almuerzo', true), photoFor(req, 'cena', true), photoFor(req, 'almuerzo', false)], ['required', 'optional', 'off']);
  assert.deepEqual([photoFor({ photo_mode: 'optional' }, 'cena', true), photoFor({}, 'cena', true)], ['optional', 'off']);
  assert.equal(photoTimes('2026-12-30T17:40:00Z', '2026-12-30T17:41:00Z').replace(/\s/g, ' '), 'Tomada a las 12:40 p. m.');
  assert.equal(photoTimes('2026-12-30T17:40:00Z', '2026-12-30T23:05:00Z').replace(/\s/g, ' '), 'Tomada a las 12:40 p. m. · llegó a las 6:05 p. m.');
  assert.equal(photoTimes('2026-12-30T17:40:00Z', '2027-01-02T13:00:00Z').replace(/\s/g, ' '), 'Tomada a las 12:40 p. m. · llegó el 2 de enero de 2027 a las 8:00 a. m.');
  assert.equal(photoTimes(null, null), '');
});
test('Alimentación: el domingo se pregunta cómo le fue, y hasta el martes si se le pasó', () => {
  // 2026-12-27 es domingo.
  const asks = (d: string) => checkinWeek(d, '2026-11-01');
  assert.deepEqual(['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'].map(asks), [null, '2026-12-21', '2026-12-21', '2026-12-21', null]);
  assert.deepEqual([checkinWeek('2026-12-27', '2026-12-26'), checkinWeek('2026-12-27', '2026-12-25')], [null, '2026-12-21'], 'recién empezando no se pregunta');
});
test('Alimentación: el entrenador ve cuánto cumple y qué pasó cada día', () => {
  const hoy = '2026-12-30';
  const food = [{ foods: [{ id: 'arroz-blanco', g: 100 }] }, { foods: [{ id: 'papa', g: 100 }] }];
  const meals: PlanMeal[] = [{ slot: 'cena', time: '20:00', options: food }, { slot: 'almuerzo', time: '12:30', options: food }];
  const plan = { meals, supplements: [{ id: 's1', name: 'Creatina' }], created_at: '2026-12-25T12:00:00Z' };
  const row = (date: string, slot: string, status: 'ok' | 'swap' | 'skip', option: number | null = null, foods: string | null = null) => ({ id: `${date}:${slot}`, date, slot, status, option, foods, kcal: 1, protein_g: 1, photo_path: null, taken_at: null, note: null });
  const logs = readLogs([
    row(hoy, 'almuerzo', 'ok', 0), row('2026-12-29', 'almuerzo', 'ok', 1), row('2026-12-29', 'cena', 'swap', null, '[{"id":"empanada","g":90}]'),
    row('2026-12-28', 'almuerzo', 'skip'), row('2026-12-28', 'algo', 'ok', 0, '{roto'), row('2026-12-20', 'cena', 'ok', 0),
  ]);
  assert.deepEqual([logs[2].foods, logs[4].foods], [[{ id: 'empanada', g: 90 }], []]);
  const days = [{ date: '2026-12-29', water_ml: 2500, supplements: '["s1","viejo"]' }, { date: hoy, water_ml: 9000, supplements: '["s1"]' }];
  const f = followUp(plan, '2026-12-01', logs, days, hoy);
  // Cinco días completos (25 al 29), dos comidas al día: 1 + 0,5 + 0 + 1 de 10.
  assert.deepEqual([f.start, f.days, f.pct7, f.pct28, f.water, f.supplements, f.days21, f.points21], ['2026-12-25', 5, 25, 25, 500, 20, 5, 2.5]);
  const nuevo = followUp(plan, hoy, logs, days, hoy);
  assert.deepEqual([nuevo.pct7, nuevo.water, nuevo.supplements], [null, null, null], 'el primer día todavía no hay nota');
  const list = coachDays(meals, logs, f.start, hoy, 28);
  assert.deepEqual(list.map((d) => d.date), [hoy, '2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25']);
  assert.deepEqual([list[0].rows.length, list[1].rows.map((r) => r.slot), list[1].kept, list[3].rows.map((r) => r.log)], [1, ['almuerzo', 'cena'], 2, [null, null]]);
  assert.deepEqual(list[2].rows.map((r) => [r.slot, !!r.meal, r.log?.status ?? null]), [['almuerzo', true, 'skip'], ['cena', true, null], ['algo', false, 'ok']]);
  const says = (d: number, r: number, you = false) => logText(list[d].rows[r].meal, list[d].rows[r].log!, (id) => ({ empanada: 'Empanada' })[id], you);
  assert.deepEqual([says(0, 0), says(1, 0), says(1, 1), says(2, 0), says(2, 0, true), says(1, 1, true)], ['Cumplió · opción A', 'Cumplió · opción B', 'Cambió: Empanada', 'No comió', 'No comiste', 'Cambiaste: Empanada']);
});
test('Alimentación: la calculadora da metas razonables para cada objetivo', () => {
  const leo = { kg: 80, cm: 176, age: 30, sex: 'm' as const, activity: 'ligera' as const };
  assert.equal(restingKcal(leo), 1755); // Mifflin-St Jeor: 10·80 + 6,25·176 − 5·30 + 5
  assert.equal(restingKcal({ kg: 60, cm: 165, age: 30, sex: 'f' }), 1320);
  const bajar = suggestGoals({ ...leo, goal: 'bajar' });
  assert.deepEqual([bajar.spend, bajar.kcal, bajar.protein_g], [2633, 2200, 160]);
  const kcal = (['bajar', 'recomponer', 'mantener', 'subir'] as const).map((goal) => suggestGoals({ ...leo, goal }).kcal);
  assert.deepEqual([...kcal].sort((a, b) => a - b), kcal, 'bajar < recomponer < mantener < subir');
  // Para cualquier cuerpo: nunca por debajo del reposo ni de 1.200, y con proteína, grasa y sumas sanas (sin avisos).
  for (const sex of ['m', 'f'] as const) for (const kg of [42, 55, 70, 95, 140]) for (const cm of [145, 165, 195]) for (const age of [16, 35, 70]) for (const goal of ['bajar', 'subir', 'mantener', 'recomponer'] as const) for (const activity of ['poca', 'alta'] as const) {
    const g = suggestGoals({ kg, cm, age, sex, goal, activity });
    const w = goalWarnings(g, { kg, resting: g.resting - 25 }); // 25: por el redondeo a 50
    assert.deepEqual([w.warnings, w.needsReason], [[], false], JSON.stringify({ sex, kg, cm, age, goal, activity, g }));
  }
});
test('Alimentación: lo que hay que confirmar antes de guardar', () => {
  const g = { kcal: 1000, protein_g: 250, carbs_g: 0, fat_g: 30 };
  const w = goalWarnings(g, { kg: 80, resting: 1755 });
  assert.equal(w.needsReason, true);
  assert.equal(w.warnings.length, 4, w.warnings.join(' | '));
  assert.deepEqual(goalWarnings({ kcal: 2000, protein_g: 130, carbs_g: 235, fat_g: 60 }, {}), { needsReason: false, warnings: [] });
});
test('Alimentación: al mover una meta los carbohidratos cuadran el resto', () => {
  const g = { kcal: 2000, protein_g: 130, carbs_g: 235, fat_g: 60 };
  for (const [k, v] of [['kcal', 2300], ['protein_g', 160], ['fat_g', 80], ['carbs_g', 300]] as const) {
    const n = changeGoal(g, k, v);
    assert.equal(n[k], v);
    assert.ok(Math.abs(kcalOf(n) - n.kcal) <= 4, `${k}: ${kcalOf(n)} y ${n.kcal}`);
  }
  assert.equal(changeGoal(g, 'fat_g', 400).carbs_g, 0, 'nunca negativos');
  assert.deepEqual([suggestRest(g).kcal, suggestRest(g).protein_g], [1800, 130]);
});
test('Alimentos: la base está completa y cada dato cuadra', () => {
  assert.ok(FOODS.length >= 250, `${FOODS.length} alimentos`);
  assert.equal(new Set(FOODS.map((f) => f.id)).size, FOODS.length, 'sin repetidos');
  assert.equal(new Set(FOODS.map((f) => f.name)).size, FOODS.length, 'sin nombres repetidos');
  for (const f of FOODS) {
    assert.ok(/^[a-z0-9-]{1,60}$/.test(f.id), f.id);
    assert.ok(f.measures.length && f.measures.every((m) => m.g > 0 && m.g <= 1000 && m.u.length <= 30), `${f.name}: medida casera`);
    assert.ok([f.kcal, f.protein, f.carbs, f.fat, f.fiber].every((n) => Number.isFinite(n) && n >= 0) && f.kcal <= 900 && f.protein + f.carbs + f.fat <= 101, `${f.name}: valores`);
    // Las calorías salen de lo que trae. Con margen por la fibra, el alcohol y el redondeo.
    const k = 4 * f.protein + 4 * f.carbs + 9 * f.fat;
    const alcohol = /cerveza|vino|aguardiente|ron|whisky|tequila/i.test(f.name);
    assert.ok(alcohol || Math.abs(k - f.kcal) <= Math.max(25, f.kcal * 0.25) + 2 * f.fiber, `${f.name}: dice ${f.kcal} y suma ${Math.round(k)}`);
  }
});
test('Alimentos: se busca sin tildes, y los del gimnasio salen primero', () => {
  assert.equal(searchFoods('platano', null)[0].name.toLowerCase().startsWith('plátano'), true);
  assert.ok(searchFoods('arroz blanco', null).some((f) => f.id === 'arroz-blanco'));
  assert.ok(searchFoods('', 'Granos').every((f) => f.group === 'Granos'));
  assert.deepEqual(searchFoods('xyzw', null), []);
  const own = { food_id: 'f-1', name: 'Arepa de la casa', grp: 'Panes y arepas', kcal: 210, protein: 5, carbs: 42, fat: 2, fiber: 0, measure: 'arepa', measure_g: 90, hidden: false };
  setGymFoods([own]);
  assert.equal(searchFoods('arepa', null)[0].id, 'f-1');
  setGymFoods([{ ...own, hidden: true }]);
  assert.ok(!searchFoods('arepa', null).some((f) => f.id === 'f-1'));
  assert.equal(getFood('f-1')?.name, 'Arepa de la casa', 'los planes viejos lo siguen mostrando');
  setGymFoods([]);
});
test('Alimentos: porciones en medidas de la casa', () => {
  assert.deepEqual([measureText(1, 'taza'), measureText(0.5, 'taza'), measureText(1.5, 'cucharada'), measureText(2, 'huevo'), measureText(3, 'porción'), measureText(2, 'arepa mediana')],
    ['1 taza', '½ taza', '1½ cucharadas', '2 huevos', '3 porciones', '2 arepas mediana'].map((x) => x.replace('arepas mediana', 'arepas medianas')));
  const huevo = getFood('huevo')!;
  const p = defaultPortion(huevo);
  assert.deepEqual(p, { id: 'huevo', g: 50, q: 1, u: 'huevo' });
  assert.equal(portionText(bumpPortion(p, 1, huevo)), '1½ huevos · 75 g');
  let x = p;
  for (let i = 0; i < 6; i++) x = bumpPortion(x, -1, huevo);
  assert.equal(x.q, 0.25, 'nunca llega a cero');
  assert.deepEqual([bumpPortion({ id: 'x', g: 100 }, 1, undefined).g, bumpPortion({ id: 'x', g: 10 }, -1, undefined).g, bumpPortion({ id: 'x', g: 5 }, 1, undefined).g], [110, 5, 20]);
  assert.deepEqual(inMeasure({ id: 'huevo', g: 110 }, 'huevo', huevo), { id: 'huevo', g: 113, q: 2.25, u: 'huevo' });
  assert.deepEqual(inMeasure(p, null, huevo), { id: 'huevo', g: 50 });
});
test('Alimentación: los totales del plan, y si las opciones dan parecido', () => {
  const meals = DEMO_PLAN.meals as PlanMeal[];
  const t = dayTotals(meals, getFood);
  assert.deepEqual([fitOf(t.kcal, DEMO_PLAN.kcal), fitOf(t.protein, DEMO_PLAN.protein_g), fitOf(t.carbs, DEMO_PLAN.carbs_g), fitOf(t.fat, DEMO_PLAN.fat_g)], ['bien', 'bien', 'bien', 'bien']);
  assert.deepEqual([fitOf(108, 100), fitOf(84, 100), fitOf(0, 0)], ['casi', 'lejos', 'bien']);
  for (const m of meals) assert.deepEqual(unevenOptions(m, getFood), [], m.slot);
  assert.deepEqual(unevenOptions({ slot: 'cena', options: [{ foods: [{ id: 'arroz-blanco', g: 300 }] }, { foods: [{ id: 'arroz-blanco', g: 100 }] }, { foods: [] }] }, getFood), [1]);
  assert.equal(dayTotals([{ slot: 'cena', options: [{ foods: [{ id: 'ya-no-existe', g: 300 }] }] }], getFood).kcal, 0);
});
test('Alimentación: el plan nuevo ya viene con metas, y se manda sin lo vacío', () => {
  const body = { kg: 80, cm: 176, age: 30, sex: 'm' as const, activity: 'ligera' as const };
  const d = newDraft(body, 'bajar');
  assert.equal(d.kcal, suggestFor(body, 'bajar')!.kcal);
  assert.equal(suggestFor({ ...body, kg: null }, 'bajar'), null, 'sin peso no se inventa');
  assert.ok(newDraft(null, 'bajar').kcal >= 1200);
  assert.deepEqual(readyDraft(d).meals, []);
  const ready = readyDraft({ ...d, meals: [{ slot: 'cena', time: '20:00', options: [{ foods: [] }, { foods: [{ id: 'huevo', g: 50 }] }] }, { slot: 'desayuno', time: '07:00', options: [{ foods: [{ id: 'huevo', g: 50 }] }] }] });
  assert.deepEqual([ready.name, ready.meals.map((m) => [m.slot, m.options.length])], ['Bajar grasa · 2.200', [['desayuno', 1], ['cena', 1]]]);
  assert.deepEqual(sortMeals([{ slot: 'cena', options: [] }, { slot: 'post', time: '21:00', options: [] }, { slot: 'algo', options: [] }]).map((m) => m.slot), ['algo', 'cena', 'post']);
  assert.deepEqual([timeText('07:05'), timeText('00:30'), timeText('12:00'), timeText('19:45')], ['7:05 a. m.', '12:30 a. m.', '12:00 p. m.', '7:45 p. m.']);
});
const PLAN_MEALS = DEMO_PLAN.meals as PlanMeal[];
const meal = (date: string, slot: MealLog['slot'], status: MealLog['status'], extra: Partial<MealLog> = {}): MealLog =>
  ({ id: `${date}:${slot}`, date, slot, status, option: status === 'ok' ? 0 : null, foods: [], kcal: 500, protein_g: 40, photo_path: null, taken_at: null, note: null, ...extra });
test('Día de comidas: qué cuenta y cuándo el día está cumplido', () => {
  assert.deepEqual([pointsOf({ status: 'ok', option: 0 }), pointsOf({ status: 'swap', option: 1 }), pointsOf({ status: 'swap', option: null }), pointsOf({ status: 'skip', option: null })], [1, 1, 0.5, 0]);
  const d = '2026-12-30';
  const tres = [meal(d, 'desayuno', 'ok'), meal(d, 'almuerzo', 'ok'), meal(d, 'algo', 'ok')];
  let p = dayProgress(PLAN_MEALS, tres);
  assert.deepEqual([p.kept, p.total, p.kcal, p.protein, p.complete, p.good], [3, 4, 1500, 120, false, true], '3 de 4 ya es un buen día');
  p = dayProgress(PLAN_MEALS, [...tres, meal(d, 'cena', 'skip', { kcal: 900 })]);
  assert.deepEqual([p.complete, p.good, p.kept, p.kcal], [true, true, 3, 1500], 'lo que no comió no suma');
  p = dayProgress(PLAN_MEALS, [meal(d, 'desayuno', 'swap'), meal(d, 'almuerzo', 'swap'), meal(d, 'algo', 'ok'), meal(d, 'cena', 'swap')]);
  assert.deepEqual([p.points, p.good, p.complete], [2.5, false, true]);
  p = dayProgress(PLAN_MEALS, [meal(d, 'post', 'ok')]);
  assert.deepEqual([p.logged, p.kcal], [0, 500], 'una comida que ya no está en el plan suma calorías, pero no cumple nada');
  assert.equal(dayProgress([], []).good, false);
});
test('Día de comidas: cuál va abierta según la hora', () => {
  const at = (h: number, m = 0) => h * 60 + m;
  const d = '2026-12-30';
  assert.equal(currentMeal(PLAN_MEALS, [], at(5)), 'desayuno');
  assert.equal(currentMeal(PLAN_MEALS, [], at(12)), 'almuerzo', 'ya casi es la hora: esa, aunque falte el desayuno');
  assert.equal(currentMeal(PLAN_MEALS, [meal(d, 'almuerzo', 'ok')], at(13)), 'desayuno', 'después, la que quedó atrás');
  assert.equal(currentMeal(PLAN_MEALS, [meal(d, 'desayuno', 'ok'), meal(d, 'almuerzo', 'ok')], at(13)), 'algo');
  assert.equal(currentMeal(PLAN_MEALS, [meal(d, 'desayuno', 'ok')], null), 'almuerzo', 'en un día pasado, en orden');
  assert.equal(currentMeal(PLAN_MEALS, PLAN_MEALS.map((m) => meal(d, m.slot, 'ok')), at(13)), null);
  assert.equal(bogotaMinutes(Date.parse('2026-12-31T01:30:00Z')), at(20, 30));
});
test('Racha de proteína: hoy suma si ya llegó y no rompe si falta', () => {
  const hoy = '2026-12-30';
  assert.equal(proteinStreak({ '2026-12-29': 150, '2026-12-28': 149, '2026-12-26': 200 }, 165, hoy), 2, 'con el 90 % cuenta; el 27 la cortó');
  assert.equal(proteinStreak({ '2026-12-30': 170, '2026-12-29': 150 }, 165, hoy), 2);
  assert.equal(proteinStreak({ '2026-12-30': 60 }, 165, hoy), 0);
  assert.equal(proteinStreak({}, 0, hoy), 0);
});
test('Semana de comidas: de lunes a domingo', () => {
  const full = (d: string) => PLAN_MEALS.map((m) => meal(d, m.slot, 'ok'));
  const w = weekOf(PLAN_MEALS, [...full('2026-12-28'), meal('2026-12-29', 'cena', 'ok'), ...full('2026-12-27')], '2026-12-30');
  assert.deepEqual(w.map((d) => d.date.slice(8)), ['28', '29', '30', '31', '01', '02', '03']);
  assert.deepEqual(w.map((d) => (d.future ? 'x' : d.good ? 'sí' : d.logged ? 'algo' : 'no')), ['sí', 'algo', 'no', 'x', 'x', 'x', 'x']);
});
test('Metas del día sin entreno, y lo que se guarda al registrar', () => {
  const plan = DEMO_PLAN as never as Parameters<typeof goalsFor>[0];
  assert.deepEqual([goalsFor(plan, true).kcal, goalsFor(plan, false).kcal, goalsFor({ ...plan, rest_day: null }, false).kcal], [2200, 2000, 2200]);
  const almuerzo = PLAN_MEALS[1];
  const s = snapshot(almuerzo.options[0].foods, getFood);
  assert.deepEqual([s.kcal, s.protein_g, s.foods.length], [797, 71, 5]);
  assert.deepEqual([matchOption(almuerzo, almuerzo.options[1].foods), matchOption(almuerzo, almuerzo.options[0].foods.slice(1)), matchOption(undefined, [])], [1, null, null]);
  assert.deepEqual(newFoods(almuerzo, { foods: [...almuerzo.options[0].foods.slice(0, 2), { id: 'empanada', g: 90 }] }).map((f) => f.id), ['empanada']);
  assert.equal(newFoods(almuerzo, { foods: almuerzo.options[0].foods.slice(0, 2) }).length, 2);
  const muchos = Array.from({ length: 15 }, (_, i) => ({ id: `f-${'x'.repeat(36)}${i}`, g: 100, q: 1.5, u: 'cucharadas de sopa' }));
  assert.ok(foodsJson(muchos).length <= 950 && JSON.parse(foodsJson(muchos)).length >= 12, 'cabe en lo que acepta el servidor y sigue siendo JSON');
});
test('Lista de mercado: cantidades de 7 días, como se compran', () => {
  const groups = [...new Set(FOODS.map((f) => f.group))];
  const list = marketList(PLAN_MEALS, getFood, groups, { vary: true });
  const it = (id: string, l = list) => l.flatMap((g) => g.items).find((i) => i.id === id);
  assert.deepEqual([it('huevo')?.name, it('huevo')?.amount], ['Huevo', '12 huevos · 600 g'], 'la opción A cae 4 de los 7 días');
  assert.deepEqual([it('arroz-blanco')?.name, it('arroz-blanco')?.amount], ['Arroz blanco', '250 g en seco'], '4 tazas cocidas salen de unos 230 g secos');
  assert.equal(it('pechuga')?.amount, '1 kg en crudo');
  assert.equal(it('leche-deslactosada')?.amount, '750 ml');
  assert.equal(it('manzana')?.amount.startsWith('7 manzanas'), true);
  const soloA = marketList(PLAN_MEALS, getFood, groups, { vary: false });
  assert.equal(it('avena', soloA), undefined);
  assert.equal(it('huevo', soloA)?.amount, '21 huevos · 1,1 kg');
  assert.deepEqual(list.map((g) => g.group), groups.filter((g) => list.some((x) => x.group === g)), 'en el orden de siempre');
  const text = marketText(list, new Set(['huevo']));
  assert.ok(text.includes('*Frutas*') && !text.includes('Huevo'), 'lo que ya se tachó no va');
  assert.deepEqual([weightText(42), weightText(230), weightText(980), weightText(1240), weightText(960, true)], ['50 g', '250 g', '1 kg', '1,2 kg', '1 litro']);
  assert.deepEqual(marketList([], getFood, groups, { vary: true }), []);
});
test('Avisos de comidas: solo lo que falta, y nunca después de vencerse', () => {
  const now = Date.parse('2026-12-30T17:00:00Z'); // mediodía en Colombia
  const r = mealReminders({ meals: PLAN_MEALS }, [{ date: '2026-12-30', slot: 'almuerzo' }], '2026-12-31', getFood, now, '2026-12-30');
  assert.deepEqual(r.map((x) => [new Date(x.at).toISOString().slice(5, 16), x.title]), [
    ['12-30T21:00', 'Hora del algo'], ['12-31T01:00', 'Hora de la cena'],
    ['12-31T11:15', 'Hora del desayuno'], ['12-31T17:30', 'Hora del almuerzo'], ['12-31T21:00', 'Hora del algo'], ['01-01T01:00', 'Hora de la cena'],
  ]);
  assert.equal(r[0].body, 'Yogur griego natural, Manzana, Almendras');
  assert.ok(mealReminders({ meals: PLAN_MEALS }, [], '2027-12-31', getFood, now, '2026-12-30', 30).length <= 40);
});
test('Alimentación: avisa si un alimento puede chocar con una alergia', () => {
  const food = (name: string, group: string) => ({ name, group }) as Food;
  assert.equal(mayBeAllergen('Maní', food('Crema de maní', 'Frutos secos y semillas')), true);
  assert.equal(mayBeAllergen('mariscos', food('Camarones', 'Pescados y mariscos')), true);
  assert.equal(mayBeAllergen('soy alérgica a la lactosa', food('Queso campesino', 'Lácteos y quesos')), true);
  assert.equal(mayBeAllergen('Mariscos', food('Pechuga de pollo', 'Carnes y pollo')), false);
  assert.equal(mayBeAllergen('ninguna', food('Huevo', 'Huevos')), false);
  assert.equal(mayBeAllergen(null, food('Huevo', 'Huevos')), false);
  assert.deepEqual(allergenWarnings(DEMO_PLAN.meals as PlanMeal[], 'Maní', getFood), [{ slot: 'desayuno', names: ['Maní'] }]);
  assert.deepEqual(allergenWarnings(DEMO_PLAN.meals as PlanMeal[], 'Mariscos', getFood), [], 'el atún no es marisco');
  assert.equal(mayBeAllergen('pescado', getFood('atun-agua')!), true);
});

console.log(`\n${passed} pruebas pasaron`);
