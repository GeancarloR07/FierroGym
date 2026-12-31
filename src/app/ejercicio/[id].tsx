import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExerciseMedia, HideVideoRow } from '@/components/exercise-media';
import { afterClose, Sheet } from '@/components/sheet';
import { Card, IconButton, LinkRow, Txt } from '@/components/ui';
import { currentGym, getExercise, mediaFor } from '@/data/exercises';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const media = mediaFor(id, v);

  useEffect(() => {
    getExerciseNote(db, id).then(setNote);
  }, [db, id]);

  if (!ex) return <Txt style={{ padding: spacing[4] }}>Ejercicio no encontrado.</Txt>;

  const hasMenu = isStaff || media.source !== 'nada';

  return (
    <>
    <ScrollView contentContainerStyle={{ padding: spacing[4], paddingBottom: insets.bottom + spacing[8], gap: spacing[4] }}>
      <Stack.Screen options={{ headerLeft: () => <IconButton name="close" label="Cerrar" onPress={() => router.back()} />, headerRight: () => (hasMenu ? <IconButton name="more" label="Más opciones" onPress={() => setMenuOpen(true)} /> : null) }} />
      {/* El que le toque a esta persona. Se baja la primera vez y queda en el celular para cuando no haya señal. */}
      <ExerciseMedia id={ex.id} />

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
    <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={ex.name}>
      <HideVideoRow id={ex.id} onDone={() => setMenuOpen(false)} />
      {isStaff ? (
        <LinkRow
          icon="edit"
          title="Editar en la biblioteca del gimnasio"
          onPress={() => {
            setMenuOpen(false);
            afterClose(() => router.push({ pathname: '/biblioteca/[id]', params: { id: ex.id } }));
          }}
        />
      ) : null}
    </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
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
