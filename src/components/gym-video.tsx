import { Image } from 'expo-image';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, IconButton, Tap, Txt } from '@/components/ui';
import { useMediaUri } from '@/gym/media';
import type { Video } from '@/lib/media';
import { colors, radius, spacing } from '@/theme';

// Todos los videos y GIF se ven igual: un cuadro 1:1 recortado al centro, en bucle y sin sonido.
// Al tocarlo se abre a pantalla completa, sin recortar y con pausa.

const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

// En web <video> no se estira solo con los bordes: sin el 100 % se ve recortado desde arriba.
const VIDEO = { ...FILL, width: '100%', height: '100%' } as const;

const autoplay = (p: VideoPlayer) => {
  p.loop = true;
  p.muted = true;
  p.play();
};

/** El cuadro 1:1. Con `onPress`, toda el área se toca. */
export function MediaFrame({ children, onPress, label }: { children: ReactNode; onPress?: () => void; label?: string }) {
  return onPress ? (
    <Tap onPress={onPress} haptic={false} pressedStyle={{ opacity: 0.85 }} accessibilityRole="button" accessibilityLabel={label} style={styles.frame}>
      {children}
      <View style={styles.zoom}>
        <Icon name="expand" size={18} />
      </View>
    </Tap>
  ) : (
    <View style={styles.frame} accessibilityLabel={label}>{children}</View>
  );
}

/** Video de un ejercicio (del gimnasio, de la persona o del catálogo base). Mientras baja muestra la portada. */
export function GymVideo({ video, label }: { video: Video; label: string }) {
  const { uri, failed } = useMediaUri(video.path);
  const posterUri = useMediaUri(video.poster).uri;
  const [open, setOpen] = useState(false);
  return (
    <>
      <MediaFrame onPress={uri ? () => setOpen(true) : undefined} label={uri ? `${label}. Toca para verlo en grande` : label}>
        {posterUri ? <Image source={{ uri: posterUri }} style={FILL} contentFit="cover" /> : null}
        {uri ? <Player key={uri} uri={uri} fit="cover" /> : null}
        {!uri ? (
          <View style={[FILL, styles.center]}>
            {failed ? (
              <Txt variant="caption" style={{ color: colors.ink, textAlign: 'center' }}>
                Sin señal: el video se ve cuando haya internet. Después queda guardado.
              </Txt>
            ) : (
              <ActivityIndicator color={colors.brasa} />
            )}
          </View>
        ) : null}
      </MediaFrame>
      {uri ? (
        <FullScreen visible={open} onClose={() => setOpen(false)}>
          <FullVideo uri={uri} label={label} />
        </FullScreen>
      ) : null}
    </>
  );
}

/** Un video que todavía no se ha subido, en el mismo cuadro en que lo verán los demás. */
export function LocalVideo({ uri }: { uri: string }) {
  return (
    <MediaFrame>
      <Player key={uri} uri={uri} fit="cover" />
    </MediaFrame>
  );
}

/** GIF de prueba, en el mismo cuadro. */
export function GifMedia({ uri, placeholder, label }: { uri: string; placeholder?: number; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <MediaFrame onPress={() => setOpen(true)} label={`${label}. Toca para verlo en grande`}>
        <Image source={{ uri }} placeholder={placeholder} cachePolicy="disk" contentFit="cover" style={[FILL, { backgroundColor: colors.ink }]} />
      </MediaFrame>
      <FullScreen visible={open} onClose={() => setOpen(false)}>
        <FullGif uri={uri} label={label} />
      </FullScreen>
    </>
  );
}

function Player({ uri, fit }: { uri: string; fit: 'cover' | 'contain' }) {
  const player = useVideoPlayer(uri, autoplay);
  return <VideoView player={player} style={VIDEO} contentFit={fit} nativeControls={false} pointerEvents="none" />;
}

function FullScreen({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {visible ? children : null}
        <View style={{ position: 'absolute', top: insets.top + spacing[2], right: spacing[3] }}>
          <IconButton name="close" label="Cerrar" filled onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function FullVideo({ uri, label }: { uri: string; label: string }) {
  const player = useVideoPlayer(uri, autoplay);
  const [paused, setPaused] = useState(false);
  return (
    <PauseArea
      label={label}
      paused={paused}
      onToggle={() => {
        if (paused) player.play();
        else player.pause();
        setPaused(!paused);
      }}>
      <VideoView player={player} style={VIDEO} contentFit="contain" nativeControls={false} pointerEvents="none" />
    </PauseArea>
  );
}

function FullGif({ uri, label }: { uri: string; label: string }) {
  const ref = useRef<Image>(null);
  const [paused, setPaused] = useState(false);
  const image = <Image ref={ref} source={{ uri }} cachePolicy="disk" contentFit="contain" style={FILL} />;
  if (Platform.OS === 'web') return <View style={{ flex: 1 }}>{image}</View>; // el navegador no deja pausar un GIF
  return (
    <PauseArea
      label={label}
      paused={paused}
      onToggle={() => {
        if (paused) ref.current?.startAnimating();
        else ref.current?.stopAnimating();
        setPaused(!paused);
      }}>
      {image}
    </PauseArea>
  );
}

function PauseArea({ label, paused, onToggle, children }: { label: string; paused: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <Tap onPress={onToggle} haptic={false} pressedStyle={{ opacity: 1 }} accessibilityRole="button" accessibilityLabel={`${label}. Toca para ${paused ? 'seguir' : 'pausar'}`} style={{ flex: 1 }}>
      {children}
      {paused ? (
        <View style={[FILL, styles.center]}>
          <View style={styles.pause}>
            <Icon name="play" size={34} />
          </View>
        </View>
      ) : null}
    </Tap>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 380, alignSelf: 'center', aspectRatio: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000' },
  center: { alignItems: 'center', justifyContent: 'center', padding: spacing[4] },
  zoom: { position: 'absolute', right: spacing[2], bottom: spacing[2], padding: 6, borderRadius: radius.md, backgroundColor: 'rgba(0,0,0,0.55)' },
  pause: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
});
