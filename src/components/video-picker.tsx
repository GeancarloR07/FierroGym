import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';

import { VIDEO_LIMITS } from '@/gym/media';
import { notify } from '@/lib/ask';
import { takeRecorded } from '@/state/recorded-store';
import { spacing } from '@/theme';
import { Button, Txt } from './ui';

/** Un video nuevo, grabado o de la galería. No se sube hasta que la persona guarda. */
export function useNewVideo() {
  const [uri, setUri] = useState<string | null>(null);

  // Al volver de grabar, el video llega aquí.
  useFocusEffect(
    useCallback(() => {
      const recorded = takeRecorded();
      if (recorded) setUri(recorded);
    }, []),
  );

  async function pick() {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsEditing: true, // en iPhone permite recortar
      videoMaxDuration: VIDEO_LIMITS.seconds,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium, // en iPhone lo comprime
    });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    if (a.duration && a.duration > (VIDEO_LIMITS.seconds + 1) * 1000) {
      return notify('Video muy largo', `Debe durar máximo ${VIDEO_LIMITS.seconds} segundos. Recórtalo o grábalo desde Fierro.`);
    }
    if (a.fileSize && a.fileSize > VIDEO_LIMITS.maxBytes) {
      return notify('Video muy pesado', 'Grábalo desde Fierro: queda en 2 a 4 MB y carga rápido en cualquier celular.');
    }
    setUri(a.uri);
  }

  return { uri, pick, clear: () => setUri(null) };
}

/** Grabar o escoger de la galería. `primary` = es la acción principal de la pantalla. */
export function VideoButtons({ again, onPick }: { again: boolean; onPick: () => void }) {
  return (
    <View style={{ gap: spacing[2] }}>
      <View style={{ flexDirection: 'row', gap: spacing[2] }}>
        {Platform.OS !== 'web' ? (
          <Button title={again ? 'Grabar otro' : 'Grabar video'} icon="video" onPress={() => router.push('/biblioteca/grabar')} style={{ flex: 1 }} />
        ) : null}
        <Button title="De la galería" icon="gallery" onPress={onPick} style={{ flex: 1 }} />
      </View>
      <Txt variant="caption">De lado, con todo el movimiento dentro del cuadro y buena luz. Máximo {VIDEO_LIMITS.seconds} segundos, sin sonido.</Txt>
    </View>
  );
}
