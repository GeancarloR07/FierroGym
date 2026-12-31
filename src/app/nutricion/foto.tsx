import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Tap, Txt } from '@/components/ui';
import { getFood } from '@/data/foods';
import { attachPhoto, logPlanned } from '@/db/nutrition';
import { notify } from '@/lib/ask';
import { slotName, type Slot } from '@/lib/nutrition';
import { dropMealPhoto, keepMealPhoto, tooHeavy } from '@/nutrition/photo';
import { refreshMealReminders } from '@/nutrition/reminders';
import { useNutrition } from '@/nutrition/state';
import { useSync } from '@/sync/provider';
import { colors, column, spacing } from '@/theme';

/**
 * Foto de una comida: un solo toque. Queda guardada y la comida, cumplida.
 * Se toma aquí mismo, sin galería: la foto es de este momento. Con `attach` la comida ya estaba registrada.
 */
export default function FotoComida() {
  const { date, slot, option, attach } = useLocalSearchParams<{ date: string; slot: Slot; option?: string; attach?: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { session, syncNow } = useSync();
  const { plan } = useNutrition();
  const [perm, ask] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const name = slotName(slot);

  if (!perm) return <View style={{ flex: 1, backgroundColor: colors.carbon }} />;
  if (!perm.granted) {
    return (
      <View style={{ ...column, flex: 1, padding: spacing[6], gap: spacing[4], justifyContent: 'center' }}>
        <Txt variant="titulo">Para la foto falta la cámara</Txt>
        <Txt style={{ color: colors.inkMuted }}>La foto solo la ve el equipo de tu gimnasio y se borra sola a los 30 días. No va a tu galería.</Txt>
        {perm.canAskAgain ? <Button title="Dar permiso" variant="primary" onPress={ask} /> : <Button title="Abrir los ajustes" variant="primary" onPress={() => Linking.openSettings()} />}
        <Button title="Ahora no" variant="ghost" onPress={() => router.back()} />
      </View>
    );
  }

  async function shoot() {
    const uid = session?.user.id;
    if (!cam.current || busy || !uid) return;
    setBusy(true);
    try {
      const takenAt = new Date().toISOString();
      let pic = await cam.current.takePictureAsync({ quality: 0.6, imageType: 'jpg' });
      if (pic?.uri && tooHeavy(pic.uri)) pic = await cam.current.takePictureAsync({ quality: 0.2 });
      if (!pic?.uri) throw new Error('sin foto');
      const path = await keepMealPhoto(pic.uri, uid, date);
      if (!attach) {
        const meal = plan?.meals.find((m) => m.slot === slot);
        if (meal) await logPlanned(db, date, meal, 'ok', Number(option) || 0, getFood);
      }
      const prev = await attachPhoto(db, date, slot, path, takenAt);
      if (prev) dropMealPhoto(prev);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      refreshMealReminders(db);
      syncNow();
      router.back();
    } catch {
      setBusy(false);
      notify('No se pudo guardar la foto', 'Inténtalo otra vez. Si sigue pasando, registra la comida sin foto.');
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.carbon }}>
      <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" pictureSize="1280x720" onCameraReady={() => setReady(true)} />
      <View style={[styles.top, { paddingTop: insets.top + spacing[2] }]}>
        <IconButton name="close" label="Cerrar sin tomar la foto" onPress={() => router.back()} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Txt variant="subtitulo">{name}</Txt>
          <Txt variant="caption" style={{ color: colors.ink }}>Que se vea todo el plato, desde arriba</Txt>
        </View>
        <View style={{ width: 48 }} />
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + spacing[4] }]}>
        <Tap onPress={shoot} disabled={!ready || busy} accessibilityRole="button" accessibilityLabel={`Tomar la foto de ${name.toLowerCase()}`} style={styles.shutter} pressedStyle={{ transform: [{ scale: 0.9 }] }}>
          <View style={[styles.inner, !ready && { opacity: 0.4 }]}>{busy ? <ActivityIndicator color={colors.onBrasa} /> : null}</View>
        </Tap>
        <Txt variant="caption" style={{ color: colors.ink }}>{attach ? 'Solo la ve el equipo de tu gimnasio' : 'Al tomarla, la comida queda cumplida'}</Txt>
      </View>
    </View>
  );
}

const VEIL = 'rgba(17,17,16,0.6)';
const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[2], paddingBottom: spacing[2], backgroundColor: VEIL },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', gap: spacing[2], paddingTop: spacing[4], backgroundColor: VEIL },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  inner: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.brasa, alignItems: 'center', justifyContent: 'center' },
});
