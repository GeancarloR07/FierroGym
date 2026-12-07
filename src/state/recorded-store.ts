// Puente entre la cámara y el editor de la biblioteca: el video grabado se entrega una sola vez.
let recorded: string | null = null;

export function setRecorded(uri: string) {
  recorded = uri;
}

export function takeRecorded(): string | null {
  const r = recorded;
  recorded = null;
  return r;
}
