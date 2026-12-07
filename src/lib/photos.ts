import { Directory, File, Paths } from 'expo-file-system';

// Las fotos de progreso viven en la carpeta privada de la app (no en la galería).
// En la base se guarda la ruta RELATIVA: en iOS la carpeta del contenedor cambia entre versiones.

export function photoUri(relative: string): string {
  return new File(Paths.document, relative).uri;
}

export function savePhoto(tempUri: string, sessionId: string, pose: string): string {
  const dir = new Directory(Paths.document, 'fotos', sessionId);
  dir.create({ intermediates: true, idempotent: true });
  const name = `${pose}-${Date.now()}.jpg`;
  const dest = new File(dir, name);
  new File(tempUri).copy(dest);
  return `fotos/${sessionId}/${name}`;
}

export function deletePhotoFiles(relatives: string[]) {
  for (const r of relatives) {
    try {
      const f = new File(Paths.document, r);
      if (f.exists) f.delete();
    } catch {
      // si ya no existe, no pasa nada
    }
  }
}
