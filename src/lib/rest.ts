export type Experience = 'principiante' | 'intermedio' | 'avanzado';
export type ExerciseKind = 'comp' | 'iso' | 'cardio';

export const EXPERIENCE_LABEL: Record<Experience, { title: string; detail: string }> = {
  principiante: { title: 'Menos de 1 año', detail: 'Estoy empezando o volviendo' },
  intermedio: { title: 'De 1 a 3 años', detail: 'Entreno con constancia' },
  avanzado: { title: 'Más de 3 años', detail: 'Llevo tiempo dándole al fierro' },
};

// Segundos de descanso sugeridos. Son valores de partida: el usuario los ajusta
// por ejercicio y la app recuerda su elección.
const TABLE: Record<ExerciseKind, Record<Experience, number>> = {
  comp: { principiante: 90, intermedio: 120, avanzado: 180 },
  iso: { principiante: 60, intermedio: 75, avanzado: 90 },
  cardio: { principiante: 60, intermedio: 60, avanzado: 60 },
};

/** Descanso tras una serie de aproximación: corto, es solo para cambiar los discos. */
export const WARMUP_REST = 45;

export function recommendedRest(kind: ExerciseKind, experience: Experience): number {
  return TABLE[kind][experience];
}

/**
 * Orden de prioridad: lo que se fijó en la rutina para este entreno,
 * luego lo que el usuario dejó guardado para el ejercicio, y por último la recomendación.
 */
export function resolveRest(opts: {
  routineRest?: number | null;
  exercisePref?: number | null;
  kind: ExerciseKind;
  experience: Experience;
}): number {
  return opts.routineRest ?? opts.exercisePref ?? recommendedRest(opts.kind, opts.experience);
}

/** Duración legible: 45 → "45 min", 75 → "1 h 15 min". */
export function formatDuration(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

/** 125 → "2:05" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
