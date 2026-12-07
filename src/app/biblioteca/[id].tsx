import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GymVideo } from '@/components/gym-video';
import { Button, Card, Chip, Icon, Row, Txt } from '@/components/ui';
import { baseExercise, BODY_PARTS, currentGym, demoMediaOn, getExercise, gifUrl, gymRow, thumbFor } from '@/data/exercises';
import { syncCatalog } from '@/gym/catalog';
import { newMediaPath, removeGymFiles, uploadGymFile, VIDEO_LIMITS, videoExt } from '@/gym/media';
import { ask, notify } from '@/lib/ask';
import type { ExerciseKind } from '@/lib/rest';
import { takeRecorded } from '@/state/recorded-store';
import { notifyRemoteChange } from '@/sync/events';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';

const KINDS: { key: ExerciseKind; label: string }[] = [
  { key: 'comp', label: 'Compuesto' },
  { key: 'iso', label: 'Aislamiento' },
  { key: 'cardio', label: 'Cardio' },
];

type Saved = { exercise_id: string; replaced: (string | null)[] };

/**
 * Editar un ejercicio del gimnasio. Un solo botón de guardar al final (ley de conexión uniforme):
 * nada se sube hasta que el entrenador lo confirma.
 */
export default function EditarEjercicio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const isNew = id === 'nuevo';
  const ex = isNew ? undefined : getExercise(id);
  const base = isNew ? undefined : baseExercise(id);
  const row = isNew ? undefined : gymRow(id);
  const gym = currentGym();

  const [name, setName] = useState(row?.name ?? (ex?.custom ? ex.name : ''));
  const [notes, setNotes] = useState(row?.notes ?? '');
  const [kind, setKind] = useState<ExerciseKind | null>(row?.kind ?? (isNew ? 'comp' : null));
  const [bodyPart, setBodyPart] = useState(row?.body_part ?? (isNew ? 'Piernas' : null));
  const [equipment, setEquipment] = useState(row?.equipment ?? (isNew ? 'Máquina' : ''));
  const [hidden, setHidden] = useState(row?.hidden ?? false);
  const [newVideo, setNewVideo] = useState<string | null>(null);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null); // si falla la subida, no se crea dos veces

  // Al volver de grabar, el video llega aquí (sin guardar todavía).
  useFocusEffect(
    useCallback(() => {
      const uri = takeRecorded();
      if (uri) {
        setNewVideo(uri);
        setRemoveVideo(false);
      }
    }, []),
  );

  if (!gym || (!isNew && !ex)) {
    return <Txt style={{ padding: spacing[6], color: colors.inkMuted }}>Ejercicio no encontrado o sin gimnasio.</Txt>;
  }

  const kindNow = kind ?? base?.kind ?? 'comp';
  const hasVideo = !removeVideo && (!!newVideo || !!ex?.video);
  const dirty =
    isNew ||
    !!newVideo ||
    removeVideo ||
    name.trim() !== (row?.name ?? (ex?.custom ? ex.name : '')) ||
    notes.trim() !== (row?.notes ?? '') ||
    kind !== (row?.kind ?? null) ||
    hidden !== (row?.hidden ?? false) ||
    (!!ex?.custom && (bodyPart !== row?.body_part || equipment.trim() !== (row?.equipment ?? '')));

  async function pickFromGallery() {
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      allowsEditing: true, // en iPhone permite recortar
      videoMaxDuration: VIDEO_LIMITS.seconds,
      videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium, // en iPhone lo comprime
    });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    if (a.duration && a.duration > (VIDEO_LIMITS.seconds + 1) * 1000) {
      notify('Video muy largo', `Debe durar máximo ${VIDEO_LIMITS.seconds} segundos. Recórtalo o grábalo desde Fierro.`);
      return;
    }
    if (a.fileSize && a.fileSize > VIDEO_LIMITS.maxBytes) {
      notify('Video muy pesado', 'Grábalo desde Fierro: queda en 2 a 4 MB y carga rápido en cualquier celular.');
      return;
    }
    setNewVideo(a.uri);
    setRemoveVideo(false);
  }

  async function poster(uri: string): Promise<string | null> {
    if (Platform.OS === 'web') return null;
    try {
      const { getThumbnailAsync } = await import('expo-video-thumbnails');
      return (await getThumbnailAsync(uri, { time: 1000, quality: 0.6 })).uri;
    } catch {
      return null;
    }
  }

  async function save() {
    setBusy('Guardando…');
    try {
      const patch: Record<string, unknown> = { notes: notes.trim(), hidden };
      if (isNew || ex?.custom) {
        patch.name = name.trim();
        patch.body_part = bodyPart;
        patch.equipment = equipment.trim();
      } else {
        patch.name = name.trim(); // vacío = vuelve al nombre original
      }
      patch.kind = kind;
      let exerciseId = isNew ? createdId : id;
      let toSave: Record<string, unknown> = patch;
      // Un ejercicio nuevo se crea primero (con todo) para tener su carpeta de videos.
      if (!exerciseId) {
        const created = await cloud.rpc<Saved>('gym_save_exercise', { p_exercise_id: null, p_patch: patch });
        exerciseId = created.exercise_id;
        setCreatedId(exerciseId);
        toSave = {}; // ya quedó guardado; solo falta el video (si hay)
      }
      if (newVideo) {
        setBusy('Subiendo video…');
        const vPath = newMediaPath(gym!.id, exerciseId, videoExt(newVideo));
        const pUri = await poster(newVideo);
        const pPath = pUri ? newMediaPath(gym!.id, exerciseId, 'jpg') : null;
        await uploadGymFile(vPath, newVideo);
        if (pUri && pPath) await uploadGymFile(pPath, pUri).catch(() => {});
        toSave = { ...toSave, video_path: vPath, poster_path: pUri && pPath ? pPath : null };
      } else if (removeVideo) {
        toSave = { ...toSave, video_path: null, poster_path: null };
      }
      if (Object.keys(toSave).length) {
        setBusy('Guardando…');
        const saved = await cloud.rpc<Saved>('gym_save_exercise', { p_exercise_id: exerciseId, p_patch: toSave });
        await removeGymFiles(saved.replaced ?? []);
      }
      await syncCatalog(db, (since) => cloud.rpc('gym_catalog', { p_since: since }));
      notifyRemoteChange();
      router.back();
    } catch (e) {
      notify('No se pudo guardar', friendlyError(e).includes('conexión') ? 'Necesitas internet para guardar los cambios del gimnasio.' : friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    ask(
      '¿Dejarlo como venía?',
      'Se quitan el video propio, el nombre y las indicaciones del gimnasio. Vuelve a aparecer si estaba oculto.',
      'Restablecer',
      async () => {
        setBusy('Restableciendo…');
        try {
          const r = await cloud.rpc<{ replaced: (string | null)[] }>('gym_reset_exercise', { p_exercise_id: id });
          await removeGymFiles(r.replaced ?? []);
          await syncCatalog(db, (since) => cloud.rpc('gym_catalog', { p_since: since }));
          notifyRemoteChange();
          router.back();
        } catch (e) {
          notify('No se pudo', friendlyError(e));
        } finally {
          setBusy(null);
        }
      },
      { destructive: true },
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: isNew ? 'Ejercicio nuevo' : 'Editar ejercicio' }} />
      <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[4], paddingBottom: 140 + insets.bottom }} keyboardShouldPersistTaps="handled">
        {/* 1. Video: lo más importante, arriba */}
        <View style={{ gap: spacing[2] }}>
          <Txt variant="label">Video</Txt>
          <View style={styles.media}>
            {newVideo && !removeVideo ? (
              <LocalPreview uri={newVideo} />
            ) : hasVideo && ex?.video ? (
              <GymVideo path={ex.video.path} poster={ex.video.poster} label={`Video de ${ex.name}`} />
            ) : demoMediaOn() && ex?.media ? (
              <Image source={{ uri: gifUrl(ex) }} placeholder={thumbFor(ex.id)} cachePolicy="disk" contentFit="contain" style={{ width: '100%', aspectRatio: 1 }} />
            ) : (
              <View style={styles.empty}>
                <Icon name="video" size={36} color={colors.inkMuted} />
                <Txt variant="caption">Sin video</Txt>
              </View>
            )}
          </View>
          <Txt variant="caption">
            {newVideo && !removeVideo
              ? 'Video nuevo: se sube cuando toques Guardar.'
              : hasVideo
                ? `Video propio de ${gym.name}.`
                : removeVideo
                  ? 'Se quitará el video propio al guardar.'
                  : demoMediaOn() && ex?.media
                    ? 'Ahora se ve el GIF de demostración. Graba el de tu máquina para reemplazarlo.'
                    : 'Graba cómo se hace en tu gimnasio.'}
          </Txt>
          <View style={{ flexDirection: 'row', gap: spacing[2] }}>
            {Platform.OS !== 'web' ? (
              <Button
                title={hasVideo ? 'Grabar otro' : 'Grabar video'}
                icon="video"
                variant={hasVideo ? 'secondary' : 'primary'}
                onPress={() => router.push('/biblioteca/grabar')}
                style={{ flex: 1 }}
              />
            ) : null}
            <Button title="De la galería" icon="gallery" variant="secondary" onPress={pickFromGallery} style={{ flex: 1 }} />
          </View>
          {hasVideo ? (
            <Button
              title={newVideo ? 'Descartar el video nuevo' : 'Quitar el video propio'}
              icon="undo"
              variant="ghost"
              onPress={() => (newVideo ? setNewVideo(null) : setRemoveVideo(true))}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
          <Txt variant="caption">
            Consejo: de lado, que se vea el recorrido completo, buena luz. Máximo {VIDEO_LIMITS.seconds} s, sin sonido. Grabando desde Fierro pesa 2 a 4 MB.
          </Txt>
        </View>

        {/* 2. Nombre e indicaciones */}
        <View style={{ gap: spacing[1] }}>
          <Txt variant="label">Nombre</Txt>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={isNew ? 'Ej: Prensa 45° Titán' : base?.name}
            placeholderTextColor={colors.inkMuted}
            maxLength={80}
            style={styles.input}
            accessibilityLabel="Nombre del ejercicio"
          />
          {!isNew && !ex?.custom ? <Txt variant="caption">Déjalo vacío para usar el nombre original: {base?.name}</Txt> : null}
        </View>
        <View style={{ gap: spacing[1] }}>
          <Txt variant="label">Indicaciones para los miembros</Txt>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Ej: máquina 3 al fondo, asiento en la posición 4, no bloquees las rodillas"
            placeholderTextColor={colors.inkMuted}
            maxLength={500}
            multiline
            style={[styles.input, { minHeight: 88, textAlignVertical: 'top', paddingTop: spacing[3] }]}
            accessibilityLabel="Indicaciones para los miembros"
          />
        </View>

        {/* 3. Detalles (divulgación progresiva: solo lo necesario) */}
        <View style={{ gap: spacing[2] }}>
          <Txt variant="label">Tipo</Txt>
          <View style={{ flexDirection: 'row', gap: spacing[2] }}>
            {KINDS.map((k) => (
              <Chip key={k.key} label={k.label} selected={kindNow === k.key} onPress={() => setKind(k.key === base?.kind ? null : k.key)} />
            ))}
          </View>
          <Txt variant="caption">Define el descanso y el rango de repeticiones que sugiere la app.</Txt>
        </View>

        {isNew || ex?.custom ? (
          <>
            <View style={{ gap: spacing[2] }}>
              <Txt variant="label">Grupo muscular</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
                {BODY_PARTS.map((b) => (
                  <Chip key={b} label={b} selected={bodyPart === b} onPress={() => setBodyPart(b)} />
                ))}
              </View>
            </View>
            <View style={{ gap: spacing[1] }}>
              <Txt variant="label">Equipo</Txt>
              <TextInput value={equipment} onChangeText={setEquipment} placeholder="Máquina, polea, mancuernas…" placeholderTextColor={colors.inkMuted} maxLength={40} style={styles.input} accessibilityLabel="Equipo" />
            </View>
          </>
        ) : null}

        <Card>
          <Row style={{ paddingHorizontal: 0 }}>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">Visible para los miembros</Txt>
              <Txt variant="caption">
                {hidden ? 'Oculto: no sale al buscar ejercicios. Quien ya lo usó conserva su historial.' : 'Sale al buscar ejercicios y en las rutinas.'}
              </Txt>
            </View>
            <Switch value={!hidden} onValueChange={(v) => setHidden(!v)} trackColor={{ true: colors.brasa, false: colors.acero }} accessibilityLabel="Visible para los miembros" />
          </Row>
        </Card>

        {!isNew && !ex?.custom && row ? (
          <Button title="Dejarlo como venía" icon="undo" variant="ghost" onPress={reset} style={{ alignSelf: 'flex-start' }} />
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
        {busy ? <Txt variant="caption" style={{ textAlign: 'center' }}>{busy}</Txt> : null}
        <Button
          title={isNew ? 'Crear ejercicio' : 'Guardar'}
          variant="primary"
          disabled={!dirty || ((isNew || !!ex?.custom) && name.trim().length < 2)}
          loading={!!busy}
          onPress={save}
        />
      </View>
    </View>
  );
}

function LocalPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <View style={{ width: '100%', aspectRatio: 3 / 4, backgroundColor: '#000' }}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  media: { width: '100%', maxWidth: 380, alignSelf: 'center', borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.ink },
  empty: { aspectRatio: 2, backgroundColor: colors.yunque, alignItems: 'center', justifyContent: 'center', gap: spacing[2] },
  input: {
    minHeight: TOUCH,
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    fontFamily: fonts.sans,
    fontSize: 16,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    gap: spacing[2],
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    backgroundColor: colors.carbon,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.acero,
  },
});
