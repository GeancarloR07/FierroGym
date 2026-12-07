import { CameraView, useCameraPermissions } from 'expo-camera';
import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Silhouette } from '@/components/silhouette';
import { Button, Chip, IconButton, Tap, Txt } from '@/components/ui';
import { addPhoto, POSES, syncAchievements, type Pose } from '@/db/progress';
import { photoUri, savePhoto } from '@/lib/photos';
import { scheduleReeval } from '@/state/reminders';
import { useSettings } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

/**
 * Fotos de progreso: 3 poses, con la silueta guía encima para repetir siempre el mismo encuadre.
 * Se guardan dentro de la app (no en la galería).
 */
export default function Camara() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [facing, setFacing] = useState<'front' | 'back'>('back');
  const [timer, setTimer] = useState(true);
  const [count, setCount] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [shots, setShots] = useState<Partial<Record<Pose, string>>>({});
  const [session] = useState(() => randomUUID());
  const [takenAt] = useState(() => new Date().toISOString());
  const [busy, setBusy] = useState(false);
  const pose = POSES[step];

  useEffect(() => {
    if (count == null) return;
    if (count === 0) {
      setCount(null);
      shoot();
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    const t = setTimeout(() => setCount(count - 1), 1000);
    return () => clearTimeout(t);
  }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!perm) return <View style={{ flex: 1, backgroundColor: colors.carbon }} />;
  if (!perm.granted) {
    return (
      <View style={{ flex: 1, padding: spacing[6], gap: spacing[4], justifyContent: 'center' }}>
        <Txt variant="subtitulo">Necesitamos la cámara</Txt>
        <Txt style={{ color: colors.inkMuted }}>Las fotos se guardan solo dentro de Fierro, en tu celular. No van a la galería ni a internet.</Txt>
        <Button title="Dar permiso" variant="primary" onPress={requestPerm} />
      </View>
    );
  }

  async function shoot() {
    if (!cam.current || busy) return;
    setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.7, skipProcessing: false });
      if (pic?.uri) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        const rel = savePhoto(pic.uri, session, pose.key);
        await addPhoto(db, session, pose.key, rel, takenAt);
        const next = { ...shots, [pose.key]: rel };
        setShots(next);
        if (step < POSES.length - 1) setStep(step + 1);
        else await finish();
      }
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (settings) {
      await scheduleReeval(db, new Date(), settings.reevalWeeks);
      await syncAchievements(db, settings.weeklyGoal);
    }
    router.replace('/cuerpo/fotos');
  }

  const frameH = height - insets.top - insets.bottom - 220;
  const frameW = Math.min(width - spacing[8], frameH * 0.6);

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <Stack.Screen options={{ headerShown: false }} />
      <CameraView ref={cam} style={StyleSheet.absoluteFill} facing={facing} mirror={facing === 'front'} />
      <View style={[styles.top, { paddingTop: insets.top + spacing[2] }]}>
        <IconButton name="close" label="Cerrar" onPress={() => (Object.keys(shots).length ? finish() : router.back())} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Txt variant="subtitulo">
            {pose.label} · {step + 1}/3
          </Txt>
          <Txt variant="caption" style={{ color: colors.ink }}>{pose.hint}</Txt>
        </View>
        <IconButton name="flip" label="Cambiar de cámara" onPress={() => setFacing(facing === 'back' ? 'front' : 'back')} />
      </View>

      <View pointerEvents="none" style={styles.center}>
        <Silhouette pose={pose.key} width={frameW} height={frameH} />
        {count != null ? (
          <Txt variant="numeroXl" style={{ position: 'absolute', fontSize: 120, lineHeight: 120 }}>
            {count}
          </Txt>
        ) : null}
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing[4] }]}>
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          {POSES.map((p, i) => (
            <View key={p.key} style={styles.thumbBox}>
              {shots[p.key] ? (
                <Image source={{ uri: photoUri(shots[p.key]!) }} style={{ width: 44, height: 58 }} contentFit="cover" />
              ) : (
                <Txt variant="caption" style={{ color: i === step ? colors.brasa : colors.inkMuted }}>{p.label}</Txt>
              )}
            </View>
          ))}
        </View>
        <Tap
          onPress={() => (timer ? setCount(3) : shoot())}
          disabled={busy || count != null}
          accessibilityRole="button"
          accessibilityLabel={timer ? 'Tomar foto en 3 segundos' : 'Tomar foto'}
          style={styles.shutter}
          pressedStyle={{ transform: [{ scale: 0.9 }], backgroundColor: colors.brasaPress }}>
          <View style={styles.shutterInner} />
        </Tap>
        <Chip label={timer ? '3 s' : 'Sin espera'} selected={timer} onPress={() => setTimer(!timer)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[2], backgroundColor: 'rgba(17,17,16,0.6)', paddingBottom: spacing[2] },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing[4],
    paddingTop: spacing[4],
    backgroundColor: 'rgba(17,17,16,0.6)',
  },
  thumbBox: { width: 44, height: 58, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.yunque, alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.brasa },
});
