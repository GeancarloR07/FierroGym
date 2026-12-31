import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { localPhoto, type LocalFiles } from '@/sync/meal-photos';
import { supabase, supabaseMealFiles } from '@/sync/supabase';

const isWeb = Platform.OS === 'web';

/** Las fotos de comidas de este celular. */
export const mealPhotoFiles: LocalFiles = {
  uri(local) {
    if (isWeb) return null;
    const f = new File(Paths.document, local);
    return f.exists ? f.uri : null;
  },
  remove(local) {
    if (isWeb) return;
    try {
      const f = new File(Paths.document, local);
      if (f.exists) f.delete();
    } catch {
      // si ya no está, no pasa nada
    }
  },
};

/** La nube recibe fotos de hasta 1 MB. Si la cámara no respetó el tamaño pedido, hay que repetirla más liviana. */
export function tooHeavy(uri: string): boolean {
  return !isWeb && (new File(uri).size ?? 0) > 950_000;
}

/** Guarda la foto recién tomada y devuelve su ruta. En el celular sube después; en la web, de una vez. */
export async function keepMealPhoto(uri: string, userId: string, date: string): Promise<string> {
  const path = `${userId}/${date}/${Date.now()}-${randomUUID().replace(/-/g, '').slice(0, 8)}.jpg`;
  if (isWeb) {
    await supabaseMealFiles.upload(path, uri);
    return path;
  }
  const dest = new File(Paths.document, localPhoto(path));
  new Directory(Paths.document, 'comidas', date).create({ intermediates: true, idempotent: true });
  new File(uri).copy(dest);
  return path;
}

/** La foto se cambió por otra o se deshizo la comida. En el celular, la de la nube la borra la próxima sincronización. */
export function dropMealPhoto(path: string) {
  mealPhotoFiles.remove(localPhoto(path));
  if (isWeb) supabaseMealFiles.remove(path).catch(() => {});
}

const urls = new Map<string, { url: string; until: number }>();
async function photoUri(path: string): Promise<string> {
  const mine = mealPhotoFiles.uri(localPhoto(path));
  if (mine) return mine;
  const hit = urls.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const sb = supabase();
  if (!sb) throw new Error('Sin nube');
  const { data, error } = await sb.storage.from('nutricion').createSignedUrl(path, 3600);
  if (error || !data) throw error ?? new Error('Sin enlace');
  urls.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

/** Dirección de la foto: la del celular si está; si no, un enlace que dura una hora. */
export function useMealPhoto(path: string): { uri: string | null; failed: boolean } {
  const [state, setState] = useState<{ path: string; uri: string | null; failed: boolean }>({ path, uri: null, failed: false });
  useEffect(() => {
    let alive = true;
    photoUri(path).then(
      (uri) => alive && setState({ path, uri, failed: false }),
      () => alive && setState({ path, uri: null, failed: true }),
    );
    return () => {
      alive = false;
    };
  }, [path]);
  return state.path === path ? state : { uri: null, failed: false };
}
