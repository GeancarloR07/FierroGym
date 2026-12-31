import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, Vibration } from 'react-native';

import { setSetting } from '@/db/repo';
import { useSettings } from './settings';

type Rest = { endAt: number; total: number; label: string; notificationId: string | null };

type Ctx = {
  rest: Rest | null;
  remaining: number;
  start: (seconds: number, label: string) => Promise<void>;
  adjust: (deltaSeconds: number) => Promise<void>;
  skip: () => Promise<void>;
  /** Suena la campana y vibra, para probar desde Ajustes. */
  preview: () => void;
};

const RestContext = createContext<Ctx | null>(null);
const canNotify = Platform.OS !== 'web';
const PATTERN = [0, 400, 200, 400];

export async function setupNotifications() {
  if (!canNotify) return;
  Notifications.setNotificationHandler({
    // Con la app abierta, la campana y la vibración las pone la app; la notificación solo
    // se muestra cuando estás en otra app o con la pantalla bloqueada.
    handleNotification: async () => {
      const foreground = AppState.currentState === 'active';
      return { shouldShowBanner: !foreground, shouldShowList: !foreground, shouldPlaySound: !foreground, shouldSetBadge: false };
    },
  });
  if (Platform.OS === 'android') {
    // Sin `sound`: Android usa el sonido de notificación del sistema. Pasar 'default'
    // hace que busque un archivo llamado así y falle (era el error del canal).
    await Notifications.setNotificationChannelAsync('descanso', {
      name: 'Descanso y cardio',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: PATTERN,
      enableVibrate: true,
    }).catch(() => {});
    await Notifications.setNotificationChannelAsync('comidas', { name: 'Comidas', importance: Notifications.AndroidImportance.DEFAULT }).catch(() => {});
  }
}

export async function askNotificationPermission() {
  if (!canNotify) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const res = await Notifications.requestPermissionsAsync();
  return res.granted;
}

/** Aviso local dentro de `seconds` segundos. Lo usan el descanso y el cronómetro de cardio. */
export async function scheduleNotification(seconds: number, title: string, body: string, sound: boolean): Promise<string | null> {
  if (!canNotify || seconds < 1) return null;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: { title, body, sound },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.round(seconds),
        channelId: 'descanso',
      },
    });
  } catch {
    return null; // sin permiso: el temporizador sigue funcionando dentro de la app
  }
}

const scheduleRest = (seconds: number, label: string, sound: boolean) =>
  scheduleNotification(seconds, 'Se acabó el descanso', `Siguiente: ${label}`, sound);

export async function cancelNotification(id: string | null) {
  if (canNotify && id) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}

export function RestTimerProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const [rest, setRest] = useState<Rest | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const restRef = useRef<Rest | null>(null);
  restRef.current = rest;
  const bell = useRef<AudioPlayer | null>(null);
  const prefs = useRef({ sound: true, vibrate: true });
  prefs.current = { sound: settings?.restSound ?? true, vibrate: settings?.restVibrate ?? true };

  // La campana suena aunque el celular esté en silencio y baja (no pausa) tu música.
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
    try {
      bell.current = createAudioPlayer(require('@/assets/sounds/campana.wav'));
    } catch {
      bell.current = null;
    }
    return () => bell.current?.remove();
  }, []);

  const ring = useCallback(() => {
    if (prefs.current.sound && bell.current) {
      bell.current.seekTo(0).catch(() => {});
      bell.current.play();
    }
    if (prefs.current.vibrate) {
      if (Platform.OS === 'android') Vibration.vibrate(PATTERN);
      else if (Platform.OS === 'ios') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setTimeout(() => Vibration.vibrate(), 350);
      }
    }
  }, []);

  // Recupera un descanso en curso si la app se cerró.
  useEffect(() => {
    db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'rest'").then((r) => {
      if (!r) return;
      const saved = JSON.parse(r.value) as Rest | null;
      if (saved && saved.endAt > Date.now()) setRest(saved);
    });
  }, [db]);

  const persist = useCallback(
    async (r: Rest | null) => {
      setRest(r);
      await setSetting(db, 'rest', JSON.stringify(r));
    },
    [db],
  );

  useEffect(() => {
    if (!rest) return;
    const t = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(t);
  }, [rest]);

  const remaining = rest ? Math.max(0, (rest.endAt - nowMs) / 1000) : 0;

  // Fin del descanso con la app abierta: campana + vibración, y se cierra solo.
  useEffect(() => {
    if (rest && remaining <= 0) {
      if (AppState.currentState === 'active') ring();
      persist(null);
    }
  }, [rest, remaining, persist, ring]);

  const start = useCallback(
    async (seconds: number, label: string) => {
      await cancelNotification(restRef.current?.notificationId ?? null);
      const notificationId = await scheduleRest(seconds, label, prefs.current.sound);
      await persist({ endAt: Date.now() + seconds * 1000, total: seconds, label, notificationId });
      setNowMs(Date.now());
    },
    [persist],
  );

  const adjust = useCallback(
    async (delta: number) => {
      const r = restRef.current;
      if (!r) return;
      const left = Math.max(0, (r.endAt - Date.now()) / 1000 + delta);
      await cancelNotification(r.notificationId);
      if (left <= 0) return persist(null);
      const notificationId = await scheduleRest(left, r.label, prefs.current.sound);
      await persist({ ...r, endAt: Date.now() + left * 1000, total: Math.max(r.total + delta, left), notificationId });
    },
    [persist],
  );

  const skip = useCallback(async () => {
    await cancelNotification(restRef.current?.notificationId ?? null);
    await persist(null);
  }, [persist]);

  return <RestContext.Provider value={{ rest, remaining, start, adjust, skip, preview: ring }}>{children}</RestContext.Provider>;
}

export function useRestTimer() {
  const ctx = useContext(RestContext);
  if (!ctx) throw new Error('useRestTimer fuera de RestTimerProvider');
  return ctx;
}
