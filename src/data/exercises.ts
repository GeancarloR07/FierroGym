import { Image } from 'expo-image';

import { CARDIO_EXTRA, CARDIO_NAMES } from './cardio';
import raw from './exercises.json';
import { THUMBS } from './thumbs';
import { BASE_PREFIX, resolveMedia, type ResolvedMedia } from '@/lib/media';
import type { ExerciseKind } from '@/lib/rest';

export type Exercise = {
  id: string;
  name: string;
  nameEn: string;
  bodyPart: string;
  target: string;
  equipment: string;
  /** Se carga con barra y discos: muestra la calculadora de discos. */
  barbell: boolean;
  kind: ExerciseKind;
  steps: string[];
  media: string;
  /** Solo si el gimnasio lo cambió o lo creó: */
  custom?: boolean;
  hidden?: boolean;
  gymNotes?: string | null;
  /** El video propio del gimnasio. Lo que se MUESTRA lo decide `mediaFor`. */
  video?: GymVideo | null;
};

export type GymVideo = { path: string; poster: string | null; version: number };

/** Lo que guarda un gimnasio sobre un ejercicio (tabla gym_exercises de la nube). */
export type GymExerciseRow = {
  exercise_id: string;
  custom: boolean;
  hidden: boolean;
  name: string | null;
  notes: string | null;
  body_part: string | null;
  equipment: string | null;
  target: string | null;
  kind: ExerciseKind | null;
  video_path: string | null;
  poster_path: string | null;
  video_version: number;
  /** Sin video para todo el gimnasio. Falta si el servidor todavía no tiene la migración 0007. */
  media_off?: boolean;
  updated_at: string;
};

/** Un video (o "sin video") puesto en un ejercicio: para una persona o en el catálogo base. */
export type MediaRow = { exercise_id: string; video_path: string | null; poster_path: string | null; media_off: boolean };

export const EXERCISES: Exercise[] = [...(raw as Exercise[]).map((e) => (CARDIO_NAMES[e.id] ? { ...e, name: CARDIO_NAMES[e.id] } : e)), ...CARDIO_EXTRA];

const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));

// ─── Capa del gimnasio ───
// Cada gimnasio guarda solo sus cambios; el catálogo base no se toca. Así un ejercicio sin
// cambios sigue igual, y el historial nunca pierde nombres aunque el gimnasio oculte algo.
let OVERLAY = new Map<string, GymExerciseRow>();
const MERGED = new Map<string, Exercise>();
let DEMO_MEDIA = true;
let GYM: { id: string; name: string } | null = null;
/** Lo que el entrenador puso solo para esta persona. */
let MINE = new Map<string, MediaRow>();
/** Catálogo base de Fierro (lo cambia el administrador, para todos los gimnasios). */
let BASE = new Map<string, MediaRow>();
/** Ejercicios cuyo video ocultó esta persona. */
let HIDDEN = new Set<string>();

export function setGymCatalog(c: { gymId: string; gymName: string; demoMedia: boolean; rows: GymExerciseRow[]; mine?: MediaRow[] } | null) {
  MINE = new Map((c?.mine ?? []).map((r) => [r.exercise_id, r]));
  OVERLAY = new Map((c?.rows ?? []).map((r) => [r.exercise_id, r]));
  DEMO_MEDIA = c ? c.demoMedia : true;
  GYM = c ? { id: c.gymId, name: c.gymName } : null;
  MERGED.clear();
  INDEX = null;
}

export function setBaseMedia(rows: MediaRow[]) {
  const at = (p: string | null) => (p ? BASE_PREFIX + p : null);
  BASE = new Map(rows.map((r) => [r.exercise_id, { ...r, video_path: at(r.video_path), poster_path: at(r.poster_path) }]));
}

export function baseMedia(id: string, _v?: number): MediaRow | undefined {
  return BASE.get(id);
}

export function setHiddenMedia(ids: string[]) {
  HIDDEN = new Set(ids);
}

/** Qué se muestra en este ejercicio y de dónde sale (`lib/media.ts` tiene la regla). */
export function mediaFor(id: string, _v?: number): ResolvedMedia {
  return resolveMedia({ hidden: HIDDEN.has(id), mine: MINE.get(id), gym: OVERLAY.get(id), base: BASE.get(id), gif: DEMO_MEDIA && !!BY_ID.get(id)?.media });
}

/** Lo que ven los demás del gimnasio (sin lo que esta persona ocultó ni lo puesto solo para ella). */
export function gymMediaFor(id: string, _v?: number): ResolvedMedia {
  return resolveMedia({ hidden: false, mine: null, gym: OVERLAY.get(id), base: BASE.get(id), gif: DEMO_MEDIA && !!BY_ID.get(id)?.media });
}

/** Todos los archivos que todavía se usan (lo demás se borra del celular). */
export function mediaPaths(): Set<string> {
  const keep = new Set<string>();
  for (const layer of [OVERLAY, MINE, BASE]) for (const r of layer.values()) [r.video_path, r.poster_path].forEach((p) => p && keep.add(p));
  return keep;
}

export function currentGym() {
  return GYM;
}

/** ¿Se muestran los GIF e imágenes de prueba? (el gimnasio los puede apagar). */
// El parámetro `_v` (versión de la biblioteca) solo sirve para que React recalcule al cambiar.
export function demoMediaOn(_v?: number) {
  return DEMO_MEDIA;
}

/** El ejercicio tal como viene, sin los cambios del gimnasio. */
export function baseExercise(id: string): Exercise | undefined {
  return BY_ID.get(id);
}

export function gymRow(id: string): GymExerciseRow | undefined {
  return OVERLAY.get(id);
}

export function getExercise(id: string, _v?: number): Exercise | undefined {
  const o = OVERLAY.get(id);
  if (!o) return BY_ID.get(id);
  const cached = MERGED.get(id);
  if (cached) return cached;
  const base = BY_ID.get(id);
  if (!base && !o.custom) return undefined;
  const equipment = o.equipment ?? base?.equipment ?? '';
  const merged: Exercise = {
    id,
    name: o.name ?? base?.name ?? 'Ejercicio',
    nameEn: base?.nameEn ?? '',
    bodyPart: o.body_part ?? base?.bodyPart ?? 'Otros',
    target: o.target ?? base?.target ?? '',
    equipment,
    barbell: base?.barbell ?? /barra/i.test(equipment),
    kind: o.kind ?? base?.kind ?? 'comp',
    steps: base?.steps ?? [],
    media: base?.media ?? '',
    custom: o.custom,
    hidden: o.hidden,
    gymNotes: o.notes,
    video: o.video_path ? { path: o.video_path, poster: o.poster_path, version: o.video_version } : null,
  };
  MERGED.set(id, merged);
  return merged;
}

/** Todos: los del catálogo base (con los cambios del gimnasio) más los creados por el gimnasio. */
export function allExercises(_v?: number): Exercise[] {
  const custom = [...OVERLAY.values()].filter((o) => o.custom).map((o) => getExercise(o.exercise_id)!);
  return [...custom, ...EXERCISES.map((e) => getExercise(e.id)!)];
}

export function thumbFor(id: string, _v?: number): number | undefined {
  // Sin imagen si la ocultó, o si a este ejercicio le quitaron el video.
  const { source } = mediaFor(id);
  return DEMO_MEDIA && source !== 'oculto' && source !== 'nada' ? THUMBS[id] : undefined;
}

// Fuente de los GIF de prueba: hasaneyldrm/exercises-dataset, fijado a un commit.
// En la fase 4 se reemplazan por los videos que graben los entrenadores de cada gimnasio.
const DATASET_COMMIT = '7455efae41b330c265e7cd4b78dfa848e7ce5ebd';
export function gifUrl(ex: Exercise): string {
  return `https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/${DATASET_COMMIT}/videos/${ex.media}.gif`;
}

export const MEDIA_ATTRIBUTION = '© Gym visual — gymvisual.com';

export const BODY_PARTS = ['Pecho', 'Espalda', 'Hombros', 'Brazos', 'Piernas', 'Pantorrillas', 'Abdomen', 'Antebrazos', 'Cardio'];

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Índice de búsqueda armado UNA vez y ya ordenado (traducidos primero, luego A-Z).
// Buscar solo filtra: nada de ordenar 1.324 ejercicios en cada letra que escribes.
type Indexed = { e: Exercise; text: string; key: string };
let INDEX: Indexed[] | null = null;
function index(): Indexed[] {
  if (INDEX) return INDEX;
  INDEX = allExercises()
    .filter((e) => !e.hidden)
    .map((e) => {
      const translated = !e.nameEn || e.name !== e.nameEn[0].toUpperCase() + e.nameEn.slice(1);
      // Primero lo del gimnasio (sus máquinas y videos), luego los traducidos, luego A-Z.
      const rank = e.custom || e.video ? '0' : translated ? '1' : '2';
      return {
        e,
        text: normalize(`${e.name} ${e.nameEn} ${e.target} ${e.equipment} ${e.bodyPart} ${e.gymNotes ?? ''}`),
        key: rank + normalize(e.name),
      };
    })
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return INDEX;
}

/** Busca por nombre (español o inglés), músculo o equipo. Los ejercicios traducidos salen primero. */
export function searchExercises(query: string, bodyPart: string | null, _v?: number): Exercise[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const out: Exercise[] = [];
  for (const r of index()) {
    if (bodyPart && r.e.bodyPart !== bodyPart) continue;
    if (words.every((w) => r.text.includes(w))) out.push(r.e);
  }
  return out;
}

/** Descarga los GIF a la caché del teléfono para que abran al instante (y sin señal después). */
export function prefetchGifs(ids: string[]) {
  if (!DEMO_MEDIA) return;
  const urls = ids
    .filter((id) => mediaFor(id).source === 'gif')
    .map((id) => getExercise(id))
    .filter((e): e is Exercise => !!e?.media)
    .map(gifUrl);
  if (urls.length) Image.prefetch(urls, 'disk').catch(() => {});
}
