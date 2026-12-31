// Cronómetro de cardio. Se guarda la hora en que arrancó y el tiempo se calcula desde ahí:
// por eso no se pierde aunque se bloquee la pantalla o se cierre la app.
// En pausa no hay cronómetro: el tiempo ya quedó guardado en la serie (sets.duration_s).
export const MAX_CARDIO_S = 6 * 3600; // lo mismo que acepta el servidor
export const MAX_CARDIO_MIN = 240;
/** Meta con la que se agrega un cardio a una rutina. */
export const DEFAULT_CARDIO_MIN = 20;

export type Stopwatch = {
  setId: string;
  /** Nombre del ejercicio, para el aviso. */
  label: string;
  /** Segundos que ya llevaba antes de ponerse a correr. */
  base: number;
  /** Hora (ms) en que se puso a correr. */
  startedAt: number;
  /** Meta en segundos. null = sin meta. */
  goal: number | null;
  /** Ya sonó la meta (para que no vuelva a sonar). */
  rang: boolean;
  notificationId: string | null;
};

export const clampSeconds = (s: number) => (Number.isFinite(s) ? Math.max(0, Math.min(MAX_CARDIO_S, Math.round(s))) : 0);

export function elapsedOf(w: Pick<Stopwatch, 'base' | 'startedAt'>, now: number): number {
  return clampSeconds(w.base + Math.floor(Math.max(0, now - w.startedAt) / 1000));
}

export function startWatch(setId: string, label: string, base: number, goal: number | null, now: number): Stopwatch {
  const b = clampSeconds(base);
  return { setId, label, base: b, startedAt: now, goal, rang: goal != null && b >= goal, notificationId: null };
}

/** Corrige el tiempo sin parar el cronómetro. */
export function correctWatch(w: Stopwatch, seconds: number, now: number): Stopwatch {
  const next = startWatch(w.setId, w.label, seconds, w.goal, now);
  return { ...next, rang: next.rang || (w.rang && w.goal != null && next.base >= w.goal) };
}

/** Segundos que faltan para la meta. null = no hay meta o ya se cumplió. */
export function untilGoal(w: Stopwatch, now: number): number | null {
  if (w.goal == null) return null;
  const left = w.goal - elapsedOf(w, now);
  return left > 0 ? left : null;
}

/** ¿Hay que tocar la campana ya? */
export function shouldRing(w: Stopwatch, now: number): boolean {
  return w.goal != null && !w.rang && untilGoal(w, now) == null;
}

/** 750 → "12:30" · 3725 → "1:02:05" */
export function formatStopwatch(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Minutos para mostrar en frases: nunca "0 min" si hubo algo. */
export function cardioMinutes(seconds: number): number {
  return seconds <= 0 ? 0 : Math.max(1, Math.round(seconds / 60));
}

/** "20 min de cardio" o "Cardio, sin meta de tiempo". */
export function cardioLine(minutes: number | null): string {
  return minutes ? `${minutes} min de cardio` : 'Cardio, sin meta de tiempo';
}

/** Resumen de un entreno para listas: "12 series · 20 min de cardio". */
export function sessionLine(sets: number, cardioS: number): string {
  return [sets || !cardioS ? `${sets} ${sets === 1 ? 'serie' : 'series'}` : null, cardioS ? `${cardioMinutes(cardioS)} min de cardio` : null].filter(Boolean).join(' · ');
}

/** Suma por semana (de la más vieja a la actual). `starts` son los lunes, en ms y en orden. */
export function minutesByWeek(sessions: { date: string; seconds: number }[], starts: number[]): number[] {
  const total = starts.map(() => 0);
  for (const s of sessions) {
    const t = new Date(s.date).getTime();
    for (let i = starts.length - 1; i >= 0; i--) {
      if (t >= starts[i]) {
        total[i] += s.seconds;
        break;
      }
    }
  }
  return total.map(cardioMinutes);
}
