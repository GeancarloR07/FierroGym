import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MediaBox } from '@/components/exercise-media';
import { LocalVideo } from '@/components/gym-video';
import { MemberPicker } from '@/components/member-picker';
import { Button, Card, Chip, Row, Txt } from '@/components/ui';
import { useNewVideo, VideoButtons } from '@/components/video-picker';
import { baseExercise, baseMedia, BODY_PARTS, currentGym, demoMediaOn, getExercise, gymRow } from '@/data/exercises';
import { syncCatalog } from '@/gym/catalog';
import { removeGymFiles, uploadExerciseVideo } from '@/gym/media';
import { ask, notify } from '@/lib/ask';
import { resolveMedia } from '@/lib/media';
import type { ExerciseKind } from '@/lib/rest';
import { notifyRemoteChange } from '@/sync/events';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';

const KINDS: { key: ExerciseKind; label: string }[] = [
  { key: 'comp', label: 'Varios músculos' },
  { key: 'iso', label: 'Un solo músculo' },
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
  const picker = useNewVideo();
  const newVideo = picker.uri;
  const [mediaOff, setMediaOff] = useState(row?.media_off ?? false);
  const [onlySome, setOnlySome] = useState(false);
  const [members, setMembers] = useState<string[]>([]);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null); // si falla la subida, no se crea dos veces

  if (!gym || (!isNew && !ex)) {
    return <Txt style={{ padding: spacing[6], color: colors.inkMuted }}>Ejercicio no encontrado o sin gimnasio.</Txt>;
  }

  const kindNow = kind ?? base?.kind ?? 'comp';
  // Lo que verían los miembros con lo que hay elegido ahora (sin contar el video nuevo).
  const shown = resolveMedia({
    hidden: false,
    mine: null,
    gym: { video_path: removeVideo ? null : (row?.video_path ?? null), poster_path: row?.poster_path ?? null, media_off: mediaOff },
    base: isNew ? null : baseMedia(id),
    gif: demoMediaOn() && !!base?.media,
  });
  const dirty =
    isNew ||
    !!newVideo ||
    removeVideo ||
    mediaOff !== (row?.media_off ?? false) ||
    name.trim() !== (row?.name ?? (ex?.custom ? ex.name : '')) ||
    notes.trim() !== (row?.notes ?? '') ||
    kind !== (row?.kind ?? null) ||
    hidden !== (row?.hidden ?? false) ||
    (!!ex?.custom && (bodyPart !== row?.body_part || equipment.trim() !== (row?.equipment ?? '')));

  async function save() {
    setBusy('Guardando…');
    try {
      const patch: Record<string, unknown> = { notes: notes.trim(), hidden, media_off: mediaOff };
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
        const files = await uploadExerciseVideo(gym!.id, exerciseId, newVideo);
        if (onlySome) {
          // Solo para los elegidos: el resto del gimnasio sigue viendo lo de siempre.
          const r = await cloud.rpc<{ replaced: string[] }>('trainer_set_member_media', { p_members: members, p_exercise_id: exerciseId, p_patch: files });
          await removeGymFiles(r.replaced ?? []);
        } else toSave = { ...toSave, ...files, media_off: false };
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
          {newVideo ? (
            <LocalVideo uri={newVideo} />
          ) : (
            <MediaBox id={id} media={shown} empty={mediaOff ? 'Sin video para todo el gimnasio.' : 'Graba cómo se hace en tu gimnasio.'} />
          )}
          <Txt variant="caption" style={{ textAlign: 'center' }}>
            {newVideo
              ? 'Así lo verán tus miembros. Se sube cuando toques Guardar.'
              : shown.source === 'gimnasio'
                ? `Video propio de ${gym.name}.`
                : shown.source === 'base'
                  ? 'Este es el video de Fierro. Graba el de tu máquina para reemplazarlo.'
                  : shown.source === 'gif'
                    ? 'Este es el GIF de demostración. Graba el de tu máquina para reemplazarlo.'
                    : ''}
          </Txt>
          <VideoButtons again={!!newVideo || !!ex?.video} onPick={picker.pick} />
          {newVideo ? (
            <Button title="Descartar el video nuevo" icon="undo" variant="ghost" onPress={picker.clear} style={{ alignSelf: 'flex-start' }} />
          ) : ex?.video && !removeVideo && !mediaOff ? (
            <Button title="Quitar el video propio" icon="undo" variant="ghost" onPress={() => setRemoveVideo(true)} style={{ alignSelf: 'flex-start' }} />
          ) : removeVideo ? (
            <Button title="Dejar el video propio" icon="undo" variant="ghost" onPress={() => setRemoveVideo(false)} style={{ alignSelf: 'flex-start' }} />
          ) : null}
          {!newVideo && !isNew && (mediaOff || shown.source === 'gif' || shown.source === 'base') ? (
            <Button
              title={mediaOff ? 'Volver a mostrar el video' : shown.source === 'gif' ? 'Quitar el GIF de este ejercicio' : 'Quitar el video de este ejercicio'}
              icon={mediaOff ? 'undo' : 'hidden'}
              variant="ghost"
              onPress={() => setMediaOff(!mediaOff)}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
        </View>

        {/* ¿Para quién? Solo aparece cuando hay un video nuevo que guardar. */}
        {newVideo && !isNew ? (
          <View style={{ gap: spacing[2] }}>
            <Txt variant="label">¿Para quién es el video?</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
              <Chip label="Todo el gimnasio" selected={!onlySome} onPress={() => setOnlySome(false)} />
              <Chip label="Solo algunos miembros" selected={onlySome} onPress={() => setOnlySome(true)} />
            </View>
            {onlySome ? <MemberPicker selected={members} onChange={setMembers} /> : null}
          </View>
        ) : null}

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
          title={isNew ? 'Crear ejercicio' : newVideo && onlySome ? (members.length ? `Guardar para ${members.length} ${members.length === 1 ? 'miembro' : 'miembros'}` : 'Escoge los miembros') : 'Guardar'}
          variant="primary"
          disabled={!dirty || ((isNew || !!ex?.custom) && name.trim().length < 2) || (!!newVideo && onlySome && !members.length)}
          loading={!!busy}
          onPress={save}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
