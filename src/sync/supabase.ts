import 'react-native-url-polyfill/auto';
import 'expo-sqlite/localStorage/install';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { File } from 'expo-file-system';
import { AppState, Platform } from 'react-native';

import { CLOUD_ENABLED, SUPABASE_KEY, SUPABASE_URL } from './config';
import { sessionStorage } from './secure-storage';
import type { PullResult, PushPayload, Transport } from './engine';
import type { MealFiles } from './meal-photos';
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

/** Fotos de comidas: bucket "nutricion". Cada archivo se sube una sola vez, nunca se reemplaza. */
export const supabaseMealFiles: MealFiles = {
  async upload(path, uri) {
    const bytes = Platform.OS === 'web' ? await (await fetch(uri)).arrayBuffer() : await new File(uri).arrayBuffer();
    const { error } = await supabase()!.storage.from('nutricion').upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
    if (error && !/already exists|duplicate/i.test(error.message)) throw error;
  },
  async remove(path) {
    const { error } = await supabase()!.storage.from('nutricion').remove([path]);
    if (error) throw error;
  },
};

/** Al borrar la cuenta: todas las fotos de comidas de la persona, estén o no en este celular. */
export async function removeMealFolder(userId: string) {
  const box = supabase()!.storage.from('nutricion');
  const { data: days, error } = await box.list(userId, { limit: 1000 });
  if (error) {
    if (/not found/i.test(error.message)) return; // la nube todavía no tiene la migración 0010
    throw error;
  }
  for (const d of days ?? []) {
    const { data: files, error: e } = await box.list(`${userId}/${d.name}`, { limit: 1000 });
    if (e) throw e;
    if (files?.length) {
      const { error: e2 } = await box.remove(files.map((f) => `${userId}/${d.name}/${f.name}`));
      if (e2) throw e2;
    }
  }
}
