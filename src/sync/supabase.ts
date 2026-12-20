import 'react-native-url-polyfill/auto';
import 'expo-sqlite/localStorage/install';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { File } from 'expo-file-system';
import { AppState, Platform } from 'react-native';

import { CLOUD_ENABLED, SUPABASE_KEY, SUPABASE_URL } from './config';
import { sessionStorage } from './secure-storage';
import type { PullResult, PushPayload, Transport } from './engine';
import type { FileTransport } from './photos';

let client: SupabaseClient | null = null;

/** Cliente de Supabase (la sesión queda guardada en el celular). null si la nube no está configurada. */
export function supabase(): SupabaseClient | null {
  if (!CLOUD_ENABLED) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      // La sesión queda guardada (cifrada) y se renueva sola: no hay que volver a iniciar sesión.
      // PKCE: el inicio con Google vuelve con un código que solo esta app puede canjear.
      auth: {
        storage: sessionStorage(),
        autoRefreshToken: true,
        persistSession: true,
        flowType: 'pkce',
        detectSessionInUrl: Platform.OS === 'web',
      },
    });
    // La sesión se renueva sola solo mientras la app está abierta.
    if (Platform.OS !== 'web') {
      AppState.addEventListener('change', (s) => {
        if (s === 'active') client?.auth.startAutoRefresh();
        else client?.auth.stopAutoRefresh();
      });
    }
  }
  return client;
}

/** Convierte los errores del servidor en mensajes que se entienden. */
export function friendlyError(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/Invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos.';
  if (/User already registered/i.test(msg)) return 'Ya hay una cuenta con ese correo. Inicia sesión.';
  if (/Password should be at least|weak.?password/i.test(msg)) return 'La contraseña debe tener al menos 8 caracteres (mejor si mezcla letras y números).';
  if (/Unable to validate email|invalid email/i.test(msg)) return 'Ese correo no parece válido.';
  if (/Email not confirmed/i.test(msg)) return 'Confirma tu correo (revisa tu bandeja de entrada) y vuelve a intentar.';
  if (/Network request failed|Failed to fetch|fetch failed/i.test(msg)) return 'Sin conexión. Se intentará de nuevo cuando haya internet.';
  return msg;
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const sb = supabase();
  if (!sb) throw new Error('La nube no está configurada');
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const cloud = { rpc };

export const supabaseTransport: Transport = {
  async push(p: PushPayload) {
    await rpc('sync_push', { p_changes: p });
  },
  pull(since: number, limit: number) {
    return rpc<PullResult>('sync_pull', { p_since: since, p_limit: limit });
  },
};

export const supabaseFiles: FileTransport = {
  async upload(path, localUri) {
    const sb = supabase()!;
    const bytes = await new File(localUri).arrayBuffer();
    const { error } = await sb.storage.from('fotos').upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
    if (error) throw error;
  },
  async download(path, dest) {
    const sb = supabase()!;
    const { data, error } = await sb.storage.from('fotos').createSignedUrl(path, 120);
    if (error || !data) throw error ?? new Error('Sin enlace');
    await File.downloadFileAsync(data.signedUrl, dest, { idempotent: true });
  },
  async remove(path) {
    const sb = supabase()!;
    const { error } = await sb.storage.from('fotos').remove([path]);
    if (error) throw error;
  },
};
