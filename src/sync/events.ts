// Avisos internos entre la base local y la sincronización (sin dependencias: se usa en pruebas).

type Fn = () => void;
const local = new Set<Fn>();
const remote = new Set<Fn>();

/** Algo cambió en este celular: la sincronización sube los cambios en unos segundos. */
export function notifyLocalChange() {
  local.forEach((f) => f());
}
export function onLocalChange(f: Fn) {
  local.add(f);
  return () => {
    local.delete(f);
  };
}

/** Llegaron datos de la nube: las pantallas se recargan. */
export function notifyRemoteChange() {
  remote.forEach((f) => f());
}
export function onRemoteChange(f: Fn) {
  remote.add(f);
  return () => {
    remote.delete(f);
  };
}
