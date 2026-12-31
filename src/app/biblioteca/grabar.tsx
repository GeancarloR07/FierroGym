import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, Stack } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LocalVideo } from '@/components/gym-video';
import { Button, IconButton, Tap, Txt } from '@/components/ui';
import { VIDEO_LIMITS } from '@/gym/media';
import { setRecorded } from '@/state/recorded-store';
import { colors, fonts, spacing } from '@/theme';

/**
 * Grabar el video de un ejercicio. Liviano por diseño: 720p, sin sonido, máximo 20 s
 * (2 a 4 MB). Así sube rápido y carga rápido en el celular de cada miembro.
 */
export default function Grabar() {
  const insets = useSafeAreaInsets();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [uri, setUri] = useState<string | null>(null);
  /** 3, 2, 1… antes de grabar: tiempo para soltar el celular o avisar. */
  const [countdown, setCountdown] = useState<number | null>(null);
  const { width } = useWindowDimensions();

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const t = setInterval(() => setSeconds(Math.min(VIDEO_LIMITS.seconds, Math.floor((Date.now() - started) / 1000))), 250);
    return () => clearInterval(t);
  }, [recording]);

  useEffect(() => {
    if (countdown == null) return;
    if (countdown === 0) {
      setCountdown(null);
      start();
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    const t = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    if (!cam.current) return;
    setSeconds(0);
    setRecording(true);
    try {
      const res = await cam.current.recordAsync({
        maxDuration: VIDEO_LIMITS.seconds,
        maxFileSize: VIDEO_LIMITS.maxBytes,
        ...(Platform.OS === 'ios' ? { codec: 'avc1' as const } : {}), // H.264: se ve en cualquier celular
      });
      if (res?.uri) setUri(res.uri);
    } finally {
      setRecording(false);
    }
  }

  if (!perm) return <View style={styles.screen} />;
  if (!perm.granted) {
    return (
      <View style={[styles.screen, { padding: spacing[6], justifyContent: 'center', gap: spacing[3] }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Txt variant="subtitulo">Permiso de cámara</Txt>
        <Txt style={{ color: colors.inkMuted }}>Para grabar el video del ejercicio. No se graba sonido.</Txt>
        <Button title="Dar permiso" variant="primary" onPress={requestPerm} />
        <Button title="Volver" variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }

  if (uri) return <Review uri={uri} onRetry={() => setUri(null)} />;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <CameraView
        ref={cam}
        style={StyleSheet.absoluteFill}
        mode="video"
        facing="back"
        mute
        videoQuality="720p"
        videoBitrate={VIDEO_LIMITS.bitrate}
      />
      {/* Lo que quede dentro del cuadro es lo que se ve en la app; lo de afuera, oscurecido. */}
      <View style={[styles.guide, { pointerEvents: 'none' }]}>
        <View style={styles.shade} />
        <View style={[styles.square, { width, height: width }]}>
          {countdown ? <Txt style={styles.countdown}>{countdown}</Txt> : null}
        </View>
        <View style={styles.shade} />
      </View>
      <View style={[styles.top, { paddingTop: insets.top + spacing[2] }]}>
        {!recording ? <IconButton name="close" label="Cerrar" onPress={() => router.back()} /> : null}
        <Txt style={styles.hint}>Que todo el movimiento quede dentro del cuadro. Máximo {VIDEO_LIMITS.seconds} s.</Txt>
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing[6] }]}>
        <Txt style={styles.timer}>
          0:{String(seconds).padStart(2, '0')} / 0:{VIDEO_LIMITS.seconds}
        </Txt>
        <Tap
          onPress={recording ? () => cam.current?.stopRecording() : () => setCountdown(countdown == null ? 3 : null)}
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Detener grabación' : countdown != null ? 'Cancelar' : 'Empezar a grabar'}
          style={styles.shutter}>
          <View style={recording ? styles.stopIcon : styles.recIcon} />
        </Tap>
        <Txt variant="caption" style={{ color: colors.ink }}>
          {recording ? 'Toca para terminar' : countdown != null ? 'Toca para cancelar' : 'Toca para grabar'}
        </Txt>
      </View>
    </View>
  );
}

function Review({ uri, onRetry }: { uri: string; onRetry: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing[3], padding: spacing[4] }}>
        <Txt variant="subtitulo" style={{ textAlign: 'center' }}>Así lo verán tus miembros</Txt>
        <LocalVideo uri={uri} />
        <Txt variant="caption" style={{ textAlign: 'center' }}>¿Se ve todo el movimiento? Si algo quedó por fuera, repítelo desde más lejos.</Txt>
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing[6], flexDirection: 'row', gap: spacing[3], paddingHorizontal: spacing[4] }]}>
        <Button title="Repetir" variant="secondary" onPress={onRetry} style={{ flex: 1 }} />
        <Button
          title="Usar este video"
          variant="primary"
          onPress={() => {
            setRecorded(uri);
            router.back();
          }}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing[3] },
  guide: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  square: { borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  countdown: { color: colors.ink, fontFamily: fonts.display, fontSize: 140, lineHeight: 150, textShadowColor: '#000', textShadowRadius: 12 },
  hint: { flex: 1, color: colors.ink, textShadowColor: '#000', textShadowRadius: 6 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', gap: spacing[2] },
  timer: { color: colors.ink, fontFamily: fonts.display, fontSize: 28, textShadowColor: '#000', textShadowRadius: 6 },
  shutter: { width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  recIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.brasa },
  stopIcon: { width: 30, height: 30, borderRadius: 6, backgroundColor: colors.brasa },
});
