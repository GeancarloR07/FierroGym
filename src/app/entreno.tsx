import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardioPicker } from '@/components/cardio-picker';
import { AllExercises } from '@/components/entreno/all-exercises';
import { CardioRunning, CardioView } from '@/components/entreno/cardio-view';
import { ExerciseView, type Values } from '@/components/entreno/exercise-view';
import { RecordToast, type RecordHit } from '@/components/record-toast';
import { RestBar } from '@/components/rest-bar';
import { Button, Icon, IconButton, Row, Txt } from '@/components/ui';
import { getExercise, prefetchGifs, type Exercise } from '@/data/exercises';
import { bestBefore, exerciseSessions } from '@/db/progress';
import {
  addSet,
  addWarmups,
  addWorkoutExercises,
  clearWarmups,
  deleteSet,
  discardWorkout,
  finishWorkout,
  getActiveWorkout,
  getExerciseNotes,
  getRestPrefs,
  getWorkout,
  removeWorkoutExercise,
  setExerciseNote,
  setRestPref,
  setWorkoutExerciseCardio,
  toggleSupersetWithNext,
  updateSet,
  type SetRow,
  type WorkoutExerciseRow,
  type WorkoutRow,
} from '@/db/repo';
import { ask } from '@/lib/ask';
import { previousFor } from '@/lib/prefill';
import { doubleProgression, e1rm, estimateMinutes, stagnation, type Suggestion } from '@/lib/progression';
import { formatDuration, resolveRest, WARMUP_REST } from '@/lib/rest';
import { formatWeight, fromKg, toKg } from '@/lib/units';
import { firstForMuscle, nextWarmup, resolveWarmupMode } from '@/lib/warmup';
import { afterSet, firstPending, progressOf, upcoming, type Focus } from '@/lib/workout-flow';
import { useCardioTimer } from '@/state/cardio-timer';
import { useSafeKeepAwake } from '@/state/keep-awake';
import { useRestTimer } from '@/state/rest-timer';
import { useSettings } from '@/state/settings';
import { colors, column, radius, spacing, TOUCH } from '@/theme';

type Data = {
  workout: WorkoutRow;
  exercises: WorkoutExerciseRow[];
  notes: Record<string, string>;
  restPrefs: Record<string, number>;
  best: Record<string, number>;
  suggestions: Record<string, Suggestion>;
};

const isWarmup = (s: { type: SetRow['type'] }) => s.type === 'warmup';
const isCardio = (we: { exerciseId: string }) => getExercise(we.exerciseId)?.kind === 'cardio';

export default function Entreno() {
  useSafeKeepAwake();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const rest = useRestTimer();
  const cardio = useCardioTimer();
  const [data, setData] = useState<Data | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [addingCardio, setAddingCardio] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [prSets, setPrSets] = useState<string[]>([]);
  const [hit, setHit] = useState<RecordHit | null>(null);
  const [, tick] = useState(0);
  const focusRef = useRef<Focus | null>(null);
  focusRef.current = focus;
  // Los cambios se guardan en fila: una aproximación recién creada se inserta antes de que llegue su primer cambio.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueue = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(fn);
    queue.current = run.catch((e) => console.warn('No se pudo guardar un cambio del entreno', e));
    return run;
  }, []);
  // Ids de las aproximaciones sugeridas que se acaban de guardar (por si llega otro toque antes de repintar).
  const justSaved = useRef(new Map<string, SetRow[]>());
  useEffect(() => justSaved.current.clear(), [data]);
  const unit = settings?.unit ?? 'kg';

  const load = useCallback(async () => {
    await queue.current;
    const active = await getActiveWorkout(db);
    if (!active) {
      setData(null);
      return;
    }
    const w = await getWorkout(db, active.id);
    if (!w) return;
    const ids = [...new Set(w.exercises.map((e) => e.exerciseId))];
    const [notes, restPrefs, best, histories] = await Promise.all([
      getExerciseNotes(db, ids),
      getRestPrefs(db),
      bestBefore(db, w.workout.id, ids),
      Promise.all(ids.map((id) => exerciseSessions(db, id))),
    ]);
    // Tesler: la app hace la cuenta de cuándo subir o descargar; tú solo levantas.
    const suggestions: Record<string, Suggestion> = {};
    for (const we of w.exercises) {
      const sessions = histories[ids.indexOf(we.exerciseId)];
      if (we.progression === 'none' || isCardio(we)) {
        suggestions[we.id] = null;
        continue;
      }
      // Prioridad: subir peso > descargar > meta de reps.
      const dp = doubleProgression(we.previous, we.repMin, we.repMax, unit, { incrementKg: we.incrementKg, progression: we.progression });
      suggestions[we.id] = dp?.kind === 'up-weight' ? dp : (stagnation(sessions, unit) ?? dp);
    }
    setData({ ...w, notes, restPrefs, best, suggestions });
    // Sigue donde iba; si esa serie ya no existe, a lo primero que falte.
    const at = focusRef.current;
    const here = at && w.exercises.find((e) => e.id === at.weId);
    if (!here || (at.setId && !at.setId.startsWith('sugerida-') && !here.sets.some((s) => s.id === at.setId))) {
      setFocus((here ? firstPending([here]) : null) ?? firstPending(w.exercises) ?? endOf(w.exercises));
    }
  }, [db, unit]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Precarga los GIF de los ejercicios de hoy para que abran al instante.
  const exerciseKey = data?.exercises.map((e) => e.exerciseId).join(',');
  useEffect(() => {
    if (exerciseKey) prefetchGifs(exerciseKey.split(','));
  }, [exerciseKey]);

  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, []);

  // El botón de atrás del celular cierra la lista antes de salir del entreno.
  useEffect(() => {
    if (!showAll || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setShowAll(false);
      return true;
    });
    return () => sub.remove();
  }, [showAll]);

  const estimate = useMemo(() => {
    if (!data || !settings) return 0;
    return estimateMinutes(
      data.exercises.flatMap((we) => {
        const ex = getExercise(we.exerciseId);
        if (ex?.kind === 'cardio') return [{ sets: 0, restSeconds: 0, cardio: true, cardioMin: we.cardioMin }];
        const warm = we.sets.filter(isWarmup).length;
        return [{ sets: warm, restSeconds: WARMUP_REST }, {
          sets: we.sets.length - warm,
          restSeconds: ex ? resolveRest({ routineRest: we.restSeconds, exercisePref: data.restPrefs[we.exerciseId], kind: ex.kind, experience: settings.experience }) : 90,
        }];
      }),
    );
  }, [data, settings]);

  if (!settings) return null;
  if (!data) {
    return (
      <View style={{ flex: 1, padding: spacing[6], gap: spacing[4] }}>
        <Txt variant="subtitulo">No hay un entreno en curso</Txt>
        <Button title="Volver" onPress={() => router.back()} />
      </View>
    );
  }

  const { workout, exercises } = data;
  const work = exercises.filter((e) => !isCardio(e)).flatMap((e) => e.sets).filter((s) => !isWarmup(s));
  // El cardio cuenta con solo tener tiempo, aunque no hayan tocado "Terminar".
  const cardioSets = exercises.filter(isCardio).flatMap((e) => e.sets);
  const didCardio = cardioSets.some((s) => s.done || !!s.durationS || cardio.watch?.setId === s.id);
  const doneCount = work.filter((s) => s.done).length;
  const totalSets = work.length;

  // Cambia una serie en pantalla al instante y la guarda en SQLite.
  function patchSet(weId: string, setId: string, patch: Partial<SetRow>) {
    setData((d) =>
      d && {
        ...d,
        exercises: d.exercises.map((e) => (e.id !== weId ? e : { ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) })),
      },
    );
    enqueue(() => updateSet(db, setId, patch)).catch(() => {});
  }

  /** Pone aproximaciones en pantalla al instante y las guarda. Devuelve las filas nuevas. */
  function insertWarmups(we: WorkoutExerciseRow, drafts: { weightKg: number | null; reps: number | null }[]): SetRow[] {
    const rows: SetRow[] = drafts.map((d) => ({ id: randomUUID(), position: 0, type: 'warmup', weightKg: d.weightKg, reps: d.reps, rir: null, durationS: null, done: false }));
    setData((d) =>
      d && {
        ...d,
        exercises: d.exercises.map((e) =>
          e.id !== we.id ? e : { ...e, sets: [...e.sets.filter(isWarmup), ...rows, ...e.sets.filter((s) => !isWarmup(s))] },
        ),
      },
    );
    enqueue(() => addWarmups(db, we.id, rows)).catch(() => {});
    return rows;
  }

  /** Las sugeridas solo existen en pantalla; al tocar una, se guardan todas y dejan de recalcularse. */
  function saveSuggested(we: WorkoutExerciseRow, suggested: SetRow[]): SetRow[] {
    const saved = justSaved.current.get(we.id) ?? insertWarmups(we, suggested);
    justSaved.current.set(we.id, saved);
    return saved;
  }

  function addWarmup(we: WorkoutExerciseRow, ex: Exercise, shown: SetRow[], suggested: boolean, workKg: number | null) {
    const base = suggested ? saveSuggested(we, shown) : shown;
    const next = nextWarmup({
      workKg,
      lastKg: base.at(-1)?.weightKg ?? null,
      equipment: ex.equipment,
      barbell: ex.barbell,
      gym: settings!.gym,
      unit,
    });
    const [row] = insertWarmups(we, [{ weightKg: next.kg, reps: next.reps }]);
    setFocus({ weId: we.id, setId: row.id });
  }

  async function removeWarmups(we: WorkoutExerciseRow) {
    await enqueue(() => clearWarmups(db, we.id));
    await load();
  }

  function applySuggestion(we: WorkoutExerciseRow, s: NonNullable<Suggestion>) {
    let k = 0;
    for (const set of we.sets) {
      if (set.done || isWarmup(set)) continue;
      if (s.kind === 'up-weight') patchSet(we.id, set.id, { weightKg: s.weightKg, reps: s.repMin });
      else if (s.kind === 'deload') patchSet(we.id, set.id, { weightKg: s.weightKg });
      else {
        const target = s.targets[Math.min(k, s.targets.length - 1)];
        k++;
        patchSet(we.id, set.id, { reps: target, weightKg: set.weightKg ?? previousFor(we.sets, we.sets.indexOf(set), we.previous)?.weightKg ?? null });
      }
    }
    setDismissed((d) => [...d, we.id]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }

  function complete(we: WorkoutExerciseRow, set: SetRow, values: Values) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    patchSet(we.id, set.id, { ...values, done: true });
    const ex = getExercise(we.exerciseId);

    // Aproximación: descanso corto, y sigue la próxima aproximación o la primera serie de trabajo.
    if (isWarmup(set)) {
      rest.start(WARMUP_REST, ex?.name ?? 'siguiente serie');
      const list = exercises.map((e) => (e.id === we.id ? we : e)); // `we` puede traer aproximaciones recién guardadas
      return setFocus(afterSet(list, we.id, set.id).focus ?? { weId: we.id, setId: null });
    }

    // Las series siguientes que siguen vacías heredan este peso y reps: la próxima es un solo toque.
    const idx0 = we.sets.indexOf(set);
    for (const s of we.sets.slice(idx0 + 1)) {
      if (!s.done && s.weightKg == null && s.reps == null && s.type === set.type) {
        patchSet(we.id, s.id, { weightKg: values.weightKg, reps: values.reps });
      }
    }

    // ¿Récord? Mejor 1RM estimado que todo lo anterior (y que lo de hoy).
    if (ex && set.type !== 'drop') {
      const v = e1rm(values.weightKg, values.reps);
      const before = data!.best[we.exerciseId] ?? 0;
      const today = Math.max(
        0,
        ...exercises
          .filter((e) => e.exerciseId === we.exerciseId)
          .flatMap((e) => e.sets)
          .filter((s) => s.done && s.id !== set.id && s.type !== 'warmup' && s.type !== 'drop')
          .map((s) => e1rm(s.weightKg, s.reps)),
      );
      if (before > 0 && v > before + 1e-6 && v > today + 1e-6) {
        setPrSets((p) => [...p, set.id]);
        setHit({ key: Date.now(), exercise: ex.name, detail: `${formatWeight(values.weightKg, unit)} × ${values.reps}` });
        setTimeout(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}), 120);
      }
    }

    // Superserie: sin descanso hasta cerrar la vuelta (`lib/workout-flow.ts` decide a dónde seguir).
    const step = afterSet(exercises, we.id, set.id);
    if (!step.focus) rest.skip(); // era la última: ya no hay para qué descansar
    else if (step.rest === 'normal' && ex) {
      const seconds = resolveRest({
        routineRest: we.restSeconds,
        exercisePref: data!.restPrefs[we.exerciseId],
        kind: ex.kind,
        experience: settings!.experience,
      });
      const after = exercises.find((e) => e.id === step.focus!.weId);
      rest.start(seconds, (after && getExercise(after.exerciseId)?.name) ?? 'siguiente serie');
    }
    setFocus(step.focus ?? { weId: we.id, setId: null });
  }

  function completeCardio(we: WorkoutExerciseRow, set: SetRow, seconds: number) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (cardio.watch?.setId === set.id) cardio.discard();
    patchSet(we.id, set.id, { durationS: seconds, done: true });
    setFocus(afterSet(exercises, we.id, set.id).focus ?? { weId: we.id, setId: null });
  }

  async function addCardio(exerciseId: string) {
    const [id] = await enqueue(() => addWorkoutExercises(db, workout.id, [exerciseId]));
    await load();
    setFocus({ weId: id, setId: null });
    setShowAll(false);
  }

  function terminar() {
    const pending = totalSets - doneCount;
    const nothing = doneCount === 0 && !didCardio;
    const onlyWarmups = nothing && exercises.some((e) => e.sets.some((s) => s.done));
    ask(
      '¿Terminar el entreno?',
      onlyWarmups
        ? 'Solo hiciste series de aproximación. Si terminas, el entreno se descarta.'
        : nothing
          ? 'No has completado ninguna serie. Si terminas, el entreno se descarta.'
          : pending > 0
            ? `Quedan ${pending} series sin completar; no se guardan.`
            : 'Quedó todo registrado.',
      'Terminar',
      async () => {
        await rest.skip();
        await cardio.pause(); // si estaba corriendo, el tiempo queda guardado
        await queue.current;
        if (nothing) {
          await discardWorkout(db, workout.id);
          leave();
          return;
        }
        await finishWorkout(db, workout.id);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        router.replace({ pathname: '/sesion/[id]', params: { id: workout.id, recien: '1' } });
      },
      { cancelText: 'Seguir entrenando' },
    );
  }

  function descartar() {
    ask('¿Descartar este entreno?', 'Se borra todo lo que registraste hoy. No se puede deshacer.', 'Descartar', async () => {
      await rest.skip();
      await cardio.discard();
      await queue.current;
      await discardWorkout(db, workout.id);
      leave();
    }, { destructive: true });
  }

  const elapsed = (Date.now() - new Date(workout.startedAt).getTime()) / 60000;
  const at = Math.max(0, exercises.findIndex((e) => e.id === focus?.weId));
  const we = exercises[at] as WorkoutExerciseRow | undefined;
  const ex = we ? getExercise(we.exerciseId) : null;
  const nextId = we ? upcoming(exercises, we.id) : null;
  const next = nextId ? exercises.find((e) => e.id === nextId) : null;
  const nextName = next ? (getExercise(next.exerciseId)?.name ?? 'el siguiente') : null;

  function goTo(weId: string) {
    const e = exercises.find((x) => x.id === weId);
    if (!e) return;
    setFocus(firstPending([e]) ?? { weId, setId: null });
    setShowAll(false);
  }

  const header = (
    <Stack.Screen
      options={{
        title: showAll || !we ? workout.name : `Ejercicio ${at + 1} de ${exercises.length}`,
        headerLeft: () =>
          showAll ? (
            <IconButton name="left" label="Volver al ejercicio" onPress={() => setShowAll(false)} />
          ) : (
            <IconButton name="down" label="Minimizar entreno" onPress={leave} />
          ),
        headerRight: () => (showAll || !we ? null : <IconButton name="more" label="Más opciones" onPress={() => setMenuOpen(true)} />),
      }}
    />
  );

  // ─────────── Toda la lista (o el entreno todavía vacío) ───────────
  if (showAll || !we || !ex) {
    return (
      <View style={{ flex: 1 }}>
        {header}
        <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[3] }}>
          {exercises.length ? (
            <>
              <Txt style={{ color: colors.inkMuted }}>
                Llevas {formatDuration(elapsed)} de unos {formatDuration(estimate)}{totalSets ? ` · ${doneCount} de ${totalSets} series` : ''}
              </Txt>
              <AllExercises exercises={exercises} currentId={focus?.weId ?? null} onPick={goTo} />
            </>
          ) : (
            <Txt style={{ color: colors.inkMuted }}>Agrega el primer ejercicio y empieza a registrar.</Txt>
          )}
          <Button
            title="Agregar ejercicio"
            icon="plus"
            variant={exercises.length ? 'secondary' : 'primary'}
            onPress={() => router.push({ pathname: '/ejercicios', params: { workoutId: workout.id } })}
          />
          <Button title="Agregar cardio" icon="timer" onPress={() => setAddingCardio(true)} />
          {exercises.length ? <Button title="Terminar entreno" variant="primary" onPress={terminar} /> : null}
          <Button title="Descartar entreno" variant="ghost" onPress={descartar} />
        </ScrollView>
        <View style={{ ...column, padding: spacing[4], paddingBottom: insets.bottom + spacing[3] }}>
          <RestBar />
        </View>
        <CardioPicker
          visible={addingCardio}
          onClose={() => setAddingCardio(false)}
          onPick={addCardio}
          onOther={() => router.push({ pathname: '/ejercicios', params: { workoutId: workout.id, part: 'Cardio' } })}
        />
        <RecordToast hit={hit} onDone={() => setHit(null)} />
      </View>
    );
  }

  // ─────────── Un ejercicio a la vez ───────────
  const day = exercises.map((e) => {
    const x = getExercise(e.exerciseId);
    return { target: x?.target ?? '', kind: x?.kind ?? ('comp' as const), started: e.sets.some((s) => s.done && !isWarmup(s)) };
  });
  const partners = we.supersetGroup
    ? exercises.filter((e) => e.supersetGroup === we.supersetGroup && e.id !== we.id).map((e) => getExercise(e.exerciseId)?.name ?? '')
    : [];
  const running = cardio.watch ? exercises.find((e) => e.sets.some((s) => s.id === cardio.watch!.setId)) : null;
  const whenDone = next ? { title: `Seguir con ${nextName}`, onPress: () => goTo(next.id) } : { title: 'Terminar entreno', onPress: terminar };
  const undo = (set: SetRow) => {
    patchSet(we.id, set.id, { done: false });
    setPrSets((p) => p.filter((id) => id !== set.id));
    setFocus({ weId: we.id, setId: set.id });
  };
  const saveNote = async (n: string) => {
    await setExerciseNote(db, we.exerciseId, n);
    await load();
  };
  const remove = () =>
    ask(`¿Quitar ${ex.name}?`, ex.kind === 'cardio' ? 'Se borra el tiempo de hoy.' : 'Se borran sus series de hoy.', 'Quitar', async () => {
      if (running?.id === we.id) await cardio.discard();
      await removeWorkoutExercise(db, we.id);
      await load();
    }, { destructive: true });
  const footerLinks = (
    <View style={{ backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden', marginTop: spacing[3] }}>
      {next && nextName ? (
        <Row onPress={() => goTo(next.id)} accessibilityRole="button" accessibilityLabel={`Después sigue ${nextName}`}>
          <View style={{ flex: 1 }}>
            <Txt variant="caption">Después sigue</Txt>
            <Txt variant="bodyStrong">{nextName}</Txt>
          </View>
          <Icon name="right" color={colors.inkMuted} />
        </Row>
      ) : null}
      <Row onPress={() => setShowAll(true)} accessibilityRole="button" accessibilityLabel="Ver todos los ejercicios, agregar o terminar" style={{ minHeight: TOUCH + 4 }}>
        <Txt variant="bodyStrong" style={{ flex: 1 }}>Ver todos, agregar o terminar</Txt>
        <Icon name="list" color={colors.inkMuted} />
      </Row>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {header}
      {/* Una rayita por ejercicio: cuánto falta, de un vistazo. */}
      <View style={styles.bars} accessibilityLabel={`${doneCount} de ${totalSets} series hechas`}>
        {exercises.map((e, i) => {
          const p = progressOf(e);
          return (
            <View key={e.id} style={[styles.bar, i === at && { backgroundColor: colors.inkMuted }]}>
              <View style={[styles.barFill, { width: `${p.total ? (p.done / p.total) * 100 : 0}%` }]} />
            </View>
          );
        })}
      </View>
      {running && running.id !== we.id ? <CardioRunning onPress={() => goTo(running.id)} /> : null}
      {ex.kind === 'cardio' ? (
        <CardioView
          key={we.id}
          we={we}
          ex={ex}
          note={data.notes[we.exerciseId] ?? ''}
          menuOpen={menuOpen}
          onCloseMenu={() => setMenuOpen(false)}
          onPatch={(setId, patch) => patchSet(we.id, setId, patch)}
          onComplete={(set, seconds) => completeCardio(we, set, seconds)}
          onUndo={undo}
          onGoal={(minutes) => {
            setData((d) => d && { ...d, exercises: d.exercises.map((e) => (e.id === we.id ? { ...e, cardioMin: minutes } : e)) });
            enqueue(() => setWorkoutExerciseCardio(db, we.id, minutes)).catch(() => {});
          }}
          onNote={saveNote}
          onRemove={remove}
          onReload={load}
          whenDone={whenDone}>
          {footerLinks}
        </CardioView>
      ) : (
      <ExerciseView
        key={we.id}
        we={we}
        ex={ex}
        unit={unit}
        gym={settings.gym}
        warmupMode={resolveWarmupMode(we.warmup, settings.warmupMode)}
        firstOfMuscle={firstForMuscle(day, at)}
        trackRir={settings.trackRir}
        barStart={ex.barbell ? Math.round(fromKg(toKg(settings.gym.bar, settings.gym.unit), unit) * 100) / 100 : null}
        note={data.notes[we.exerciseId] ?? ''}
        restSeconds={resolveRest({
          routineRest: we.restSeconds,
          exercisePref: data.restPrefs[we.exerciseId],
          kind: ex.kind,
          experience: settings.experience,
        })}
        superset={partners.length ? `Seguido, sin descansar, con ${partners.join(' y ')}` : null}
        suggestion={dismissed.includes(we.id) || we.sets.some((s) => s.done && !isWarmup(s)) ? null : data.suggestions[we.id]}
        prSets={prSets}
        setId={focus?.setId ?? null}
        menuOpen={menuOpen}
        onCloseMenu={() => setMenuOpen(false)}
        onFocus={(setId) => setFocus({ weId: we.id, setId })}
        onPatch={(setId, patch) => patchSet(we.id, setId, patch)}
        onComplete={(set, values) => complete(we, set, values)}
        onUndo={undo}
        onApply={(s) => applySuggestion(we, s)}
        onDismiss={() => setDismissed((d) => [...d, we.id])}
        onWarmupPatch={(suggested, k, patch) => {
          const row = saveSuggested(we, suggested)[k];
          patchSet(we.id, row.id, patch);
          setFocus({ weId: we.id, setId: row.id });
        }}
        onWarmupComplete={(suggested, k, values) => {
          const rows = saveSuggested(we, suggested);
          complete({ ...we, sets: [...rows, ...we.sets] }, rows[k], values);
        }}
        onAddWarmup={(shown, suggested, workKg) => addWarmup(we, ex, shown, suggested, workKg)}
        onRemoveWarmups={() => removeWarmups(we)}
        onAddSet={async () => {
          const id = await enqueue(() => addSet(db, we.id));
          await load();
          setFocus({ weId: we.id, setId: id });
        }}
        onDeleteSet={async (set) => {
          // Al borrar la última aproximación no se vuelven a sugerir.
          if (isWarmup(set) && we.sets.filter(isWarmup).length === 1) await enqueue(() => clearWarmups(db, we.id));
          await enqueue(() => deleteSet(db, set.id));
          await load();
        }}
        onRest={async (s) => {
          await setRestPref(db, we.exerciseId, s);
          await load();
        }}
        onNote={saveNote}
        onSuperset={async () => {
          await toggleSupersetWithNext(db, workout.id, we.id);
          await load();
        }}
        canSuperset={at < exercises.length - 1 && !isCardio(exercises[at + 1])}
        onRemove={remove}
        whenDone={whenDone}>
        {footerLinks}
      </ExerciseView>
      )}
      <RecordToast hit={hit} onDone={() => setHit(null)} />
    </View>
  );
}

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Con todo hecho, se queda en el último ejercicio. */
function endOf(exercises: WorkoutExerciseRow[]): Focus | null {
  const last = exercises.at(-1);
  return last ? { weId: last.id, setId: null } : null;
}

const styles = StyleSheet.create({
  bars: { ...column, flexDirection: 'row', gap: spacing[1], paddingHorizontal: spacing[4], paddingBottom: spacing[1] },
  bar: { flex: 1, height: 6, borderRadius: radius.sm, backgroundColor: colors.acero, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: colors.brasa },
});
