import { FlashList } from '@shopify/flash-list';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Chip, ExerciseThumb, Icon, IconButton, Tap, Txt } from '@/components/ui';
import { BODY_PARTS, searchExercises, type Exercise } from '@/data/exercises';
import { useCatalogVersion } from '@/gym/version';
import { addRoutineExercises, addWorkoutExercises, startCardio } from '@/db/repo';
import { setPicked as sendToEditor } from '@/state/pick-store';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';

/**
 * Selector de ejercicios. Recibe `routineId` o `workoutId` y agrega lo elegido ahí.
 * Con `one`, el primer toque escoge y vuelve (un solo ejercicio).
 * Con `cardio`, empieza un entreno de solo cardio. `part` = el grupo con el que abre.
 */
export default function Ejercicios() {
  const { routineId, workoutId, pick, cardio, part: startPart, one } = useLocalSearchParams<{ one?: string;  routineId?: string; workoutId?: string; pick?: string; cardio?: string; part?: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [part, setPart] = useState<string | null>(cardio ? 'Cardio' : (startPart ?? null));
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // La lista se filtra con un instante de retraso: escribir nunca se traba.
  const deferredQ = useDeferredValue(q);
  // Si llega un cambio de la biblioteca del gimnasio, la lista se vuelve a armar.
  const catalogVersion = useCatalogVersion();
  const results = useMemo(() => searchExercises(deferredQ, part, catalogVersion), [deferredQ, part, catalogVersion]);
  const pickedSet = useMemo(() => new Set(picked), [picked]);

  const toggle = useCallback((id: string) => {
    if (one) {
      sendToEditor([id]);
      router.back();
      return;
    }
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  }, [one]);

  async function add() {
    if (!picked.length) return;
    if (pick) {
      sendToEditor(picked); // el editor del entrenador los recoge al volver
      router.back();
      return;
    }
    setSaving(true);
    if (routineId) await addRoutineExercises(db, routineId, picked.map((id) => ({ id })));
    if (workoutId) await addWorkoutExercises(db, workoutId, picked);
    if (cardio) {
      for (const id of picked) await startCardio(db, id);
      router.replace('/entreno');
      return;
    }
    router.back();
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.carbon }}>
      <Stack.Screen options={{ ...(one ? { title: 'Escoge el ejercicio' } : null), headerLeft: () => <IconButton name="close" label="Cerrar" onPress={() => router.back()} /> }} />
      <View style={styles.search}>
        <Icon name="search" color={colors.inkMuted} size={18} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Busca: sentadilla, pecho, polea…"
          placeholderTextColor={colors.inkMuted}
          style={styles.input}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Buscar ejercicio"
        />
        {q ? <IconButton name="close" label="Borrar búsqueda" size={16} color={colors.inkMuted} onPress={() => setQ('')} /> : null}
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[2], paddingHorizontal: spacing[4], paddingBottom: spacing[2] }}>
          <Chip label="Todos" selected={part === null} onPress={() => setPart(null)} />
          {BODY_PARTS.map((b) => (
            <Chip key={b} label={b} selected={part === b} onPress={() => setPart(part === b ? null : b)} />
          ))}
        </ScrollView>
      </View>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[1] }}>
        {results.length} ejercicios
      </Txt>
      <FlashList
        data={results}
        extraData={pickedSet}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        renderItem={({ item }) => <ExerciseRow ex={item} selected={pickedSet.has(item.id)} onToggle={toggle} single={!!one} />}
        ListEmptyComponent={
          <View style={{ padding: spacing[6] }}>
            <Txt style={{ color: colors.inkMuted }}>No encontramos “{q}”. Prueba en inglés o con el músculo.</Txt>
          </View>
        }
      />
      {picked.length > 0 ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[2] }]}>
          <Button title={`Agregar ${picked.length} ${picked.length === 1 ? 'ejercicio' : 'ejercicios'}`} variant="primary" loading={saving} onPress={add} />
        </View>
      ) : null}
    </View>
  );
}

const ExerciseRow = memo(function ExerciseRow({ ex, selected, single, onToggle }: { ex: Exercise; selected: boolean; single: boolean; onToggle: (id: string) => void }) {
  return (
    <Tap
      onPress={() => onToggle(ex.id)}
      accessibilityRole={single ? 'menuitem' : 'checkbox'} // no 'button': adentro lleva el botón ⓘ
      accessibilityState={single ? undefined : { checked: selected }}
      style={[styles.row, selected && { backgroundColor: colors.brasaTenue }]}
      pressedStyle={{ backgroundColor: selected ? colors.brasaTenue : colors.yunque }}>
      <ExerciseThumb id={ex.id} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong" numberOfLines={2}>
          {ex.name}
        </Txt>
        <Txt variant="caption" numberOfLines={1}>
          {ex.target} · {ex.equipment}
        </Txt>
      </View>
      <IconButton
        name="info"
        label={`Ver cómo se hace ${ex.name}`}
        color={colors.inkMuted}
        onPress={() => router.push({ pathname: '/ejercicio/[id]', params: { id: ex.id } })}
      />
      {single ? null : (
        <View style={[styles.check, selected && { backgroundColor: colors.brasa, borderColor: colors.brasa }]}>
          {selected ? <Icon name="check" size={16} color={colors.onBrasa} /> : null}
        </View>
      )}
    </Tap>
  );
});

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    margin: spacing[4],
    marginTop: spacing[2],
    paddingHorizontal: spacing[3],
    minHeight: TOUCH,
    borderRadius: radius.md,
    backgroundColor: colors.yunque,
  },
  input: { flex: 1, color: colors.ink, fontFamily: fonts.sans, fontSize: 16, paddingVertical: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingVertical: spacing[2], minHeight: 68 },
  check: {
    width: 26,
    height: 26,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.inkMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing[4], backgroundColor: colors.carbon },
});
