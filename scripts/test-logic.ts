// Pruebas de la lógica pura (sin teléfono): npx tsx scripts/test-logic.ts
import assert from 'node:assert/strict';

import { DEFAULT_GYM, solvePlates, type GymConfig } from '../src/lib/plates';
import { buildSets, previousFor, volumeKg, type PrevSet } from '../src/lib/prefill';
import { formatClock, formatDuration, recommendedRest, resolveRest } from '../src/lib/rest';
import { formatNumber, fromKg, parseNumber, toKg } from '../src/lib/units';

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
test('Con historial: copia calentamiento y rellena hasta las series de la rutina', () => {
  const s = buildSets(prev, 3);
  assert.equal(s.length, 4);
  assert.equal(s[0].type, 'warmup');
  assert.deepEqual(s.slice(1).map((x) => x.reps), [8, 7, 7]);
});
test('Con historial y menos series en la rutina: recorta', () => {
  assert.equal(buildSets(prev, 1).length, 2);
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
import { bestOf, defaultRange, doubleProgression, e1rm, estimateMinutes, movingAverage, recordsOf, stagnation, startOfWeek } from '../src/lib/progression';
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

console.log(`\n${passed} pruebas pasaron`);
