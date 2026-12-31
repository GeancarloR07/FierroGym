import NetInfo from '@react-native-community/netinfo';
import type { Session } from '@supabase/supabase-js';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { AppState, Platform } from 'react-native';

import { CLOUD_ENABLED } from './config';
import { getLocal, pendingCount, setLocal, syncOnce, wipeLocal } from './engine';
import { notifyRemoteChange, onLocalChange } from './events';
import { syncMealPhotos } from './meal-photos';
import { deleteLocalPhotoFiles, syncPhotos } from './photos';
import { mediaPaths } from '@/data/exercises';
import { clearCatalog, loadCatalog, syncBase, syncCatalog } from '@/gym/catalog';
import { deleteLocalGymMedia, prefetchGymMedia, pruneGymMedia } from '@/gym/media';
import { clearDraft } from '@/nutrition/draft';
import { mealPhotoFiles } from '@/nutrition/photo';
import { refreshMealReminders } from '@/nutrition/reminders';
import { clearNutrition, syncNutrition } from '@/nutrition/state';
import { cancelAllReminders } from '@/state/reminders';
import { cloud, friendlyError, supabase, supabaseFiles, supabaseTransport, removeMealFolder, supabaseMealFiles } from './supabase';

export type Membership = {
  gym_id: string;
  name: string;
  role: 'member' | 'trainer' | 'owner';
  member_code: string | null;
  trainer_code: string | null;
  display_name: string;
} | null;

type Status = {
  state: 'off' | 'signed-out' | 'idle' | 'syncing' | 'offline' | 'error';
  lastSyncAt: string | null;
  pending: number;
  error: string | null;
};

type Ctx = {
  enabled: boolean;
  session: Session | null;
  status: Status;
  membership: Membership;
  displayName: string;
  isStaff: boolean;
  /** Administrador de Fierro: cambia los videos del catálogo base. Lo decide el servidor. */
  isAdmin: boolean;
  syncNow: () => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  saveName: (name: string) => Promise<void>;
  /** Ya se sabe si hay sesión guardada (para no mostrar el login un instante). */
  ready: boolean;
  resetDevice: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshMembership: () => Promise<void>;
  setMembership: (m: Membership) => void;
};

const SyncContext = createContext<Ctx | null>(null);

const AFTER_CHANGE_MS = 5000; // subir 5 s después del último cambio (agrupa las series)
const EVERY_MS = 10 * 60 * 1000; // y cada 10 minutos con la app abierta

/**
 * Sincronización automática: cada vez que hay internet (wifi o datos), al abrir la app,
 * unos segundos después de cada cambio y cada 10 minutos. Si no hay señal, todo sigue
 * funcionando en el celular y se sube cuando vuelva.
 */
export function SyncProvider({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const sb = supabase();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!CLOUD_ENABLED);
  const [status, setStatus] = useState<Status>({ state: CLOUD_ENABLED ? 'signed-out' : 'off', lastSyncAt: null, pending: 0, error: null });
  const [membership, setMembership] = useState<Membership>(null);
  const [displayName, setDisplayName] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const online = useRef(true);
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  // Estado guardado (para mostrar algo útil aunque no haya señal).
  useEffect(() => {
    (async () => {
      const [last, m, name] = await Promise.all([getLocal(db, 'sync_last_at'), getLocal(db, 'sync_membership'), getLocal(db, 'sync_display_name')]);
      setIsAdmin((await getLocal(db, 'sync_admin')) === '1');
      setStatus((s) => ({ ...s, lastSyncAt: last }));
      if (m) setMembership(JSON.parse(m));
      if (name) setDisplayName(name);
    })();
  }, [db]);

  const refreshMembership = useCallback(async () => {
    if (!sessionRef.current) return;
    try {
      const m = await cloud.rpc<Membership>('my_gym');
      setMembership(m);
      if (m?.display_name) setDisplayName(m.display_name);
      await setLocal(db, 'sync_membership', m ? JSON.stringify(m) : null);
      const admin = await cloud.rpc<boolean>('is_platform_admin');
      setIsAdmin(!!admin);
      await setLocal(db, 'sync_admin', admin ? '1' : null);
    } catch {
      // sin señal (o la nube todavía sin la migración 0007): se queda con lo guardado
    }
  }, [db]);

  // Biblioteca del gimnasio: cambios de videos, nombres y ejercicios ocultos o nuevos.
  const refreshCatalog = useCallback(async () => {
    const gym = await syncCatalog(db, (since) => cloud.rpc('gym_catalog', { p_since: since }));
    // El catálogo base es aparte: si falla (nube sin la migración 0007), lo demás sigue.
    const base = await syncBase(db, (since) => cloud.rpc('base_catalog', { p_since: since })).catch(() => false);
    // Alimentación: acceso y plan (falla si la nube no tiene la migración 0009; lo demás sigue).
    const food = await syncNutrition(db, (since) => cloud.rpc('my_nutrition', { p_since: since })).catch(() => false);
    refreshMealReminders(db);
    if (gym || base || food) {
      pruneGymMedia(mediaPaths());
      notifyRemoteChange();
    }
    // Con wifi, deja listos los videos de los ejercicios de tus rutinas (sin gastar datos).
    const net = await NetInfo.fetch();
    if (net.type === 'wifi') {
      const ids = await db.getAllAsync<{ exercise_id: string }>(
        `SELECT DISTINCT re.exercise_id FROM routine_exercises re JOIN routines r ON r.id = re.routine_id
         WHERE re.deleted_at IS NULL AND r.deleted_at IS NULL`,
      );
      prefetchGymMedia(ids.map((r) => r.exercise_id));
    }
  }, [db]);

  const run = useCallback(async () => {
    const s = sessionRef.current;
    if (!s) return;
    if (!online.current) {
      setStatus((st) => ({ ...st, state: 'offline' }));
      return;
    }
    setStatus((st) => ({ ...st, state: 'syncing', error: null }));
    try {
      const { pulled } = await syncOnce(db, supabaseTransport, s.user.id);
      if (pulled) {
        await loadCatalog(db); // los videos ocultos también viajan
        notifyRemoteChange();
      }
      await syncPhotos(db, supabaseFiles, s.user.id);
      await syncMealPhotos(db, supabaseMealFiles, mealPhotoFiles, s.user.id).catch(() => {}); // una foto que falla no detiene lo demás
      await refreshMembership();
      await refreshCatalog();
      const [last, name, pending] = await Promise.all([getLocal(db, 'sync_last_at'), getLocal(db, 'sync_display_name'), pendingCount(db)]);
      if (name) setDisplayName(name);
      setStatus({ state: 'idle', lastSyncAt: last, pending, error: null });
    } catch (e) {
      const pending = await pendingCount(db).catch(() => 0);
      setStatus((st) => ({ ...st, state: 'error', pending, error: friendlyError(e) }));
    }
  }, [db, refreshMembership, refreshCatalog]);

  // Una sola sincronización a la vez; si piden otra mientras corre, se repite al terminar.
  const syncNow = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    running.current = (async () => {
      do {
        again.current = false;
        await run();
      } while (again.current);
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [run]);

  // Sesión
  useEffect(() => {
    if (!sb) return;
    sb.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .finally(() => setReady(true));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  useEffect(() => {
    if (!CLOUD_ENABLED) return;
    if (session) syncNow();
    else setStatus((s) => ({ ...s, state: 'signed-out' }));
  }, [session?.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Disparadores: internet que vuelve, app que se abre, cambios locales y cada 10 minutos.
  useEffect(() => {
    if (!CLOUD_ENABLED) return;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const unNet = NetInfo.addEventListener((st) => {
      const now = !!st.isConnected && st.isInternetReachable !== false;
      const cameBack = now && !online.current;
      online.current = now;
      if (cameBack) syncNow();
      else if (!now) setStatus((s) => (s.state === 'signed-out' || s.state === 'off' ? s : { ...s, state: 'offline' }));
    });
    const unApp = AppState.addEventListener('change', (s) => {
      if (s === 'active') syncNow();
    });
    const unLocal = onLocalChange(() => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        syncNow();
      }, AFTER_CHANGE_MS);
      pendingCount(db).then((pending) => setStatus((s) => ({ ...s, pending })));
    });
    const every = setInterval(() => {
      if (AppState.currentState === 'active') syncNow();
    }, EVERY_MS);
    return () => {
      unNet();
      unApp.remove();
      unLocal();
      clearInterval(every);
      if (debounce) clearTimeout(debounce);
    };
  }, [db, syncNow]);

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      if (!sb) throw new Error('La nube no está configurada');
      const { data, error } = await sb.auth.signUp({
        email: email.trim(),
        password,
        options: name.trim() ? { data: { name: name.trim() } } : undefined,
      });
      if (error) throw new Error(friendlyError(error));
      if (!data.session) throw new Error('Te enviamos un correo para confirmar la cuenta. Confírmala y luego inicia sesión.');
      // La sesión queda lista ya mismo, para que la primera sincronización no espere a que se redibuje.
      sessionRef.current = data.session;
      setSession(data.session);
      if (name.trim()) setDisplayName(name.trim());
    },
    [sb],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!sb) throw new Error('La nube no está configurada');
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(friendlyError(error));
      sessionRef.current = data.session;
      setSession(data.session);
    },
    [sb],
  );

  /** Google: se abre el navegador seguro del sistema; al volver, se canjea el código por la sesión. */
  const signInWithGoogle = useCallback(async () => {
    if (!sb) throw new Error('La nube no está configurada');
    const redirectTo = Platform.OS === 'web' ? `${window.location.origin}/` : Linking.createURL('auth-callback');
    const { data, error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: Platform.OS !== 'web', queryParams: { prompt: 'select_account' } },
    });
    if (error) throw new Error(friendlyError(error));
    if (Platform.OS === 'web') return; // la página se va a Google y vuelve sola
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (res.type !== 'success') throw new Error('cancelado');
    const url = new URL(res.url);
    const code = url.searchParams.get('code');
    const fail = url.searchParams.get('error_description') ?? new URLSearchParams(url.hash.slice(1)).get('error_description');
    if (!code) throw new Error(fail ?? 'Google no devolvió la sesión. Intenta otra vez.');
    const { data: d, error: e2 } = await sb.auth.exchangeCodeForSession(code);
    if (e2) throw new Error(friendlyError(e2));
    sessionRef.current = d.session;
    setSession(d.session);
  }, [sb]);

  /** El nombre con el que te ve tu entrenador. */
  const saveName = useCallback(
    async (name: string) => {
      const clean = name.trim().slice(0, 60);
      await cloud.rpc('set_display_name', { p_name: clean });
      await setLocal(db, 'sync_display_name', clean);
      setDisplayName(clean);
    },
    [db],
  );

  const signOut = useCallback(async () => {
    if (!sb) return;
    await syncNow().catch(() => {});
    await sb.auth.signOut().catch(() => {});
    deleteLocalPhotoFiles();
    deleteLocalGymMedia();
    await wipeLocal(db);
    clearCatalog();
    clearNutrition();
    clearDraft();
    setIsAdmin(false);
    setMembership(null);
    setDisplayName('');
    setStatus({ state: 'signed-out', lastSyncAt: null, pending: 0, error: null });
  }, [db, sb, syncNow]);

  /**
   * Deja este celular como recién instalado. Con sesión: sube lo pendiente, cierra sesión y limpia
   * (los datos siguen en la cuenta). Sin sesión: borra todo lo que hay en el celular.
   */
  const resetDevice = useCallback(async () => {
    if (sessionRef.current) {
      await signOut();
    } else {
      deleteLocalPhotoFiles();
      deleteLocalGymMedia();
      await wipeLocal(db);
      clearCatalog();
    clearNutrition();
    clearDraft();
    setIsAdmin(false);
      setMembership(null);
      setDisplayName('');
    }
    await cancelAllReminders();
  }, [db, signOut]);

  /**
   * Borra la cuenta y TODO lo de la persona en la nube (Ley 1581 de 2012). Primero sus fotos
   * (Storage), luego la cuenta (el servidor borra en cascada) y al final deja el celular limpio.
   */
  const deleteAccount = useCallback(async () => {
    const s = sessionRef.current;
    if (!sb || !s) return;
    const files = await db.getAllAsync<{ file: string }>('SELECT file FROM progress_photos');
    const paths = files.map((f) => `${s.user.id}/${f.file}`);
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await sb.storage.from('fotos').remove(paths.slice(i, i + 100));
      if (error) throw new Error(friendlyError(error));
    }
    await removeMealFolder(s.user.id).catch((e) => {
      throw new Error(friendlyError(e));
    });
    await cloud.rpc('delete_my_account');
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    deleteLocalPhotoFiles();
    deleteLocalGymMedia();
    await wipeLocal(db);
    clearCatalog();
    clearNutrition();
    clearDraft();
    setIsAdmin(false);
    setMembership(null);
    setDisplayName('');
    setStatus({ state: 'signed-out', lastSyncAt: null, pending: 0, error: null });
    await cancelAllReminders();
  }, [db, sb]);

  const isStaff = membership?.role === 'trainer' || membership?.role === 'owner';

  return (
    <SyncContext.Provider
      value={{ enabled: CLOUD_ENABLED, session, status, membership, displayName, isStaff, isAdmin, syncNow, signUp, signIn, signOut, signInWithGoogle, saveName, ready, resetDevice, deleteAccount, refreshMembership, setMembership }}>
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync fuera de SyncProvider');
  return ctx;
}
