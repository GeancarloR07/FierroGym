export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';

// La aproximación va de última: al marcarla, la serie se pasa a la fila de aproximación.
export const SET_TYPES: SetType[] = ['normal', 'drop', 'failure', 'warmup'];

export const SET_TYPE_LABEL: Record<SetType, { short: string; long: string }> = {
  normal: { short: '', long: 'Normal' },
  warmup: { short: 'A', long: 'Aproximación' },
  drop: { short: 'D', long: 'Drop set' },
  failure: { short: 'F', long: 'Al fallo' },
};

export function nextSetType(t: SetType): SetType {
  return SET_TYPES[(SET_TYPES.indexOf(t) + 1) % SET_TYPES.length];
}

export type PrevSet = { type: SetType; weightKg: number | null; reps: number | null };
export type DraftSet = { type: SetType; weightKg: number | null; reps: number | null };

/**
 * Arma las series de un ejercicio para el entreno de hoy.
 * - Si hay una sesión anterior, copia su estructura (normales, drops…) con sus pesos y reps:
 *   así una serie repetida se registra con un solo toque.
 * - Las aproximaciones NO se copian: se calculan con el peso de hoy (`lib/warmup.ts`).
 * - Las series de trabajo se ajustan a `targetSets` de la rutina,
 *   repitiendo la última si faltan.
 * - Sin historial: `targetSets` series vacías.
 */
export function buildSets(prev: PrevSet[], targetSets: number): DraftSet[] {
  const work = prev.filter((s) => s.type !== 'warmup');
  if (work.length === 0) {
    return Array.from({ length: Math.max(1, targetSets) }, () => ({ type: 'normal', weightKg: null, reps: null }));
  }
  const want = Math.max(1, targetSets || work.length);
  const out: DraftSet[] = [];
  // Si faltan series, se repite la última serie NORMAL (no un drop ni una al fallo).
  const filler = [...work].reverse().find((s) => s.type === 'normal') ?? work[work.length - 1];
  for (let i = 0; i < want; i++) {
    const src = work[i] ?? filler;
    out.push({ ...src });
  }
  return out;
}

/**
 * "La vez pasada" para la fila `index` del entreno actual: empareja por tipo y orden
 * (la 2.ª serie normal de hoy se compara con la 2.ª serie normal de la vez pasada).
 */
export function previousFor(
  current: { type: SetType }[],
  index: number,
  prev: PrevSet[],
): PrevSet | null {
  const t = current[index].type;
  const nth = current.slice(0, index).filter((s) => s.type === t).length;
  return prev.filter((s) => s.type === t)[nth] ?? null;
}

/** Volumen total (kg × reps) de las series completadas, sin aproximaciones. */
export function volumeKg(sets: { type: SetType; weightKg: number | null; reps: number | null; done: boolean }[]): number {
  return sets
    .filter((s) => s.done && s.type !== 'warmup')
    .reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0);
}
