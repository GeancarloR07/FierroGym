import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { setSetting, updateSet } from '@/db/repo';
import { clampSeconds, correctWatch, elapsedOf, shouldRing, startWatch, untilGoal, type Stopwatch } from '@/lib/cardio';
import { cancelNotification, scheduleNotification, useRestTimer } from './rest-timer';
import { useSettings } from './settings';

type Ctx = {
  /** El cronómetro que está corriendo. null = ninguno (en pausa, el tiempo está en la serie). */
  watch: Stopwatch | null;
  start: (setId: string, label: string, base: number, goal: number | null) => Promise<void>;
  /** Para y guarda el tiempo en la serie. Devuelve los segundos, o null si no había nada corriendo. */
  pause: () => Promise<number | null>;
  /** Corrige el tiempo sin parar. */
  correct: (seconds: number) => Promise<void>;
  setGoal: (goal: number | null) => Promise<void>;
  /** Para sin guardar (se quitó el ejercicio o se descartó el entreno). */
  discard: () => Promise<void>;
};

const CardioContext = createContext<Ctx | null>(null);

/**
 * Cronómetro de cardio. Vive fuera de la pantalla del entreno y guarda la hora de inicio en la base:
 * sigue bien si se bloquea el celular, si sales de la pantalla o si el sistema cierra la app.
 */
export function CardioTimerProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const { preview: ring } = useRestTimer();
  const [watch, setWatch] = useState<Stopwatch | null>(null);
  const ref = useRef<Stopwatch | null>(null);
  const sound = settings?.restSound ?? true;

  const persist = useCallback(
    async (w: Stopwatch | null) => {
      ref.current = w;
      setWatch(w);
      await setSetting(db, 'cardio', JSON.stringify(w));
    },
    [db],
  );

  // Recupera el cronómetro si la app se cerró con él corriendo.
  useEffect(() => {
    db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'cardio'").then(async (r) => {
      const saved = r ? (JSON.parse(r.value) as Stopwatch | null) : null;
      if (!saved || ref.current) return;
      // La serie pudo desaparecer (por ejemplo, al entrar con otra cuenta).
      const set = await db.getFirstAsync("SELECT id FROM sets WHERE id = ? AND deleted_at IS NULL AND done = 0", saved.setId);
      if (!set) return persist(null);
      ref.current = saved;
      setWatch(saved);
    }).catch(() => {});
  }, [db, persist]);

  /** Cambia el aviso de la meta por uno que corresponda al tiempo que falta. */
  const run = useCallback(
    async (w: Stopwatch) => {
      await cancelNotification(ref.current?.notificationId ?? null);
      ref.current = w;
      setWatch(w); // en pantalla de una; guardar viene después
      const left = untilGoal(w, Date.now());
      const notificationId = left == null ? null : await scheduleNotification(left, 'Llegaste a la meta', `${w.label}: ${Math.round((w.goal ?? 0) / 60)} min. Puedes parar o seguir.`, sound);
      if (ref.current !== w) return cancelNotification(notificationId); // lo pararon mientras se programaba el aviso
      await persist({ ...w, notificationId });
    },
    [persist, sound],
  );

  // La campana al llegar a la meta. El cronómetro sigue: parar lo decide la persona.
  useEffect(() => {
    if (!watch || watch.goal == null || watch.rang) return;
    const t = setInterval(() => {
      const w = ref.current;
      if (!w || !shouldRing(w, Date.now())) return;
      if (AppState.currentState === 'active') ring();
      persist({ ...w, rang: true }).catch(() => {});
    }, 500);
    return () => clearInterval(t);
  }, [watch, ring, persist]);

  const pause = useCallback(async () => {
    const w = ref.current;
    if (!w) return null;
    const seconds = elapsedOf(w, Date.now());
    ref.current = null;
    await updateSet(db, w.setId, { durationS: seconds });
    await persist(null);
    await cancelNotification(w.notificationId);
    return seconds;
  }, [db, persist]);

  const value = useMemo<Ctx>(
    () => ({
      watch,
      pause,
      start: async (setId, label, base, goal) => {
        if (ref.current?.setId === setId) return;
        await pause(); // uno a la vez: el anterior queda guardado
        await run(startWatch(setId, label, base, goal, Date.now()));
      },
      correct: async (seconds) => {
        if (ref.current) await run(correctWatch(ref.current, clampSeconds(seconds), Date.now()));
      },
      setGoal: async (goal) => {
        const w = ref.current;
        if (w) await run({ ...w, goal, rang: goal != null && elapsedOf(w, Date.now()) >= goal });
      },
      discard: async () => {
        const w = ref.current;
        await persist(null);
        await cancelNotification(w?.notificationId ?? null);
      },
    }),
    [watch, pause, run, persist],
  );

  return <CardioContext.Provider value={value}>{children}</CardioContext.Provider>;
}

export function useCardioTimer() {
  const ctx = useContext(CardioContext);
  if (!ctx) throw new Error('useCardioTimer fuera de CardioTimerProvider');
  return ctx;
}

/** Segundos que lleva: los del cronómetro si corre (se actualiza solo) o los guardados en la serie. */
export function useCardioSeconds(watch: Stopwatch | null, saved: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  const startedAt = watch?.startedAt ?? null;
  useEffect(() => {
    if (startedAt == null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [startedAt]);
  return watch ? elapsedOf(watch, now) : (saved ?? 0);
}
