import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { getExercise } from '@/data/exercises';
import { supabase } from '@/sync/supabase';

// Videos y portadas de los ejercicios del gimnasio (bucket privado "gimnasio").
// Cada archivo se baja UNA vez y queda en el celular: la segunda vez abre al instante, sin señal.
// Un video nuevo tiene otra ruta, así que el viejo nunca se muestra por error.

const BUCKET = 'gimnasio';
const DIR = 'gym-media';
const isWeb = Platform.OS === 'web';

export const VIDEO_LIMITS = {
  seconds: 20,
  /** Lo que acepta el servidor. Grabando desde Fierro un video pesa 2–4 MB. */
  maxBytes: 30 * 1024 * 1024,
  bitrate: 1_500_000,
};

function localFile(path: string) {
  return new File(Paths.document, DIR, path.replace(/\//g, '_'));
}

function ensureDir() {
  const d = new Directory(Paths.document, DIR);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
}

const webUrls = new Map<string, { url: string; until: number }>();

async function signedUrl(path: string): Promise<string> {
  const sb = supabase();
  if (!sb) throw new Error('Sin nube');
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error || !data) throw error ?? new Error('Sin enlace');
  return data.signedUrl;
}

/** Si ya está en el celular, su dirección local (sin esperar). */
export function cachedUri(path: string): string | null {
  if (isWeb) {
    const u = webUrls.get(path);
    return u && u.until > Date.now() ? u.url : null;
  }
  try {
    const f = localFile(path);
    return f.exists ? f.uri : null;
  } catch {
    return null;
  }
}

const inFlight = new Map<string, Promise<string>>();

/** Dirección para mostrar el archivo: lo baja si no está (una sola descarga aunque lo pidan varias pantallas). */
export function mediaUri(path: string): Promise<string> {
  const cached = cachedUri(path);
  if (cached) return Promise.resolve(cached);
  const running = inFlight.get(path);
  if (running) return running;
  const p = (async () => {
    const url = await signedUrl(path);
    if (isWeb) {
      webUrls.set(path, { url, until: Date.now() + 50 * 60 * 1000 });
      return url;
    }
    ensureDir();
    const f = localFile(path);
    await File.downloadFileAsync(url, f, { idempotent: true });
    return f.uri;
  })().finally(() => inFlight.delete(path));
  inFlight.set(path, p);
  return p;
}

/** Hook: la dirección del video o la portada, o null mientras baja / si falla. */
export function useMediaUri(path: string | null | undefined) {
  const [uri, setUri] = useState<string | null>(() => (path ? cachedUri(path) : null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    if (!path) {
      setUri(null);
      return;
    }
    const c = cachedUri(path);
    setUri(c);
    if (!c) {
      mediaUri(path)
        .then((u) => alive && setUri(u))
        .catch(() => alive && setFailed(true));
    }
    return () => {
      alive = false;
    };
  }, [path]);
  return { uri, failed };
}

/** Con wifi: deja listos en el celular los videos de los ejercicios que usa la persona. */
export async function prefetchGymMedia(exerciseIds: string[], max = 40) {
  if (isWeb) return;
  let n = 0;
  for (const id of exerciseIds) {
    const v = getExercise(id)?.video;
    if (!v) continue;
    for (const path of [v.poster, v.path]) {
      if (!path || cachedUri(path)) continue;
      try {
        await mediaUri(path);
      } catch {
        // sin señal o sin permiso: se intenta en la próxima
      }
    }
    if (++n >= max) break;
  }
}

/** Borra del celular los archivos que el gimnasio ya cambió (libera espacio). */
export function pruneGymMedia(valid: Set<string>) {
  if (isWeb) return;
  try {
    const d = new Directory(Paths.document, DIR);
    if (!d.exists) return;
    const keep = new Set([...valid].map((p) => p.replace(/\//g, '_')));
    for (const item of d.list()) if (item instanceof File && !keep.has(item.name)) item.delete();
  } catch {
    // no es grave
  }
}

/** Al cerrar sesión o empezar de cero. */
export function deleteLocalGymMedia() {
  if (isWeb) return;
  try {
    const d = new Directory(Paths.document, DIR);
    if (d.exists) d.delete();
  } catch {
    // no impide nada
  }
}

const CONTENT_TYPE: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', jpg: 'image/jpeg' };

/** Ruta única dentro de la carpeta del gimnasio y del ejercicio (la misma forma que exige el servidor). */
export function newMediaPath(gymId: string, exerciseId: string, ext: 'mp4' | 'mov' | 'jpg') {
  const rand = randomUUID().replace(/-/g, '').slice(0, 8);
  return `${gymId}/${exerciseId}/${Date.now()}-${rand}.${ext}`;
}

export function videoExt(uri: string): 'mp4' | 'mov' {
  return /\.mov($|\?)/i.test(uri) ? 'mov' : 'mp4';
}

async function bytesOf(uri: string): Promise<ArrayBuffer> {
  if (isWeb || uri.startsWith('blob:') || uri.startsWith('data:')) return (await fetch(uri)).arrayBuffer();
  return new File(uri).arrayBuffer();
}

/** Sube un archivo y lo deja también en el caché local (quien lo grabó lo ve al instante). */
export async function uploadGymFile(path: string, localUri: string) {
  const sb = supabase();
  if (!sb) throw new Error('Sin nube');
  const ext = path.split('.').pop()!;
  const bytes = await bytesOf(localUri);
  if (bytes.byteLength > VIDEO_LIMITS.maxBytes) throw new Error('El video pesa demasiado. Grábalo desde Fierro: queda liviano.');
  const { error } = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: CONTENT_TYPE[ext], upsert: false });
  if (error) throw error;
  if (!isWeb) {
    try {
      ensureDir();
      new File(localUri).copy(localFile(path));
    } catch {
      // si no se pudo copiar, se baja cuando se vea
    }
  } else {
    webUrls.set(path, { url: localUri, until: Date.now() + 50 * 60 * 1000 });
  }
}

/** Borra del Storage archivos reemplazados (si falla, quedan huérfanos pero no se muestran). */
export async function removeGymFiles(paths: (string | null | undefined)[]) {
  const list = paths.filter((p): p is string => !!p);
  if (!list.length) return;
  await supabase()?.storage.from(BUCKET).remove(list).catch(() => {});
}
