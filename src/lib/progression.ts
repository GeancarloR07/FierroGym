// Lógica de progreso: 1RM estimado, récords, doble progresión y estancamiento.
// Todo es puro (sin base de datos) para poder probarlo sin teléfono.
import type { PrevSet, SetType } from './prefill';
import { formatClock } from './rest';
import { toKg, weightStep, type Unit } from './units';

/** 1RM estimado con la fórmula de Epley. Con 1 rep, es el mismo peso. */
export function e1rm(weightKg: number | null, reps: number | null): number {
  if (!weightKg || !reps || reps < 1) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

const WORKING: SetType[] = ['normal', 'failure', 'drop'];
export const isWorking = (t: SetType) => WORKING.includes(t);

export type SessionSet = { type: SetType; weightKg: number | null; reps: number | null };
export type Session = { workoutId: string; date: string; sets: SessionSet[] };

export function bestOf(sets: SessionSet[]): { e1rm: number; weightKg: number; reps: number } | null {
  let best: { e1rm: number; weightKg: number; reps: number } | null = null;
  for (const s of sets) {
    if (!isWorking(s.type) || s.type === 'drop') continue; // un drop no cuenta para récord
    const v = e1rm(s.weightKg, s.reps);
    if (v > 0 && (!best || v > best.e1rm)) best = { e1rm: v, weightKg: s.weightKg!, reps: s.reps! };
  }
  return best;
}

export type PersonalRecord = { workoutId: string; date: string; e1rm: number; weightKg: number; reps: number };

/**
 * Récords de un ejercicio en orden: una sesión es récord si su mejor 1RM estimado
 * supera a todas las anteriores. La primera sesión no cuenta (no hay contra qué comparar).
 */
export function recordsOf(sessions: Session[]): PersonalRecord[] {
  const out: PersonalRecord[] = [];
  let top = 0;
  sessions.forEach((s, i) => {
    const b = bestOf(s.sets);
    if (!b) return;
    if (i > 0 && top > 0 && b.e1rm > top + 1e-6) out.push({ workoutId: s.workoutId, date: s.date, ...b });
    top = Math.max(top, b.e1rm);
  });
  return out;
}

export type Suggestion =
  | { kind: 'up-weight'; weightKg: number; repMin: number; text: string; bodyweight?: boolean }
  | { kind: 'deload'; weightKg: number; text: string }
  | { kind: 'reps'; targets: number[]; text: string }
  | null;

export type Progression = 'double' | 'none';

/** Incremento por defecto: 2,5 kg o 5 lb (según la unidad con la que registras). */
export function defaultIncrementKg(unit: Unit): number {
  return toKg(weightStep(unit), unit);
}

/** Opciones de incremento que se ofrecen, en la unidad del usuario. */
export const INCREMENT_OPTIONS: Record<Unit, number[]> = { kg: [1, 1.25, 2, 2.5, 5], lb: [2.5, 5, 10] };

/**
 * Doble progresión:
 * - Si la vez pasada TODAS las series de trabajo llegaron al tope del rango → hoy sube el peso
 *   (en el incremento del ejercicio: 2,5 kg / 5 lb por defecto) y vuelve al mínimo del rango.
 * - Si todavía no → meta de hoy: una rep más por serie, sin pasarse del tope.
 * - Con peso corporal (dominadas, fondos): primero reps; al llegar al tope, agrega lastre.
 */
export function doubleProgression(
  prev: PrevSet[],
  repMin: number | null,
  repMax: number | null,
  unit: Unit,
  opts: { incrementKg?: number | null; progression?: Progression } = {},
): Suggestion {
  if (!repMin || !repMax || opts.progression === 'none') return null;
  const work = prev.filter((s) => s.type === 'normal' || s.type === 'failure');
  if (work.length === 0 || work.some((s) => s.reps == null)) return null;
  const inc = opts.incrementKg && opts.incrementKg > 0 ? opts.incrementKg : defaultIncrementKg(unit);
  const top = Math.max(0, ...work.map((s) => s.weightKg ?? 0));
  const bodyweight = top <= 0;

  if (work.every((s) => (s.reps ?? 0) >= repMax)) {
    return bodyweight
      ? { kind: 'up-weight', weightKg: inc, repMin, bodyweight: true, text: `Llegaste a ${repMax} reps en todas: agrega peso extra` }
      : { kind: 'up-weight', weightKg: top + inc, repMin, text: `Llegaste a ${repMax} reps en todas: hoy sube el peso` };
  }
  const targets = work.map((s) => Math.min(repMax, Math.max(repMin, (s.reps ?? 0) + 1)));
  return { kind: 'reps', targets, text: `Meta de hoy: ${targets.join(' · ')} reps` };
}

/** Rango de reps por defecto para un ejercicio agregado sin rutina. */
export function defaultRange(kind: 'comp' | 'iso' | 'cardio'): { min: number; max: number } | null {
  if (kind === 'cardio') return null;
  return kind === 'comp' ? { min: 6, max: 10 } : { min: 10, max: 15 };
}

/**
 * Estancamiento: 3 sesiones seguidas sin superar el mejor 1RM anterior (y al menos 5 sesiones).
 * Sugiere una semana de descarga al 90 %.
 */
export type Deload = Extract<NonNullable<Suggestion>, { kind: 'deload' }>;

export function stagnation(sessions: Session[], unit: Unit): Deload | null {
  const bests = sessions.map((s) => bestOf(s.sets)?.e1rm ?? 0).filter((v) => v > 0);
  if (bests.length < 5) return null;
  const before = Math.max(...bests.slice(0, -3));
  const recent = Math.max(...bests.slice(-3));
  if (recent > before + 1e-6) return null;
  const lastTop = Math.max(...(sessions.at(-1)?.sets ?? []).filter((s) => isWorking(s.type)).map((s) => s.weightKg ?? 0));
  if (lastTop <= 0) return null;
  const step = toKg(weightStep(unit), unit);
  const deload = Math.max(step, Math.round((lastTop * 0.9) / step) * step);
  return { kind: 'deload', weightKg: deload, text: 'Llevas 3 sesiones sin mejorar. Haz una semana de descarga al 90 % y vuelve con todo' };
}

/** Media móvil simple de los últimos `n` valores (para el peso corporal). */
export function movingAverage(values: number[], n = 7): number[] {
  return values.map((_, i) => {
    const slice = values.slice(Math.max(0, i - n + 1), i + 1);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}

/** Lunes 00:00 de la semana de `d` (la semana empieza el lunes). */
export function startOfWeek(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  return x;
}

/** Cuánto subió (o bajó) entre el primer y el último día, y en cuántas semanas. Con un solo día no hay cambio que contar. */
export function gainOf(points: { date: string; kg: number }[]): { deltaKg: number; weeks: number } | null {
  if (points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const days = (new Date(last.date).getTime() - new Date(first.date).getTime()) / 86400000;
  return { deltaKg: last.kg - first.kg, weeks: Math.max(1, Math.round(days / 7)) };
}

/** Un ejercicio de la rutina en una frase: "3 series de 8 a 10 · descanso 2:00". */
export function routineLine(item: { sets: number; repMin: number; repMax: number }, restSeconds: number): string {
  const reps = item.repMin === item.repMax ? String(item.repMin) : `${item.repMin} a ${item.repMax}`;
  return `${item.sets} ${item.sets === 1 ? 'serie' : 'series'} de ${reps} · descanso ${formatClock(restSeconds)}`;
}

/** Duración estimada de una rutina: cada serie ~40 s de trabajo + su descanso; el cardio, sus minutos (20 si no tiene meta). */
export function estimateMinutes(items: { sets: number; restSeconds: number; cardio?: boolean; cardioMin?: number | null }[]): number {
  const seconds = items.reduce((t, it) => t + (it.cardio ? (it.cardioMin ?? 20) * 60 : it.sets * (40 + it.restSeconds)), 0);
  return Math.round(seconds / 60 / 5) * 5;
}
