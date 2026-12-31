import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardioPicker } from '@/components/cardio-picker';
import { RoutineExerciseCard, RoutineList, type RoutineItem } from '@/components/routine-exercise-card';
import { Button, Card, Chip, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { getRoutine, listRoutines, type RoutineSummary } from '@/db/repo';
import { ask, notify } from '@/lib/ask';
import { DEFAULT_CARDIO_MIN } from '@/lib/cardio';
import { defaultRange } from '@/lib/progression';
import type { Experience } from '@/lib/rest';
import { parseWarmupMode } from '@/lib/warmup';
import { cachedMember } from '@/state/member-cache';
import { takePicked } from '@/state/pick-store';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, column, fonts, radius, spacing, TOUCH } from '@/theme';

type Item = RoutineItem & { id?: string; key: string };

let keySeq = 0;
const newKey = () => `k${++keySeq}`;

function fresh(exerciseId: string): Item {
  const kind = getExercise(exerciseId)?.kind ?? 'comp';
  const range = defaultRange(kind) ?? { min: 8, max: 12 };
  const cardio = kind === 'cardio';
  return { key: newKey(), exerciseId, sets: cardio ? 1 : 3, cardioMin: cardio ? DEFAULT_CARDIO_MIN : null, repMin: range.min, repMax: range.max, restSeconds: null, incrementKg: null, progression: 'double', warmup: null };
}

/**
 * El entrenador arma o edita una rutina para un miembro, con las reglas de cada ejercicio
 * (series, rango, descanso, cuánto subir y si la app sugiere). Al guardar le llega al celular
 * del miembro en su próxima sincronización.
 */
export default function RutinaMiembro() {
  const { member, routine, copy } = useLocalSearchParams<{ member: string; routine?: string; copy?: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const detail = cachedMember(member);
  const profile = detail?.profile;
  const unit = profile?.unit ?? 'kg';
  const experience = (profile?.experience ?? 'principiante') as Experience;
  const first = profile?.name?.split(' ')[0] ?? 'esta persona';

  const source = detail?.routines.find((r) => r.id === (routine ?? copy));
  const [name, setName] = useState(source ? (copy ? `${source.name} (ajustada)` : source.name) : '');
  const [note, setNote] = useState(routine ? source?.note ?? '' : '');
  const [items, setItems] = useState<Item[]>(
    () =>
      source?.exercises.map((e) => ({
        key: newKey(),
        id: routine ? e.id : undefined, // al copiar, ejercicios nuevos
        exerciseId: e.exercise_id,
        sets: e.sets,
        repMin: e.rep_min,
        repMax: e.rep_max,
        restSeconds: e.rest_seconds,
        incrementKg: e.increment_kg,
        progression: e.progression,
        warmup: parseWarmupMode(e.warmup),
        cardioMin: e.cardio_min ?? null,
      })) ?? [],
  );
  const [mine, setMine] = useState<RoutineSummary[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [addingCardio, setAddingCardio] = useState(false);

  // Al volver del selector de ejercicios, se agregan los elegidos.
  useFocusEffect(
    useCallback(() => {
      const picked = takePicked();
      if (picked?.length) setItems((list) => [...list, ...picked.map(fresh)]);
    }, []),
  );

  const change = (i: number, patch: Partial<RoutineItem>) => setItems((l) => l.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const move = (i: number, dir: -1 | 1) =>
    setItems((l) => {
      const j = i + dir;
      if (j < 0 || j >= l.length) return l;
      const c = [...l];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  async function copyMine(id: string) {
    const r = await getRoutine(db, id);
    if (!r) return;
    setItems((l) => [
      ...l,
      ...r.exercises.map((e) => ({
        key: newKey(),
        exerciseId: e.exerciseId,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        restSeconds: e.restSeconds,
        incrementKg: e.incrementKg,
        progression: e.progression,
        warmup: e.warmup,
        cardioMin: e.cardioMin,
      })),
    ]);
    if (!name.trim()) setName(r.name);
    setMine(null);
  }

  async function save() {
    setSaving(true);
    try {
      await cloud.rpc('trainer_save_routine', {
        p_member: member,
        p_routine: {
          id: routine ?? null,
          name: name.trim(),
          note: note.trim(),
          exercises: items.map((it) => ({
            id: it.id ?? null,
            exercise_id: it.exerciseId,
            sets: it.sets,
            rep_min: it.repMin,
            rep_max: it.repMax,
            rest_seconds: it.restSeconds,
            increment_kg: it.incrementKg,
            progression: it.progression,
            warmup: it.warmup,
            cardio_min: it.cardioMin,
          })),
        },
      });
      notify('Rutina enviada', `Le llega a ${first} la próxima vez que abra Fierro con internet.`);
      router.back();
    } catch (e) {
      notify('No se pudo guardar', friendlyError(e).includes('conexión') ? 'Necesitas internet para mandarle la rutina.' : friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  if (!detail) {
    return (
      <View style={{ padding: spacing[6] }}>
        <Txt style={{ color: colors.inkMuted }}>Abre primero la ficha del miembro.</Txt>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: routine ? 'Editar rutina' : `Rutina para ${first}` }} />
      <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[3], paddingBottom: 140 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Nombre (ej. Pierna A)"
          placeholderTextColor={colors.inkMuted}
          maxLength={60}
          style={styles.name}
          accessibilityLabel="Nombre de la rutina"
        />
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={`Nota para ${first} (opcional): técnica, objetivo, cuántas semanas…`}
          placeholderTextColor={colors.inkMuted}
          multiline
          maxLength={300}
          style={styles.note}
          accessibilityLabel="Nota para el miembro"
        />
        <Txt variant="caption">
          Lo que definas aquí manda sobre lo que la app le sugiere a {first}. Pesos en {unit}.
        </Txt>

        {items.length ? (
        <View style={{ marginHorizontal: -spacing[4] }}>
        <RoutineList>
        {items.map((it, i) => (
          <RoutineExerciseCard
            key={it.key}
            item={it}
            index={i}
            count={items.length}
            unit={unit}
            experience={experience}
            open={open === it.key}
            onToggle={() => setOpen(open === it.key ? null : it.key)}
            showWarmup
            extra={
              <Button
                title={`Video para ${first}`}
                icon="video"
                style={{ backgroundColor: colors.acero }}
                onPress={() => router.push({ pathname: '/miembro/video', params: { member, exercise: it.exerciseId } })}
              />
            }
            onChange={(p) => change(i, p)}
            onMove={(dir) => move(i, dir)}
            onRemove={() => setItems((l) => l.filter((_, j) => j !== i))}
          />
        ))}
        </RoutineList>
        </View>
        ) : null}

        <Button title="Agregar ejercicios" icon="plus" onPress={() => router.push({ pathname: '/ejercicios', params: { pick: '1' } })} />
        <Button title="Agregar cardio" icon="timer" onPress={() => setAddingCardio(true)} />
        {mine == null ? (
          <Button title="Copiar de mis rutinas" variant="ghost" onPress={async () => setMine(await listRoutines(db))} style={{ alignSelf: 'flex-start' }} />
        ) : (
          <Card>
            <Txt variant="label">Tus rutinas</Txt>
            {mine.length === 0 ? <Txt variant="caption">No tienes rutinas propias todavía.</Txt> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
              {mine.map((r) => (
                <Chip key={r.id} label={`${r.name} · ${r.exerciseCount}`} onPress={() => copyMine(r.id)} />
              ))}
            </View>
          </Card>
        )}

        {routine ? (
          <Button
            title="Quitarle esta rutina"
            variant="ghost"
            onPress={() =>
              ask('¿Quitarle esta rutina?', `Desaparece de las rutinas de ${first}. Sus entrenos hechos con ella se quedan.`, 'Quitar', async () => {
                try {
                  await cloud.rpc('trainer_delete_routine', { p_member: member, p_routine_id: routine });
                  router.back();
                } catch (e) {
                  notify('No se pudo', friendlyError(e));
                }
              }, { destructive: true })
            }
            style={{ alignSelf: 'flex-start' }}
          />
        ) : null}
      </ScrollView>
      <CardioPicker
        visible={addingCardio}
        onClose={() => setAddingCardio(false)}
        onPick={(id) => {
          const it = fresh(id);
          setItems((l) => [...l, it]);
          setOpen(it.key); // de una vez a poner los minutos
        }}
        onOther={() => router.push({ pathname: '/ejercicios', params: { pick: '1', part: 'Cardio' } })}
      />
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
        <View style={column}>
        <Button
          title={routine ? 'Guardar cambios' : `Enviar a ${first}`}
          variant="primary"
          disabled={!name.trim() || items.length === 0}
          loading={saving}
          onPress={save}
        />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    minHeight: TOUCH,
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 28,
    borderBottomWidth: 1,
    borderBottomColor: colors.acero,
  },
  note: {
    minHeight: 64,
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    padding: spacing[3],
    fontFamily: fonts.sans,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    backgroundColor: colors.carbon,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.acero,
  },
});
