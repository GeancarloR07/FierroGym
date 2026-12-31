import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardioPicker } from '@/components/cardio-picker';
import { RoutineExerciseCard, RoutineList } from '@/components/routine-exercise-card';
import { Button, Card, IconButton, Txt } from '@/components/ui';
import { getExercise, prefetchGifs } from '@/data/exercises';
import {
  addRoutineExercises,
  deleteRoutine,
  getActiveWorkout,
  getRoutine,
  moveRoutineExercise,
  removeRoutineExercise,
  renameRoutine,
  setRoutineExerciseCardio,
  setRoutineExerciseProgression,
  setRoutineExerciseRest,
  startWorkout,
  updateRoutineExercise,
} from '@/db/repo';
import { estimateMinutes } from '@/lib/progression';
import { formatDuration, recommendedRest } from '@/lib/rest';
import { useLoad, useSettings } from '@/state/settings';
import { colors, column, fonts, spacing } from '@/theme';
import { ask } from '@/lib/ask';

export default function RutinaEditor() {
  const { id, nueva } = useLocalSearchParams<{ id: string; nueva?: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const { data, reload } = useLoad(async () => {
    const [routine, active] = await Promise.all([getRoutine(db, id), getActiveWorkout(db)]);
    return { routine, active };
  }, [db, id]);
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [addingCardio, setAddingCardio] = useState(false);

  const exKey = data?.routine?.exercises.map((e) => e.exerciseId).join(',');
  useEffect(() => {
    if (exKey) prefetchGifs(exKey.split(','));
  }, [exKey]);

  useEffect(() => {
    if (data?.routine) setName(data.routine.name);
  }, [data?.routine?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || !settings) return null;
  const { routine, active } = data;
  const assigned = !!routine?.assignedBy;
  const restOf = (re: { exerciseId: string; restSeconds: number | null }) =>
    re.restSeconds ?? recommendedRest(getExercise(re.exerciseId)?.kind ?? 'comp', settings.experience);
  if (!routine) {
    return (
      <View style={{ padding: spacing[4] }}>
        <Txt>Esta rutina ya no existe.</Txt>
      </View>
    );
  }

  async function saveName() {
    const n = name.trim() || 'Rutina';
    if (n !== routine!.name) await renameRoutine(db, id, n);
  }

  function confirmDelete() {
    ask('¿Borrar esta rutina?', 'Tus entrenos pasados no se borran.', 'Borrar', async () => {
      await deleteRoutine(db, id);
      router.back();
    }, { destructive: true });
  }

  async function empezar() {
    await saveName();
    await startWorkout(db, id);
    router.replace('/entreno');
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (assigned ? null : <IconButton name="trash" label="Borrar rutina" color={colors.inkMuted} onPress={confirmDelete} />),
        }}
      />
      <ScrollView contentContainerStyle={{ ...column, paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[4] }}>
          <TextInput
            editable={!assigned}
            value={name}
            onChangeText={setName}
            onBlur={saveName}
            autoFocus={nueva === '1'}
            selectTextOnFocus={nueva === '1'}
            placeholder="Nombre de la rutina"
            placeholderTextColor={colors.inkMuted}
            style={styles.title}
            accessibilityLabel="Nombre de la rutina"
            returnKeyType="done"
          />
          <Txt variant="caption">
            {routine?.exercises.length
              ? `${routine.exercises.length} ${routine.exercises.length === 1 ? 'ejercicio' : 'ejercicios'} · unos ${formatDuration(estimateMinutes(routine.exercises.map((re) => ({ sets: re.sets, restSeconds: restOf(re), cardio: getExercise(re.exerciseId)?.kind === 'cardio', cardioMin: re.cardioMin }))))}`
              : 'Agrega los ejercicios que quieras hacer.'}
          </Txt>
        </View>

        {assigned ? (
          <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[3] }}>
            <Txt variant="bodyStrong">{routine.assignedByName ?? 'Tu entrenador'} la armó para ti</Txt>
            {routine.note ? <Txt style={{ color: colors.ink }}>{routine.note}</Txt> : null}
            <Txt variant="caption">Los cambios los hace tu entrenador. Tú solo entrena.</Txt>
          </Card>
        ) : null}

        {routine.exercises.length ? (
        <RoutineList>
        {routine.exercises.map((re, i) => (
          <RoutineExerciseCard
            key={re.id}
            item={re}
            index={i}
            count={routine.exercises.length}
            unit={settings.unit}
            experience={settings.experience}
            readOnly={assigned}
            open={open === re.id}
            onToggle={() => setOpen(open === re.id ? null : re.id)}
            onMove={async (dir) => {
              await moveRoutineExercise(db, id, re.id, dir);
              reload();
            }}
            onRemove={async () => {
              await removeRoutineExercise(db, re.id);
              reload();
            }}
            onChange={async (patch) => {
              if (patch.sets != null || patch.repMin != null || patch.repMax != null) {
                await updateRoutineExercise(db, re.id, { sets: patch.sets, repMin: patch.repMin, repMax: patch.repMax });
              }
              if ('cardioMin' in patch) await setRoutineExerciseCardio(db, re.id, patch.cardioMin ?? null);
              if ('restSeconds' in patch) await setRoutineExerciseRest(db, re.id, patch.restSeconds ?? null);
              if ('incrementKg' in patch || patch.progression) {
                await setRoutineExerciseProgression(db, re.id, { incrementKg: patch.incrementKg, progression: patch.progression });
              }
              reload();
            }}
          />
        ))}
        </RoutineList>
        ) : null}

        <View style={{ padding: spacing[4], gap: spacing[2], display: assigned ? 'none' : 'flex' }}>
          <Button
            title="Agregar ejercicios"
            icon="plus"
            variant={routine.exercises.length ? 'secondary' : 'primary'}
            onPress={async () => {
              await saveName();
              router.push({ pathname: '/ejercicios', params: { routineId: id } });
            }}
          />
          <Button title="Agregar cardio" icon="timer" onPress={() => setAddingCardio(true)} />
        </View>
      </ScrollView>
      <CardioPicker
        visible={addingCardio}
        onClose={() => setAddingCardio(false)}
        onPick={async (exerciseId) => {
          await saveName();
          await addRoutineExercises(db, id, [{ id: exerciseId }]);
          reload();
        }}
        onOther={async () => {
          await saveName();
          router.push({ pathname: '/ejercicios', params: { routineId: id, part: 'Cardio' } });
        }}
      />
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[2] }]}>
        <View style={column}>
          {active ? (
            <Button title="Volver al entreno en curso" onPress={() => router.push('/entreno')} />
          ) : routine.exercises.length ? (
            <Button title="Empezar" variant="primary" icon="play" onPress={empezar} accessibilityLabel={`Empezar ${routine.name}`} />
          ) : null}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: fonts.display,
    fontSize: 32,
    color: colors.ink,
    textTransform: 'uppercase',
    paddingVertical: spacing[2],
  },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing[4], backgroundColor: colors.carbon },
});
