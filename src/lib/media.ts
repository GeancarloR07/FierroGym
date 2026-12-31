// Qué video se ve en un ejercicio. Puro, para poder probarlo sin teléfono.

/** Lo que alguien puso en un ejercicio: un video, o "sin video" (off). */
export type MediaLayer = { video_path: string | null; poster_path: string | null; media_off?: boolean | null } | null | undefined;
export type Video = { path: string; poster: string | null };

export type MediaSource = 'oculto' | 'persona' | 'gimnasio' | 'base' | 'gif' | 'nada';
export type ResolvedMedia = { source: MediaSource; video: Video | null };

const NONE: ResolvedMedia = { source: 'nada', video: null };

function layer(l: MediaLayer, source: MediaSource): ResolvedMedia | null {
  if (!l) return null;
  if (l.media_off) return NONE;
  return l.video_path ? { source, video: { path: l.video_path, poster: l.poster_path } } : null;
}

/** Gana el primero: oculto por la persona > puesto para ella > gimnasio > catálogo base > GIF de prueba > nada. */
export function resolveMedia(m: { hidden: boolean; mine: MediaLayer; gym: MediaLayer; base: MediaLayer; gif: boolean }): ResolvedMedia {
  if (m.hidden) return { source: 'oculto', video: null };
  return (
    layer(m.mine, 'persona') ??
    layer(m.gym, 'gimnasio') ??
    layer(m.base, 'base') ??
    (m.gif ? { source: 'gif', video: null } : NONE)
  );
}

/** Los archivos del catálogo base viven en otro bucket: en el celular llevan este prefijo. */
export const BASE_PREFIX = 'catalogo/';

export function bucketOf(path: string): { bucket: 'catalogo' | 'gimnasio'; key: string } {
  return path.startsWith(BASE_PREFIX) ? { bucket: 'catalogo', key: path.slice(BASE_PREFIX.length) } : { bucket: 'gimnasio', key: path };
}
