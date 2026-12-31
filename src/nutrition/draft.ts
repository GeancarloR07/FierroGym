import type { SQLiteDatabase } from 'expo-sqlite';
import { useSyncExternalStore } from 'react';

import type { BodyData, Draft, PlanMeal, Slot } from '@/lib/nutrition';
import { setLocal, getLocal } from '@/sync/engine';

// El plan que el entrenador está armando. Vive fuera de las pantallas porque se arma entre varias
// (metas, cada comida, alimentos) y queda guardado en el celular: si entra una llamada, no se pierde.

export type Editing = {
  /** La persona, o `plantilla:<id>`. */
  key: string;
  member: string | null;
  first: string;
  draft: Draft;
  /** Como estaba al abrir: para saber si hay cambios. */
  base: string;
  /** Se recuperó algo que quedó sin enviar. */
  restored: boolean;
  isNew: boolean;
  body: BodyData | null;
  allergies: string | null;
  /** Lo demás que no come o le cae mal. */
  avoid: string | null;
};

const keyOf = (key: string) => `sync_plan_draft:${key}`;
let STATE: Editing | null = null;
let DB: SQLiteDatabase | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** Empieza a editar. Si quedó algo sin enviar de esta misma persona, sigue ahí. */
export async function openDraft(db: SQLiteDatabase, e: Omit<Editing, 'base' | 'restored'>) {
  DB = db;
  const base = JSON.stringify(e.draft);
  let draft = e.draft;
  if (STATE?.key === e.key) draft = STATE.draft;
  else {
    try {
      draft = (JSON.parse((await getLocal(db, keyOf(e.key))) ?? 'null') as Draft | null) ?? draft;
    } catch {
      // Lo guardado no se entiende: se empieza de lo que hay en la nube.
    }
  }
  STATE = { ...e, draft, base, restored: JSON.stringify(draft) !== base };
  emit();
}

function persist() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (DB && STATE) setLocal(DB, keyOf(STATE.key), JSON.stringify(STATE.draft)).catch(() => {});
  }, 300);
}

export function updateDraft(change: Partial<Draft> | ((d: Draft) => Draft)) {
  if (!STATE) return;
  STATE = { ...STATE, draft: typeof change === 'function' ? change(STATE.draft) : { ...STATE.draft, ...change } };
  persist();
  emit();
}

export function updateMeal(slot: Slot, change: (m: PlanMeal) => PlanMeal) {
  updateDraft((d) => ({ ...d, meals: d.meals.map((m) => (m.slot === slot ? change(m) : m)) }));
}

/** Vuelve a como estaba en la nube. */
export async function resetDraft(db: SQLiteDatabase) {
  if (!STATE) return;
  const { key } = STATE;
  STATE = { ...STATE, draft: JSON.parse(STATE.base) as Draft, restored: false };
  await dropSaved(db, key);
  emit();
}

async function dropSaved(db: SQLiteDatabase, key: string) {
  if (timer) clearTimeout(timer);
  timer = null;
  await setLocal(db, keyOf(key), null);
}

/** Ya se envió. */
export async function closeDraft(db: SQLiteDatabase) {
  const key = STATE?.key;
  STATE = null;
  if (key) await dropSaved(db, key);
  emit();
}

/** Al cerrar sesión: nada pendiente por escribir. */
export function clearDraft() {
  if (timer) clearTimeout(timer);
  timer = null;
  STATE = null;
  emit();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
export function useDraft(): Editing | null {
  return useSyncExternalStore(subscribe, () => STATE, () => STATE);
}
export const getDraft = () => STATE;
export const isDirty = (e: Editing) => JSON.stringify(e.draft) !== e.base;
