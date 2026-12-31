// A dónde va la pantalla después de cada serie. Un ejercicio a la vez: la app decide el siguiente
// paso y la persona solo levanta. Todo es puro para poder probarlo sin teléfono.
import type { SetType } from './prefill';

export type FlowSet = { id: string; type: SetType; done: boolean };
export type FlowExercise = { id: string; supersetGroup: string | null; sets: FlowSet[] };
/** `setId` en null: el ejercicio ya no tiene series por hacer (o todavía no tiene series). */
export type Focus = { weId: string; setId: string | null };

const isWarmup = (s: FlowSet) => s.type === 'warmup';

/** Primera serie de trabajo sin hacer. Las aproximaciones no mandan: se hacen si la persona las toca. */
export function pendingWork<S extends FlowSet>(e: { sets: S[] }, exceptId?: string): S | undefined {
  return e.sets.find((s) => !s.done && !isWarmup(s) && s.id !== exceptId);
}

const focusOn = (e: FlowExercise, exceptId?: string): Focus => ({ weId: e.id, setId: pendingWork(e, exceptId)?.id ?? null });

export function firstPending(exercises: FlowExercise[]): Focus | null {
  const e = exercises.find((x) => pendingWork(x));
  return e ? focusOn(e) : null;
}

/** El siguiente ejercicio por hacer después de este: primero los de más abajo y luego los que saltó. */
export function upcoming(exercises: FlowExercise[], weId: string): string | null {
  const i = exercises.findIndex((e) => e.id === weId);
  const order = [...exercises.slice(i + 1), ...exercises.slice(0, Math.max(0, i))];
  return order.find((e) => pendingWork(e))?.id ?? null;
}

/**
 * Al completar una serie: a cuál sigue y si se descansa.
 * `focus` en null = no queda nada por hacer en todo el entreno.
 */
export function afterSet(exercises: FlowExercise[], weId: string, setId: string): { focus: Focus | null; rest: 'warmup' | 'normal' | 'none' } {
  const we = exercises.find((e) => e.id === weId)!;
  const set = we.sets.find((s) => s.id === setId)!;
  const elsewhere = (): Focus | null => {
    const id = upcoming(exercises, weId);
    return id ? focusOn(exercises.find((e) => e.id === id)!) : null;
  };

  // Aproximación: sigue la próxima aproximación o la primera serie de trabajo.
  if (isWarmup(set)) {
    const next = we.sets.find((s) => isWarmup(s) && !s.done && s.id !== setId) ?? pendingWork(we);
    return { focus: next ? { weId, setId: next.id } : elsewhere(), rest: 'warmup' };
  }

  // Superserie: se pasa al siguiente del grupo sin descansar; se descansa al cerrar la vuelta.
  const group = we.supersetGroup ? exercises.filter((e) => e.supersetGroup === we.supersetGroup) : [];
  if (group.length > 1) {
    const gi = group.indexOf(we);
    const ahead = group.slice(gi + 1).find((e) => pendingWork(e));
    if (ahead) return { focus: focusOn(ahead), rest: 'none' };
    const again = group.find((e) => pendingWork(e, setId));
    return { focus: again ? focusOn(again, setId) : elsewhere(), rest: 'normal' };
  }

  if (pendingWork(we, setId)) return { focus: focusOn(we, setId), rest: 'normal' };
  return { focus: elsewhere(), rest: 'normal' };
}

/** Cuánto va de un ejercicio, sin contar aproximaciones. */
export function progressOf(e: { sets: FlowSet[] }) {
  const work = e.sets.filter((s) => !isWarmup(s));
  const done = work.filter((s) => s.done).length;
  return { done, total: work.length, complete: work.length > 0 && done === work.length };
}
