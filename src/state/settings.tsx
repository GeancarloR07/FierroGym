import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { getSettings, setSetting, saveGym, type Settings } from '@/db/repo';
import type { GymConfig } from '@/lib/plates';
import { onRemoteChange } from '@/sync/events';

export type SettingKey =
  | 'experience'
  | 'unit'
  | 'track_rir'
  | 'onboarded'
  | 'rest_sound'
  | 'rest_vibrate'
  | 'reeval_weeks'
  | 'tips_seen'
  | 'weekly_goal'
  | 'warmup_mode';

type Ctx = {
  settings: Settings | null;
  update: (key: SettingKey, value: string) => Promise<void>;
  updateGym: (gym: GymConfig) => Promise<void>;
  reload: () => Promise<void>;
};

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const [settings, setSettings] = useState<Settings | null>(null);

  const reload = useCallback(async () => setSettings(await getSettings(db)), [db]);
  useEffect(() => {
    reload();
    // Si llegan ajustes de la nube (otro celular), se recargan.
    return onRemoteChange(() => {
      reload();
    });
  }, [reload]);

  const update = useCallback<Ctx['update']>(
    async (key, value) => {
      await setSetting(db, key, value);
      await reload();
    },
    [db, reload],
  );
  const updateGym = useCallback(
    async (gym: GymConfig) => {
      await saveGym(db, gym);
      await reload();
    },
    [db, reload],
  );

  return <SettingsContext.Provider value={{ settings, update, updateGym, reload }}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings fuera de SettingsProvider');
  return ctx;
}

/** Carga datos de SQLite y los recarga cada vez que la pantalla vuelve a estar visible. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const reload = useCallback(async () => {
    setData(await loaderRef.current());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useFocusEffect(
    useCallback(() => {
      reload();
      // Mientras la pantalla está visible, se recarga si llegan datos de la nube.
      return onRemoteChange(() => {
        reload();
      });
    }, [reload]),
  );
  return { data, reload };
}
