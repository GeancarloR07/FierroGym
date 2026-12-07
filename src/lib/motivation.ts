// Motivación: meta semanal, racha de semanas y logros. Todo puro (se prueba sin teléfono).
import { startOfWeek } from './progression';

const weekKey = (d: Date) => startOfWeek(d).getTime();

export type WeekStatus = {
  /** Entrenos de esta semana (lunes a domingo). */
  thisWeek: number;
  goal: number;
  /** Semanas seguidas cumpliendo la meta. La semana actual solo suma si ya la cumpliste;
   *  si todavía no, la racha sigue viva hasta que termine el domingo. */
  streak: number;
  best: number;
  /** Días de esta semana (0 = lunes) en los que entrenaste. */
  days: boolean[];
};

export function weekStatus(dates: Date[], goal: number, now = new Date()): WeekStatus {
  const counts = new Map<number, number>();
  for (const d of dates) counts.set(weekKey(d), (counts.get(weekKey(d)) ?? 0) + 1);
  const current = weekKey(now);
  const thisWeek = counts.get(current) ?? 0;

  // Se cuenta hacia atrás de lunes en lunes con fechas reales (así el cambio de hora no la rompe).
  let streak = 0;
  const cursor = new Date(current);
  if (thisWeek < goal) cursor.setDate(cursor.getDate() - 7);
  while ((counts.get(weekKey(cursor)) ?? 0) >= goal) {
    streak++;
    cursor.setDate(cursor.getDate() - 7);
  }

  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const k of [...counts.keys()].sort((x, y) => x - y)) {
    if ((counts.get(k) ?? 0) < goal) {
      run = 0;
      prev = null;
      continue;
    }
    const next = prev == null ? null : new Date(prev);
    next?.setDate(next.getDate() + 7);
    run = next && weekKey(next) === k ? run + 1 : 1;
    prev = k;
    best = Math.max(best, run);
  }

  const days = Array.from({ length: 7 }, () => false);
  for (const d of dates) if (weekKey(d) === current) days[(d.getDay() + 6) % 7] = true;
  return { thisWeek, goal, streak, best: Math.max(best, streak), days };
}

// ───────────────────────── Logros ─────────────────────────

export type Stats = {
  workouts: number;
  records: number;
  bestStreak: number;
  volumeKg: number;
  maxMonthWorkouts: number;
  earlyWorkouts: number; // empezados antes de las 7 a. m.
  lateWorkouts: number; // empezados a las 9 p. m. o después
  measurements: number;
  photoSessions: number;
};

export type AchievementIcon = 'trophy' | 'flame' | 'dumbbell' | 'medal' | 'calendar' | 'sunrise' | 'moon' | 'ruler' | 'camera';

export type Achievement = {
  key: string;
  title: string;
  detail: string;
  icon: AchievementIcon;
  metric: keyof Stats;
  target: number;
};

const a = (key: string, title: string, detail: string, icon: AchievementIcon, metric: keyof Stats, target: number): Achievement => ({
  key, title, detail, icon, metric, target,
});

export const ACHIEVEMENTS: Achievement[] = [
  a('entrenos-1', 'Primer entreno', 'Terminaste tu primer entreno en Fierro', 'dumbbell', 'workouts', 1),
  a('entrenos-10', 'Diez entrenos', '10 entrenos registrados', 'dumbbell', 'workouts', 10),
  a('entrenos-25', 'Veinticinco', '25 entrenos registrados', 'dumbbell', 'workouts', 25),
  a('entrenos-50', 'Medio centenar', '50 entrenos registrados', 'medal', 'workouts', 50),
  a('entrenos-100', 'Club de los 100', '100 entrenos registrados', 'medal', 'workouts', 100),
  a('records-1', 'Primer récord', 'Superaste tu mejor marca en un ejercicio', 'trophy', 'records', 1),
  a('records-10', 'Diez récords', '10 récords personales', 'trophy', 'records', 10),
  a('records-25', 'Rompe récords', '25 récords personales', 'trophy', 'records', 25),
  a('racha-4', 'Un mes sin fallar', '4 semanas seguidas cumpliendo tu meta', 'flame', 'bestStreak', 4),
  a('racha-12', 'Tres meses de racha', '12 semanas seguidas cumpliendo tu meta', 'flame', 'bestStreak', 12),
  a('racha-26', 'Medio año de fierro', '26 semanas seguidas cumpliendo tu meta', 'flame', 'bestStreak', 26),
  a('toneladas-10', '10 toneladas', 'Levantaste 10.000 kg en total', 'medal', 'volumeKg', 10000),
  a('toneladas-100', '100 toneladas', 'Levantaste 100.000 kg en total', 'medal', 'volumeKg', 100000),
  a('toneladas-500', '500 toneladas', 'Levantaste medio millón de kilos', 'medal', 'volumeKg', 500000),
  a('mes-12', 'Mes de fierro', '12 entrenos en un mismo mes', 'calendar', 'maxMonthWorkouts', 12),
  a('madrugador', 'Madrugador', '5 entrenos antes de las 7 a. m.', 'sunrise', 'earlyWorkouts', 5),
  a('nocturno', 'Búho del gym', '5 entrenos después de las 9 p. m.', 'moon', 'lateWorkouts', 5),
  a('medidas-1', 'Punto de partida', 'Registraste tus primeras medidas', 'ruler', 'measurements', 1),
  a('medidas-3', 'Constante con las medidas', '3 registros de medidas', 'ruler', 'measurements', 3),
  a('fotos-1', 'Primera foto', 'Tomaste tus primeras fotos de progreso', 'camera', 'photoSessions', 1),
];

/** Logros que se cumplen con estas estadísticas. */
export function earned(stats: Stats): string[] {
  return ACHIEVEMENTS.filter((x) => stats[x.metric] >= x.target).map((x) => x.key);
}

/** Avance hacia un logro, de 0 a 1. */
export function progressOf(x: Achievement, stats: Stats): number {
  return Math.min(1, stats[x.metric] / x.target);
}

export function statsFromWorkouts(
  workouts: { startedAt: string }[],
): Pick<Stats, 'workouts' | 'maxMonthWorkouts' | 'earlyWorkouts' | 'lateWorkouts'> {
  const months = new Map<string, number>();
  let early = 0;
  let late = 0;
  for (const w of workouts) {
    const d = new Date(w.startedAt);
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    months.set(k, (months.get(k) ?? 0) + 1);
    if (d.getHours() < 7) early++;
    if (d.getHours() >= 21) late++;
  }
  return { workouts: workouts.length, maxMonthWorkouts: Math.max(0, ...months.values()), earlyWorkouts: early, lateWorkouts: late };
}
