import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { useMediaUri } from '@/gym/media';
import { colors, radius, spacing } from '@/theme';

/**
 * Video del ejercicio grabado en el gimnasio: se repite solo y sin sonido, como un GIF.
 * Mientras baja muestra la portada; después queda guardado en el celular.
 */
export function GymVideo({ path, poster, label }: { path: string; poster: string | null; label: string }) {
  const { uri, failed } = useMediaUri(path);
  const posterUri = useMediaUri(poster).uri;
  return (
    <View style={styles.box}>
      {uri ? (
        <Player key={uri} uri={uri} label={label} />
      ) : posterUri ? (
        <Image source={{ uri: posterUri }} style={StyleSheet.absoluteFill} contentFit="contain" />
      ) : null}
      {!uri ? (
        <View style={styles.overlay}>
          {failed ? (
            <Txt variant="caption" style={{ color: colors.ink, textAlign: 'center' }}>
              Sin señal: el video se ve cuando haya internet. Después queda guardado.
            </Txt>
          ) : (
            <ActivityIndicator color={colors.brasa} />
          )}
        </View>
      ) : null}
    </View>
  );
}

function Player({ uri, label }: { uri: string; label: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} accessibilityLabel={label} />;
}

const styles = StyleSheet.create({
  box: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#000', borderRadius: radius.lg, overflow: 'hidden' },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: spacing[4] },
});
