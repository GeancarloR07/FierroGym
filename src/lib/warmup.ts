// Series de aproximación: cuántas sugerir, con qué peso y cuántas reps.
// Todo es puro (sin base de datos) para poder probarlo sin teléfono.
import { solvePlates, type GymConfig } from './plates';
import type { ExerciseKind } from './rest';
import { formatNumber, fromKg, toKg, weightStep, type Unit } from './units';

/** auto = la app sugiere · manual = solo las que agregue el usuario · off = nunca. */
export type WarmupMode = 'auto' | 'manual' | 'off';
export const WARMUP_MODES: WarmupMode[] = ['auto', 'manual', 'off'];

export function parseWarmupMode(v: unknown): WarmupMode | null {
  return WARMUP_MODES.includes(v as WarmupMode) ? (v as WarmupMode) : null;
}

/** Lo que fijó el entrenador en el ejercicio gana sobre el ajuste del usuario. */
export function resolveWarmupMode(exercise: WarmupMode | null | undefined, setting: WarmupMode): WarmupMode {
  return exercise ?? setting;
}

export type Warmup = { kg: number; reps: number };

type Load = {
  equipment: string;
  /** Se carga con barra y discos. */
  barbell: boolean;
  /** Barra y discos del gimnasio. */
  gym: GymConfig;
  /** Unidad en la que registra el usuario. */
  unit: Unit;
};

const EPS = 1e-6;
/** Menos de esto no necesita aproximación. */
const MIN_WORK_KG = 10;
// Con el propio cuerpo, un % del lastre no es una aproximación; y en los asistidos menos peso es MÁS difícil.
const BODYWEIGHT = ['Peso corporal', 'Con lastre', 'Asistido'];

// El catálogo da un solo músculo por ejercicio (la sentadilla es "Glúteos"), pero estos se calientan juntos.
const SAME_GROUP: Record<string, string> = { Cuádriceps: 'Glúteos', Dorsales: 'Espalda alta' };
export function muscleGroup(target: string): string {
  return SAME_GROUP[target] ?? target;
}

type DayExercise = { target: string; kind: ExerciseKind; started: boolean };

/**
 * ¿Es el primer ejercicio de su músculo en el entreno? Ya se calentó si otro ejercicio del mismo
 * músculo va antes en la lista, o si ya se le hizo alguna serie de trabajo.
 */
export function firstForMuscle(day: DayExercise[], index: number): boolean {
  const me = muscleGroup(day[index].target);
  if (!me) return true;
  return !day.some((o, i) => i !== index && o.kind !== 'cardio' && muscleGroup(o.target) === me && (i < index || o.started));
}

/** El peso más cercano que se puede armar (si empata, el más liviano). */
function roundLoad(kg: number, { barbell, equipment, gym, unit }: Load): number {
  if (barbell) {
    const r = solvePlates(kg, gym);
    if (r.kind === 'below-bar') return toKg(gym.bar, gym.unit);
    if (r.kind !== 'closest') return toKg(r.load.total, gym.unit);
    const options = [r.below, r.above].filter((l) => l != null).map((l) => toKg(l.total, gym.unit));
    return options.reduce((best, o) => (Math.abs(o - kg) < Math.abs(best - kg) - EPS ? o : best));
  }
  const step = equipment === 'Mancuernas' ? (unit === 'kg' ? 2 : 5) : weightStep(unit);
  return toKg(Math.ceil(fromKg(kg, unit) / step - 0.5 - EPS) * step, unit);
}

/**
 * Series de aproximación que sugiere la app: NUNCA más de 2, y muchas veces 1 o ninguna.
 * Más de 2 solo si el usuario las agrega a mano.
 */
export function suggestWarmups(
  o: Load & { workKg: number | null; kind: ExerciseKind; firstForMuscle: boolean },
): Warmup[] {
  const { workKg, kind, barbell, gym, unit } = o;
  if (workKg == null || workKg < MIN_WORK_KG || kind === 'cardio' || BODYWEIGHT.includes(o.equipment)) return [];
  const barKg = toKg(gym.bar, gym.unit);
  if (barbell && workKg <= barKg + EPS) return [];

  const heavy = workKg >= (unit === 'kg' ? 60 : toKg(135, 'lb')) - EPS;
  let plan: { pct: number; reps: number }[];
  if (kind === 'iso') plan = o.firstForMuscle ? [{ pct: 0.5, reps: 10 }] : [];
  else if (!heavy) plan = [{ pct: 0.5, reps: 8 }];
  else if (!o.firstForMuscle) plan = [{ pct: 0.7, reps: 3 }];
  else plan = [{ pct: 0.5, reps: 8 }, { pct: 0.75, reps: 3 }];

  const out: Warmup[] = [];
  for (const { pct, reps } of plan) {
    const belowBar = barbell && workKg * pct < barKg - EPS;
    const kg = belowBar ? barKg : roundLoad(workKg * pct, o);
    const last = out.at(-1)?.kg ?? 0;
    // Fuera las repetidas y las que ya son casi el peso de trabajo.
    if (kg <= last + EPS || kg >= workKg * 0.9 - EPS) continue;
    out.push({ kg, reps: belowBar ? 10 : reps });
  }
  return out;
}

/** Lo que propone cada "+ Aproximación": a mitad de camino entre la última aproximación y el peso de trabajo. */
export function nextWarmup(o: Load & { workKg: number | null; lastKg: number | null }): { kg: number | null; reps: number } {
  const { workKg, lastKg } = o;
  const reps = lastKg == null ? 8 : 3;
  if (o.equipment === 'Peso corporal') return { kg: null, reps };
  if (workKg == null || o.equipment === 'Asistido') return { kg: lastKg ?? workKg, reps };
  const kg = roundLoad(((lastKg ?? 0) + workKg) / 2, o);
  if (kg > (lastKg ?? 0) + EPS && kg < workKg - EPS) return { kg, reps };
  return { kg: lastKg ?? Math.min(kg || workKg, workKg), reps };
}

/** "2 · 50 → 75 kg" · "1 de 2 · 50 → 75 kg" cuando ya empezó. */
export function warmupSummary(sets: { weightKg: number | null; done: boolean }[], unit: Unit): string {
  const done = sets.filter((s) => s.done).length;
  const kgs = sets.filter((s) => s.weightKg != null).map((s) => formatNumber(fromKg(s.weightKg!, unit), 2));
  const count = done ? `${done} de ${sets.length}` : String(sets.length);
  return kgs.length ? `${count} · ${kgs.join(' → ')} ${unit}` : count;
}
