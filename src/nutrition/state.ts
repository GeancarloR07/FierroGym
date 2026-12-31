import type { SQLiteDatabase } from 'expo-sqlite';

import { useCatalogVersion } from '@/gym/version';
import { isActive, type Access, type NutritionPlan } from '@/lib/nutrition';
import { getLocal, setLocal } from '@/sync/engine';

// Lo que decide el entrenador (acceso y plan). Se baja completo y queda guardado: funciona sin señal.
// El celular nunca lo escribe: si alguien lo cambiara aquí, el servidor igual no le abre nada.

type Saved = { access: Access; rev: number; plan: NutritionPlan | null };
/** `plan` ausente = no ha cambiado desde la versión que ya tenemos. */
export type RemoteNutrition = { access: Access; rev: number; plan?: NutritionPlan | null };

const EMPTY: Saved = { access: { active: false }, rev: 0, plan: null };
let STATE: Saved = EMPTY;

/** Al abrir la app: lo que ya está guardado en el celular. */
export async function loadNutrition(db: SQLiteDatabase) {
  const raw = await getLocal(db, 'sync_nutrition');
  try {
    STATE = raw ? (JSON.parse(raw) as Saved) : EMPTY;
  } catch {
    STATE = EMPTY;
  }
}

/** Trae el acceso y, si cambió, el plan. Devuelve true si algo cambió. */
export async function syncNutrition(db: SQLiteDatabase, fetch: (since: number) => Promise<RemoteNutrition>): Promise<boolean> {
  await loadNutrition(db);
  const res = await fetch(STATE.rev);
  const next: Saved = { access: res.access, rev: res.rev, plan: res.plan === undefined ? STATE.plan : res.plan };
  if (JSON.stringify(next) === JSON.stringify(STATE)) return false;
  await setLocal(db, 'sync_nutrition', JSON.stringify(next));
  STATE = next;
  return true;
}

export function clearNutrition() {
  STATE = EMPTY;
}

export function getNutrition(_v?: number) {
  return { access: STATE.access, plan: STATE.plan, active: isActive(STATE.access) };
}

/** Acceso y plan de la persona; se actualiza cuando llega algo de la nube. */
export function useNutrition() {
  return getNutrition(useCatalogVersion());
}
