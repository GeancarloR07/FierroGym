import { type Unit, toKg, fromKg } from './units';

export type PlateStock = { weight: number; pairs: number };

export type GymConfig = {
  unit: Unit; // unidad en la que están marcados los discos y la barra del gimnasio
  bar: number;
  plates: PlateStock[];
};

export const DEFAULT_GYM: Record<Unit, GymConfig> = {
  kg: {
    unit: 'kg',
    bar: 20,
    plates: [
      { weight: 25, pairs: 4 },
      { weight: 20, pairs: 4 },
      { weight: 15, pairs: 2 },
      { weight: 10, pairs: 4 },
      { weight: 5, pairs: 4 },
      { weight: 2.5, pairs: 4 },
      { weight: 1.25, pairs: 2 },
    ],
  },
  lb: {
    unit: 'lb',
    bar: 45,
    plates: [
      { weight: 45, pairs: 4 },
      { weight: 35, pairs: 2 },
      { weight: 25, pairs: 4 },
      { weight: 10, pairs: 4 },
      { weight: 5, pairs: 4 },
      { weight: 2.5, pairs: 2 },
    ],
  },
};

export type PlateLoad = {
  /** Discos de UN lado, de mayor a menor, en la unidad del gimnasio. */
  perSide: number[];
  /** Total que queda en la barra, en la unidad del gimnasio. */
  total: number;
  exact: boolean;
};

export type PlateResult =
  | { kind: 'empty-bar'; load: PlateLoad }
  | { kind: 'below-bar'; bar: number }
  | { kind: 'ok'; load: PlateLoad }
  | { kind: 'closest'; below: PlateLoad | null; above: PlateLoad | null };

const SCALE = 100; // trabajamos en centésimas para evitar errores de coma flotante

/**
 * Calcula qué discos poner a cada lado para llegar a `targetKg`.
 * Respeta cuántos pares hay de cada disco. Si el peso exacto no se puede armar,
 * devuelve la opción posible más cercana por debajo y por encima.
 */
export function solvePlates(targetKg: number, gym: GymConfig): PlateResult {
  const target = fromKg(targetKg, gym.unit);
  const bar = gym.bar;
  if (target < bar - 1e-6) return { kind: 'below-bar', bar };

  const perSideTarget = Math.round(((target - bar) / 2) * SCALE);
  if (perSideTarget === 0) {
    return { kind: 'empty-bar', load: { perSide: [], total: bar, exact: true } };
  }

  const plates = [...gym.plates]
    .filter((p) => p.weight > 0 && p.pairs > 0)
    .sort((a, b) => b.weight - a.weight);
  const maxSide = plates.reduce((s, p) => s + Math.round(p.weight * SCALE) * p.pairs, 0);
  // Basta con mirar hasta un disco grande por encima del objetivo para encontrar la opción “por encima”.
  const limit = perSideTarget + Math.round((plates[0]?.weight ?? 0) * SCALE);
  const cap = Math.min(maxSide, limit);

  // best[s] = menor número de discos para sumar s por lado; prev para reconstruir.
  const INF = Number.MAX_SAFE_INTEGER;
  const best = new Array<number>(cap + 1).fill(INF);
  const choice: number[][] = new Array(cap + 1);
  best[0] = 0;
  choice[0] = [];
  for (const p of plates) {
    const w = Math.round(p.weight * SCALE);
    for (let k = 0; k < p.pairs; k++) {
      for (let s = cap; s >= w; s--) {
        if (best[s - w] === INF) continue;
        const count = best[s - w] + 1;
        const candidate = [...choice[s - w], p.weight];
        // Menos discos gana; si empatan, la que usa discos más pesados (como se carga en el gym).
        if (count < best[s] || (count === best[s] && heavierFirst(candidate, choice[s]))) {
          best[s] = count;
          choice[s] = candidate;
        }
      }
    }
  }

  const toLoad = (s: number): PlateLoad => ({
    perSide: [...choice[s]].sort((a, b) => b - a),
    total: bar + (2 * s) / SCALE,
    exact: s === perSideTarget,
  });

  if (perSideTarget <= cap && best[perSideTarget] !== INF) {
    return { kind: 'ok', load: toLoad(perSideTarget) };
  }
  let below: PlateLoad | null = null;
  for (let s = Math.min(perSideTarget, cap); s >= 0; s--) {
    if (best[s] !== INF) {
      below = toLoad(s);
      break;
    }
  }
  let above: PlateLoad | null = null;
  for (let s = perSideTarget + 1; s <= cap; s++) {
    if (best[s] !== INF) {
      above = toLoad(s);
      break;
    }
  }
  return { kind: 'closest', below, above };
}

function heavierFirst(a: number[], b: number[]): boolean {
  const x = [...a].sort((p, q) => q - p);
  const y = [...b].sort((p, q) => q - p);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i] > y[i];
  }
  return false;
}

export function loadTotalKg(load: PlateLoad, gym: GymConfig): number {
  return toKg(load.total, gym.unit);
}
