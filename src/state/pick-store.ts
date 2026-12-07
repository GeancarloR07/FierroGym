// Puente simple entre el selector de ejercicios y el editor del entrenador
// (ese editor guarda en la nube, no en el celular, así que no puede leer de SQLite).
let picked: string[] | null = null;

export function setPicked(ids: string[]) {
  picked = ids;
}

/** Devuelve lo elegido una sola vez (y lo borra). */
export function takePicked(): string[] | null {
  const p = picked;
  picked = null;
  return p;
}
