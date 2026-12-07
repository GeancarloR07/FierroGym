import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GymVideo } from '@/components/gym-video';
import { Button, Card, Icon, IconButton, Txt } from '@/components/ui';
import { currentGym, demoMediaOn, getExercise, gifUrl, MEDIA_ATTRIBUTION, thumbFor } from '@/data/exercises';
import { useCatalogVersion } from '@/gym/version';
import { useSync } from '@/sync/provider';
import { getExerciseNote, setExerciseNote } from '@/db/repo';
import { colors, radius, spacing } from '@/theme';

export default function EjercicioDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const v = useCatalogVersion();
  const ex = getExercise(id, v);
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const [note, setNote] = useState('');
  const { isStaff } = useSync();

  useEffect(() => {
    getExerciseNote(db, id).then(setNote);
  }, [db, id]);

  if (!ex) return <Txt style={{ padding: spacing[4] }}>Ejercicio no encontrado.</Txt>;

  return (
    <ScrollView contentContainerStyle={{ padding: spacing[4], paddingBottom: insets.bottom + spacing[8], gap: spacing[4] }}>
      <Stack.Screen options={{ headerLeft: () => <IconButton name="close" label="Cerrar" onPress={() => router.back()} /> }} />
      {/* Video del gimnasio si lo grabaron; si no, el GIF de prueba (si el gimnasio no lo apagó).
          Los dos se bajan la primera vez y quedan en el celular para cuando no haya señal. */}
      {ex.video ? (
        <View style={{ gap: spacing[1] }}>
          <View style={[styles.media, { maxWidth: 380 }]}>
            <GymVideo path={ex.video.path} poster={ex.video.poster} label={`Video de ${ex.name}`} />
          </View>
          <Txt variant="caption">Grabado en {currentGym()?.name ?? 'tu gimnasio'}</Txt>
        </View>
      ) : demoMediaOn(v) && ex.media ? (
        <View style={{ gap: spacing[1] }}>
          <View style={styles.media}>
            <Image
              source={{ uri: gifUrl(ex) }}
              placeholder={thumbFor(ex.id)}
              cachePolicy="disk"
              contentFit="contain"
              style={{ width: '100%', aspectRatio: 1 }}
              accessibilityLabel={`Demostración de ${ex.name}`}
            />
          </View>
          <Txt variant="caption">{MEDIA_ATTRIBUTION}</Txt>
        </View>
      ) : (
        <View style={[styles.media, styles.empty]}>
          <Icon name="dumbbell" size={40} color={colors.inkMuted} />
          <Txt variant="caption">Este ejercicio todavía no tiene video.</Txt>
        </View>
      )}

      <View style={{ gap: spacing[1] }}>
        <Txt variant="titulo">{ex.name}</Txt>
        {ex.nameEn && ex.name.toLowerCase() !== ex.nameEn.toLowerCase() ? <Txt variant="caption">{ex.nameEn}</Txt> : null}
        <Txt style={{ color: colors.inkMuted }}>{[ex.target, ex.bodyPart, ex.equipment].filter(Boolean).join(' · ')}</Txt>
      </View>

      {ex.gymNotes ? (
        <Card tone="oro">
          <Txt variant="label" style={{ color: colors.ink }}>Indicaciones de {currentGym()?.name ?? 'tu gimnasio'}</Txt>
          <Txt style={{ color: colors.ink }}>{ex.gymNotes}</Txt>
        </Card>
      ) : null}

      {isStaff ? (
        <Button
          title="Editar en la biblioteca del gimnasio"
          icon="edit"
          variant="ghost"
          onPress={() => router.push({ pathname: '/biblioteca/[id]', params: { id: ex.id } })}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}

      <View style={{ gap: spacing[2] }}>
        <Txt variant="label">Tu nota</Txt>
        <TextInput
          value={note}
          onChangeText={setNote}
          onBlur={() => setExerciseNote(db, ex.id, note)}
          placeholder="Ej: asiento en la posición 4, agarre ancho"
          placeholderTextColor={colors.inkMuted}
          style={styles.input}
          multiline
          accessibilityLabel="Nota del ejercicio"
        />
      </View>

      {ex.steps.length ? (
      <View style={{ gap: spacing[2] }}>
        <Txt variant="label">Cómo se hace</Txt>
        {ex.steps.map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: spacing[3] }}>
            <Txt variant="subtitulo" style={{ color: colors.brasa, width: 20 }}>
              {i + 1}
            </Txt>
            <Txt style={{ flex: 1 }}>{s}</Txt>
          </View>
        ))}
      </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  media: { backgroundColor: colors.ink, borderRadius: radius.lg, overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 360 },
  empty: { aspectRatio: 2, backgroundColor: colors.yunque, alignItems: 'center', justifyContent: 'center', gap: spacing[2] },
  input: {
    minHeight: 56,
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inkMuted,
    padding: spacing[3],
    fontSize: 16,
  },
});
