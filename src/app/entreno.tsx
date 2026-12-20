import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { BigStepper } from '@/components/big-stepper';
import { RecordToast, type RecordHit } from '@/components/record-toast';
import { RestBar } from '@/components/rest-bar';
import { Tip } from '@/components/tip';
import { Badge, Button, Chip, ExerciseThumb, Icon, IconButton, Tap, Txt } from '@/components/ui';
import { getExercise, prefetchGifs, type Exercise } from '@/data/exercises';
import { bestBefore, exerciseSessions } from '@/db/progress';
import {
  addSet,
  addWarmups,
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
  toggleSupersetWithNext,
  updateSet,
  type SetRow,
  type WorkoutExerciseRow,
  type WorkoutRow,
} from '@/db/repo';
import { nextSetType, previousFor, SET_TYPE_LABEL, type PrevSet } from '@/lib/prefill';
import { doubleProgression, e1rm, estimateMinutes, stagnation, type Suggestion } from '@/lib/progression';
import type { GymConfig } from '@/lib/plates';
import { formatClock, formatDuration, resolveRest, WARMUP_REST } from '@/lib/rest';
import { formatNumber, formatWeight, fromKg, toKg, weightStep, type Unit } from '@/lib/units';
import { firstForMuscle, nextWarmup, resolveWarmupMode, suggestWarmups, warmupSummary, type WarmupMode } from '@/lib/warmup';
import { useSafeKeepAwake } from '@/state/keep-awake';
import { useRestTimer } from '@/state/rest-timer';
import { useSettings } from '@/state/settings';
import { colors, radius, spacing, TOUCH } from '@/theme';
import { ask } from '@/lib/ask';

type Data = {
  workout: WorkoutRow;
  exercises: WorkoutExerciseRow[];
  notes: Record<string, string>;
  restPrefs: Record<string, number>;
  best: Record<string, number>;
  suggestions: Record<string, Suggestion>;
};
type Focus = { weId: string; setId: string } | null;
type Values = { weightKg: number | null; reps: number | null; rir: number | null };

const isWarmup = (s: { type: SetRow['type'] }) => s.type === 'warmup';
/** Primera serie de trabajo sin hacer. Las aproximaciones no mandan en el orden: se hacen si el usuario las abre. */
const pendingWork = (e: WorkoutExerciseRow, exceptId?: string) => e.sets.find((s) => !s.done && !isWarmup(s) && s.id !== exceptId);

export default function Entreno() {
  useSafeKeepAwake();
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const rest = useRestTimer();
  const [data, setData] = useState<Data | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [prSets, setPrSets] = useState<string[]>([]);
  const [hit, setHit] = useState<RecordHit | null>(null);
  const [, tick] = useState(0);
  const focusRef = useRef<Focus>(null);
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
      if (we.progression === 'none') {
        suggestions[we.id] = null;
        continue;
      }
      // Prioridad: subir peso > descargar > meta de reps.
      const dp = doubleProgression(we.previous, we.repMin, we.repMax, unit, { incrementKg: we.incrementKg, progression: we.progression });
      suggestions[we.id] = dp?.kind === 'up-weight' ? dp : (stagnation(sessions, unit) ?? dp);
    }
    setData({ ...w, notes, restPrefs, best, suggestions });
    if (!focusRef.current || !w.exercises.some((e) => e.sets.some((s) => s.id === focusRef.current!.setId && !s.done))) {
      setFocus(firstPending(w.exercises));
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

  const estimate = useMemo(() => {
    if (!data || !settings) return 0;
    return estimateMinutes(
      data.exercises.flatMap((we) => {
        const ex = getExercise(we.exerciseId);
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
  const work = exercises.flatMap((e) => e.sets).filter((s) => !isWarmup(s));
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
    const rows: SetRow[] = drafts.map((d) => ({ id: randomUUID(), position: 0, type: 'warmup', weightKg: d.weightKg, reps: d.reps, rir: null, done: false }));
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
      const next = we.sets.find((s) => isWarmup(s) && !s.done && s.id !== set.id) ?? pendingWork(we);
      return setFocus(next ? { weId: we.id, setId: next.id } : firstPending(exercises));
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

    // Superserie: si el siguiente del grupo tiene series pendientes, sin descanso y pasamos a él.
    const group = we.supersetGroup ? exercises.filter((e) => e.supersetGroup === we.supersetGroup) : [];
    const gi = group.findIndex((e) => e.id === we.id);
    const isLastInRound = group.length < 2 || gi === group.length - 1;

    if (isLastInRound && ex) {
      const seconds = resolveRest({
        routineRest: we.restSeconds,
        exercisePref: data!.restPrefs[we.exerciseId],
        kind: ex.kind,
        experience: settings!.experience,
      });
      rest.start(seconds, nextLabelAfter(we, set));
    }

    if (group.length > 1) {
      const order = isLastInRound ? group : group.slice(gi + 1);
      for (const e of order) {
        const p = pendingWork(e, set.id);
        if (p) return setFocus({ weId: e.id, setId: p.id });
      }
    }
    const sameNext = pendingWork(we, set.id);
    if (sameNext) return setFocus({ weId: we.id, setId: sameNext.id });
    const later = exercises.slice(exercises.indexOf(we) + 1).find((e) => pendingWork(e));
    const pending = later && pendingWork(later);
    setFocus(later && pending ? { weId: later.id, setId: pending.id } : null);
  }

  function nextLabelAfter(we: WorkoutExerciseRow, set: SetRow): string {
    if (pendingWork(we, set.id)) return getExercise(we.exerciseId)?.name ?? 'siguiente serie';
    const later = exercises.slice(exercises.indexOf(we) + 1).find((e) => pendingWork(e));
    return later ? getExercise(later.exerciseId)?.name ?? 'siguiente ejercicio' : 'terminar el entreno';
  }

  function terminar() {
    const pending = totalSets - doneCount;
    const onlyWarmups = doneCount === 0 && exercises.some((e) => e.sets.some((s) => s.done));
    ask(
      '¿Terminar el entreno?',
      onlyWarmups
        ? 'Solo hiciste series de aproximación. Si terminas, el entreno se descarta.'
        : doneCount === 0
          ? 'No has completado ninguna serie. Si terminas, el entreno se descarta.'
          : pending > 0
            ? `Quedan ${pending} series sin completar; no se guardan.`
            : 'Quedó todo registrado.',
      'Terminar',
      async () => {
        await rest.skip();
        await queue.current;
        if (doneCount === 0) {
          await discardWorkout(db, workout.id);
          router.back();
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
      await queue.current;
      await discardWorkout(db, workout.id);
      router.back();
    }, { destructive: true });
  }

  const elapsed = (Date.now() - new Date(workout.startedAt).getTime()) / 60000;
  const letters = supersetLetters(exercises);
  const day = exercises.map((e) => {
    const x = getExercise(e.exerciseId);
    return { target: x?.target ?? '', kind: x?.kind ?? ('comp' as const), started: e.sets.some((s) => s.done && !isWarmup(s)) };
  });

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: workout.name,
          headerLeft: () => <IconButton name="down" label="Minimizar entreno" onPress={() => router.back()} />,
          headerRight: () => <Button title="Terminar" variant="ghost" onPress={terminar} />,
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 220 }} keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => setOpenMenu(null)}>
        {/* Parkinson: el tiempo estimado pone un límite visible al entreno. */}
        <View style={styles.summary}>
          <Txt variant="caption">
            {formatDuration(elapsed)} de ≈{formatDuration(estimate)} · {doneCount} de {totalSets} series
          </Txt>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${totalSets ? (doneCount / totalSets) * 100 : 0}%` }]} />
          </View>
        </View>

        <Tip id="entreno-tipos">Toca el número de una serie para marcarla como drop, al fallo o aproximación. Mantenla presionada para borrarla.</Tip>

        {exercises.map((we, i) => {
          const ex = getExercise(we.exerciseId);
          if (!ex) return null;
          const restSeconds = resolveRest({
            routineRest: we.restSeconds,
            exercisePref: data.restPrefs[we.exerciseId],
            kind: ex.kind,
            experience: settings.experience,
          });
          const prevGroup = exercises[i - 1]?.supersetGroup;
          const joined = !!we.supersetGroup && prevGroup === we.supersetGroup;
          const suggestion = dismissed.includes(we.id) || we.sets.some((s) => s.done && !isWarmup(s)) ? null : data.suggestions[we.id];
          return (
            <View key={we.id}>
              {joined ? (
                // Conexión uniforme: una línea une los ejercicios de la misma superserie.
                <View style={styles.connector} accessibilityLabel="Unido en superserie con el anterior">
                  <View style={styles.connectorLine} />
                  <Txt variant="label" style={{ color: colors.brasa }}>+ sin descanso</Txt>
                </View>
              ) : null}
              <ExerciseBlock
                we={we}
                ex={ex}
                unit={unit}
                gym={settings.gym}
                warmupMode={resolveWarmupMode(we.warmup, settings.warmupMode)}
                firstOfMuscle={firstForMuscle(day, i)}
                trackRir={settings.trackRir}
                barStart={ex.barbell ? Math.round(fromKg(toKg(settings.gym.bar, settings.gym.unit), unit) * 100) / 100 : null}
                note={data.notes[we.exerciseId] ?? ''}
                restSeconds={restSeconds}
                superset={we.supersetGroup ? letters[we.supersetGroup] : null}
                grouped={!!we.supersetGroup}
                joinedAbove={joined}
                suggestion={suggestion}
                prSets={prSets}
                focusSetId={focus?.weId === we.id ? focus.setId : null}
                menuOpen={openMenu === we.id}
                onToggleMenu={() => setOpenMenu(openMenu === we.id ? null : we.id)}
                onFocus={(setId) => setFocus({ weId: we.id, setId })}
                onPatch={(setId, patch) => patchSet(we.id, setId, patch)}
                onComplete={(set, values) => complete(we, set, values)}
                onUndo={(set) => {
                  patchSet(we.id, set.id, { done: false });
                  setFocus({ weId: we.id, setId: set.id });
                }}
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
                onRemoveWarmups={() => {
                  setOpenMenu(null);
                  removeWarmups(we);
                }}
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
                onNote={async (n) => {
                  await setExerciseNote(db, we.exerciseId, n);
                  await load();
                }}
                onSuperset={async () => {
                  await toggleSupersetWithNext(db, workout.id, we.id);
                  setOpenMenu(null);
                  await load();
                }}
                canSuperset={i < exercises.length - 1}
                onRemove={() =>
                  ask(`¿Quitar ${ex.name}?`, 'Se borran sus series de hoy.', 'Quitar', async () => {
                    await removeWorkoutExercise(db, we.id);
                    setOpenMenu(null);
                    await load();
                  }, { destructive: true })
                }
              />
            </View>
          );
        })}

        <View style={{ padding: spacing[4], gap: spacing[2], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.acero }}>
          <Button title="Agregar ejercicio" icon="plus" onPress={() => router.push({ pathname: '/ejercicios', params: { workoutId: workout.id } })} />
          <Button title="Descartar entreno" variant="ghost" onPress={descartar} style={{ alignSelf: 'center' }} />
        </View>
      </ScrollView>
      <View style={styles.restWrap}>
        <RestBar />
      </View>
      <RecordToast hit={hit} onDone={() => setHit(null)} />
    </View>
  );
}

function firstPending(exercises: WorkoutExerciseRow[]): Focus {
  for (const e of exercises) {
    const s = pendingWork(e);
    if (s) return { weId: e.id, setId: s.id };
  }
  return null;
}

function supersetLetters(exercises: WorkoutExerciseRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  let n = 0;
  for (const e of exercises) {
    if (e.supersetGroup && !(e.supersetGroup in out)) out[e.supersetGroup] = String.fromCharCode(65 + n++);
  }
  return out;
}

// ───────────────────────── Bloque de un ejercicio ─────────────────────────

function ExerciseBlock(props: {
  we: WorkoutExerciseRow;
  ex: Exercise;
  unit: Unit;
  gym: GymConfig;
  warmupMode: WarmupMode;
  firstOfMuscle: boolean;
  trackRir: boolean;
  barStart: number | null;
  note: string;
  restSeconds: number;
  superset: string | null;
  grouped: boolean;
  joinedAbove: boolean;
  suggestion: Suggestion;
  prSets: string[];
  focusSetId: string | null;
  menuOpen: boolean;
  canSuperset: boolean;
  onToggleMenu: () => void;
  onFocus: (setId: string) => void;
  onPatch: (setId: string, patch: Partial<SetRow>) => void;
  onComplete: (set: SetRow, values: Values) => void;
  /** Tocar una aproximación sugerida (todavía sin guardar): `suggested` son todas y `k` cuál. */
  onWarmupPatch: (suggested: SetRow[], k: number, patch: Partial<SetRow>) => void;
  onWarmupComplete: (suggested: SetRow[], k: number, values: Values) => void;
  onAddWarmup: (shown: SetRow[], suggested: boolean, workKg: number | null) => void;
  onRemoveWarmups: () => void;
  onUndo: (set: SetRow) => void;
  onApply: (s: NonNullable<Suggestion>) => void;
  onDismiss: () => void;
  onAddSet: () => void;
  onDeleteSet: (set: SetRow) => void;
  onRest: (seconds: number) => void;
  onNote: (note: string) => void;
  onSuperset: () => void;
  onRemove: () => void;
}) {
  const { we, ex, unit, gym, warmupMode, firstOfMuscle } = props;
  const [editingNote, setEditingNote] = useState(false);
  const [noteText, setNoteText] = useState(props.note);
  useEffect(() => setNoteText(props.note), [props.note]);
  const range = we.repMin && we.repMax ? `${we.repMin}–${we.repMax} reps` : null;
  const bodyweight = ex.equipment === 'Peso corporal';

  // Series de trabajo abajo; las de aproximación, en su propia fila plegada.
  const work = we.sets.filter((s) => !isWarmup(s));
  const saved = we.sets.filter(isWarmup);
  const first = work.find((s) => s.type !== 'drop') ?? work[0];
  const workKg = first ? (first.weightKg ?? previousFor(we.sets, we.sets.indexOf(first), we.previous)?.weightKg ?? null) : null;
  const canSuggest = warmupMode === 'auto' && saved.length === 0 && !work.some((s) => s.done);
  const suggested = useMemo<SetRow[]>(
    () =>
      canSuggest
        ? suggestWarmups({ workKg, kind: ex.kind, equipment: ex.equipment, barbell: ex.barbell, gym, unit, firstForMuscle: firstOfMuscle }).map((w, k) => ({
            id: `sugerida-${we.id}-${k}`,
            position: k,
            type: 'warmup',
            weightKg: w.kg,
            reps: w.reps,
            rir: null,
            done: false,
          }))
        : [],
    [canSuggest, workKg, ex.kind, ex.equipment, ex.barbell, gym, unit, firstOfMuscle, we.id],
  );
  const isSuggested = saved.length === 0;
  const warm = isSuggested ? suggested : saved;
  const [warmOpen, setWarmOpen] = useState(false);

  function toggleWarm() {
    setWarmOpen(!warmOpen);
    // Al abrir, queda lista la primera aproximación; al cerrar, la serie de trabajo.
    const target = (warmOpen ? work : warm).find((s) => !s.done);
    if (target) props.onFocus(target.id);
  }

  function addWarm() {
    setWarmOpen(true);
    props.onAddWarmup(warm, isSuggested && warm.length > 0, workKg);
  }

  return (
    // Región común: los ejercicios de una superserie comparten fondo.
    <View style={[styles.block, props.grouped && styles.blockGrouped, props.joinedAbove && { borderTopWidth: 0, paddingTop: spacing[2] }]}>
      <View style={styles.blockHeader}>
        <Tap onPress={() => router.push({ pathname: '/ejercicio/[id]', params: { id: ex.id } })} accessibilityLabel={`Ver cómo se hace ${ex.name}`} style={{ borderRadius: radius.md }}>
          <ExerciseThumb id={ex.id} size={44} />
        </Tap>
        <View style={{ flex: 1, gap: 2 }}>
          {props.superset && !props.joinedAbove ? <Badge label={`Superserie ${props.superset}`} tone="brasa" /> : null}
          <Txt variant="subtitulo" numberOfLines={2}>
            {ex.name}
          </Txt>
          <Txt variant="caption">{[range, `descanso ${formatClock(props.restSeconds)}`].filter(Boolean).join(' · ')}</Txt>
        </View>
        <IconButton name="more" label={`Opciones de ${ex.name}`} onPress={props.onToggleMenu} filled={props.menuOpen} />
      </View>

      {props.suggestion?.kind === 'reps' ? (
        // Meta de reps: discreta (no es un cambio de peso), en una sola línea.
        <View style={styles.repsGoal}>
          <Icon name="arrowUp" color={colors.brasa} size={14} />
          <Txt variant="caption" style={{ flex: 1, color: colors.ink }}>
            {props.suggestion.text}
          </Txt>
          <Button title="Usar" variant="ghost" onPress={() => props.onApply(props.suggestion!)} style={{ minHeight: 32 }} />
        </View>
      ) : props.suggestion ? (
        <View style={styles.suggestion}>
          <Icon name={props.suggestion.kind === 'up-weight' ? 'arrowUp' : 'down'} color={colors.brasa} size={18} />
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong">
              {props.suggestion.kind === 'up-weight'
                ? props.suggestion.bodyweight
                  ? `Agrega ${formatWeight(props.suggestion.weightKg, unit)} de lastre`
                  : `Hoy sube a ${formatWeight(props.suggestion.weightKg, unit)}`
                : `Descarga: ${formatWeight(props.suggestion.weightKg, unit)}`}
            </Txt>
            <Txt variant="caption" style={{ color: colors.ink }}>
              {props.suggestion.text}
            </Txt>
          </View>
          <View style={{ gap: 4 }}>
            <Button title="Aplicar" variant="primary" onPress={() => props.onApply(props.suggestion!)} style={{ minHeight: 40 }} />
            <Button title="Ahora no" variant="ghost" onPress={props.onDismiss} style={{ minHeight: 32 }} />
          </View>
        </View>
      ) : null}

      {props.note && !editingNote ? (
        <Tap onPress={() => setEditingNote(true)} style={styles.note} pressedStyle={{ opacity: 0.6 }}>
          <Icon name="note" size={14} color={colors.inkMuted} />
          <Txt variant="caption" style={{ flex: 1, color: colors.ink }}>
            {props.note}
          </Txt>
        </Tap>
      ) : null}
      {editingNote ? (
        <TextInput
          value={noteText}
          onChangeText={setNoteText}
          autoFocus
          placeholder="Ej: asiento en la posición 4"
          placeholderTextColor={colors.inkMuted}
          onBlur={() => {
            setEditingNote(false);
            props.onNote(noteText);
          }}
          style={styles.noteInput}
          accessibilityLabel="Nota del ejercicio"
        />
      ) : null}

      {/* Divulgación progresiva: lo que se usa poco vive detrás de ⋯ */}
      {props.menuOpen ? (
        <View style={styles.menu}>
          {ex.barbell ? (
            <Chip
              label="Discos"
              onPress={() => {
                const focused = [...warm, ...work].find((s) => s.id === props.focusSetId) ?? work.find((s) => !s.done) ?? work[0];
                const i = focused ? we.sets.indexOf(focused) : -1;
                const lastDone = [...we.sets].reverse().find((s) => s.done && s.weightKg != null);
                const kg = focused?.weightKg ?? (i >= 0 ? previousFor(we.sets, i, we.previous)?.weightKg : null) ?? lastDone?.weightKg ?? 0;
                router.push({ pathname: '/discos', params: { kg: String(kg) } });
              }}
            />
          ) : null}
          <Chip label="Progreso" onPress={() => router.push({ pathname: '/progreso/[id]', params: { id: ex.id } })} />
          <Chip label="Nota" onPress={() => setEditingNote(true)} />
          <Chip label="−15 s descanso" onPress={() => props.onRest(Math.max(15, props.restSeconds - 15))} />
          <Chip label="+15 s descanso" onPress={() => props.onRest(props.restSeconds + 15)} />
          {props.canSuperset || props.superset ? (
            <Chip label={props.superset ? 'Separar superserie' : 'Superserie con el siguiente'} onPress={props.onSuperset} />
          ) : null}
          {warmupMode !== 'off' ? <Chip label="+ Aproximación" onPress={addWarm} /> : null}
          {warm.some((s) => !s.done) ? <Chip label="Quitar aproximaciones" onPress={props.onRemoveWarmups} /> : null}
          <Chip label="Quitar ejercicio" onPress={props.onRemove} />
        </View>
      ) : null}

      {/* Aproximación: discreta y plegada. Una sola línea dice cuántas y con qué peso. */}
      {warm.length ? (
        <View>
          <Tap
            onPress={toggleWarm}
            accessibilityRole="button"
            accessibilityState={{ expanded: warmOpen }}
            accessibilityLabel={`Series de aproximación: ${warmupSummary(warm, unit)}`}
            style={styles.warmHead}
            pressedStyle={{ opacity: 0.6 }}>
            <Txt variant="caption" style={{ flex: 1 }}>
              Aproximación · {warmupSummary(warm, unit)}
            </Txt>
            <Icon name={warmOpen ? 'up' : 'down'} size={16} color={colors.inkMuted} />
          </Tap>
          {warmOpen ? (
            <>
              {warm.map((set, k) => {
                const prev = previousFor(warm, k, we.previous);
                const focused = props.focusSetId === set.id && !set.done;
                return (
                  // La llave es el puesto: al guardar una sugerida cambia su id, pero la fila es la misma.
                  <View key={k}>
                    <SetLine
                      set={set}
                      number={SET_TYPE_LABEL.warmup.short}
                      prev={prev}
                      unit={unit}
                      repsHint={null}
                      focused={focused}
                      bodyweight={bodyweight}
                      isRecord={false}
                      onPress={() => (set.done ? props.onUndo(set) : props.onFocus(set.id))}
                      onCycleType={() => (isSuggested ? props.onFocus(set.id) : props.onPatch(set.id, { type: nextSetType(set.type) }))}
                      onLongPress={() =>
                        isSuggested
                          ? ask('¿Quitar las aproximaciones?', 'Solo por hoy, en este ejercicio.', 'Quitar', props.onRemoveWarmups, { destructive: true })
                          : ask('¿Borrar esta serie?', undefined, 'Borrar', () => props.onDeleteSet(set), { destructive: true })
                      }
                    />
                    {focused ? (
                      <SetEditor
                        set={set}
                        prev={prev}
                        unit={unit}
                        startWeight={props.barStart}
                        repsHint={null}
                        bodyweight={bodyweight}
                        trackRir={false}
                        onPatch={(patch) => (isSuggested ? props.onWarmupPatch(suggested, k, patch) : props.onPatch(set.id, patch))}
                        onComplete={(v) => {
                          // Con la última hecha, la fila se vuelve a plegar.
                          if (warm.every((s) => s.done || s.id === set.id)) setWarmOpen(false);
                          if (isSuggested) props.onWarmupComplete(suggested, k, v);
                          else props.onComplete(set, v);
                        }}
                      />
                    ) : null}
                  </View>
                );
              })}
              {warmupMode !== 'off' ? (
                <Button title="Aproximación" variant="ghost" icon="plus" onPress={addWarm} style={{ alignSelf: 'flex-start' }} />
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      {/* Proximidad: anterior, peso y reps en la misma fila */}
      <View style={styles.tableHead}>
        <Txt variant="label" style={styles.colSet}>Serie</Txt>
        <Txt variant="label" style={styles.colPrev}>Anterior</Txt>
        <Txt variant="label" style={styles.colVal}>{unit}</Txt>
        <Txt variant="label" style={styles.colVal}>Reps</Txt>
        <View style={styles.colCheck} />
      </View>

      {work.map((set, i) => {
        const prev = previousFor(work, i, we.previous);
        const focused = props.focusSetId === set.id && !set.done;
        return (
          <View key={set.id}>
            <SetLine
              set={set}
              number={String(i + 1)}
              prev={prev}
              unit={unit}
              repsHint={we.repMax}
              focused={focused}
              bodyweight={bodyweight}
              isRecord={props.prSets.includes(set.id)}
              onPress={() => (set.done ? props.onUndo(set) : props.onFocus(set.id))}
              onCycleType={() => {
                const type = nextSetType(set.type);
                if (type === 'warmup') setWarmOpen(true); // la serie se pasa a esa fila: que se vea
                props.onPatch(set.id, { type });
              }}
              onLongPress={() =>
                ask('¿Borrar esta serie?', undefined, 'Borrar', () => props.onDeleteSet(set), { destructive: true })
              }
            />
            {focused ? (
              <SetEditor
                set={set}
                prev={prev}
                unit={unit}
                startWeight={props.barStart}
                repsHint={we.repMax}
                bodyweight={bodyweight}
                trackRir={props.trackRir}
                onPatch={(patch) => props.onPatch(set.id, patch)}
                onComplete={(v) => props.onComplete(set, v)}
              />
            ) : null}
          </View>
        );
      })}

      <Button title="Agregar serie" variant="ghost" icon="plus" onPress={props.onAddSet} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

function SetLine({
  set,
  number,
  prev,
  unit,
  repsHint,
  focused,
  bodyweight,
  isRecord,
  onPress,
  onCycleType,
  onLongPress,
}: {
  set: SetRow;
  number: string;
  prev: PrevSet | null;
  unit: Unit;
  repsHint: number | null;
  focused: boolean;
  bodyweight: boolean;
  isRecord: boolean;
  onPress: () => void;
  onCycleType: () => void;
  onLongPress: () => void;
}) {
  const typeShort = SET_TYPE_LABEL[set.type].short;
  const warm = isWarmup(set);
  const w = set.weightKg ?? prev?.weightKg ?? null;
  const r = set.reps ?? prev?.reps ?? repsHint;
  const ghost = !set.done && set.weightKg == null && set.reps == null;
  // Reconocer en vez de recordar: lo de la vez pasada siempre a la vista.
  const prevText = prev ? `${prev.weightKg == null ? (bodyweight ? 'PC' : '—') : formatNumber(fromKg(prev.weightKg, unit), 2)}×${prev.reps ?? '—'}` : '—';
  return (
    <Tap
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${warm ? 'Aproximación' : `Serie ${number}`}${set.done ? ', completada. Toca para desmarcar' : ''}${isRecord ? ', récord' : ''}`}
      style={[styles.setLine, set.done && { backgroundColor: isRecord ? colors.oroTenue : warm ? colors.yunque : colors.brasaTenue }, focused && { backgroundColor: colors.carbon }]}
      pressedStyle={{ backgroundColor: colors.acero }}>
      <Tap onPress={onCycleType} hitSlop={6} style={styles.colSet} pressedStyle={{ opacity: 0.5 }} accessibilityLabel={`Tipo de serie: ${SET_TYPE_LABEL[set.type].long}. Toca para cambiar`}>
        <View style={[styles.setNum, set.type !== 'normal' && { backgroundColor: colors.acero }]}>
          <Txt variant="bodyStrong" style={[{ fontVariant: ['tabular-nums'] }, warm && { color: colors.inkMuted }]}>
            {set.type === 'normal' || set.type === 'warmup' ? number : `${number}${typeShort}`}
          </Txt>
        </View>
      </Tap>
      <Txt variant="caption" style={styles.colPrev} numberOfLines={1}>
        {prevText}
      </Txt>
      <Txt variant="bodyStrong" style={[styles.colVal, (ghost || warm) && { color: colors.inkMuted }]}>
        {w == null ? (bodyweight ? 'PC' : '—') : formatNumber(fromKg(w, unit), 2)}
      </Txt>
      <Txt variant="bodyStrong" style={[styles.colVal, (ghost || warm) && { color: colors.inkMuted }]}>
        {r ?? '—'}
      </Txt>
      <View style={styles.colCheck}>
        <View
          style={[
            styles.check,
            set.done && (warm ? { backgroundColor: colors.inkMuted } : { backgroundColor: isRecord ? colors.oro : colors.brasa, borderColor: isRecord ? colors.oro : colors.brasa }),
          ]}>
          {set.done ? <Icon name={isRecord ? 'trophy' : 'check'} size={15} color={colors.onBrasa} /> : null}
        </View>
      </View>
    </Tap>
  );
}

function SetEditor({
  set,
  prev,
  unit,
  startWeight,
  repsHint,
  bodyweight,
  trackRir,
  onPatch,
  onComplete,
}: {
  set: SetRow;
  prev: PrevSet | null;
  unit: Unit;
  startWeight: number | null;
  repsHint: number | null;
  bodyweight: boolean;
  trackRir: boolean;
  onPatch: (p: Partial<SetRow>) => void;
  onComplete: (v: { weightKg: number | null; reps: number | null; rir: number | null }) => void;
}) {
  const weightKg = set.weightKg ?? prev?.weightKg ?? null;
  const reps = set.reps ?? prev?.reps ?? repsHint ?? null;
  const displayWeight = useMemo(() => (weightKg == null ? null : Math.round(fromKg(weightKg, unit) * 100) / 100), [weightKg, unit]);
  // Se habilita apenas hay reps y peso (en ejercicios con peso corporal, el peso es opcional).
  const ready = reps != null && reps > 0 && (bodyweight || weightKg != null);

  return (
    <View style={styles.editor}>
      <View style={{ flexDirection: 'row', gap: spacing[3] }}>
        <BigStepper
          label={bodyweight ? 'Lastre' : 'Peso'}
          unit={unit}
          value={displayWeight}
          step={weightStep(unit)}
          startAt={startWeight}
          emptyText={bodyweight ? 'PC' : '—'}
          onChange={(v) => onPatch({ weightKg: v == null ? null : toKg(v, unit), reps })}
        />
        <BigStepper label="Reps" value={reps} step={1} decimals={false} onChange={(v) => onPatch({ reps: v, weightKg })} />
      </View>
      {trackRir ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2], flexWrap: 'wrap' }}>
          <Txt variant="label">RIR</Txt>
          {[0, 1, 2, 3, 4].map((n) => (
            <Chip key={n} label={n === 4 ? '4+' : String(n)} selected={set.rir === n} onPress={() => onPatch({ rir: set.rir === n ? null : n })} />
          ))}
        </View>
      ) : null}
      <Button
        title="Completar serie"
        variant="primary"
        icon="check"
        disabled={!ready}
        onPress={() => onComplete({ weightKg, reps, rir: set.rir })}
        style={{ minHeight: TOUCH + 8 }}
      />
      {!ready ? (
        <Txt variant="caption" style={{ textAlign: 'center' }}>
          {reps == null ? 'Pon las repeticiones' : 'Pon el peso'} para completar la serie
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { paddingHorizontal: spacing[4], paddingBottom: spacing[2], gap: spacing[2] },
  progressTrack: { height: 4, backgroundColor: colors.acero, borderRadius: radius.sm, overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: colors.brasa },
  block: {
    paddingTop: spacing[4],
    paddingBottom: spacing[2],
    paddingHorizontal: spacing[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.acero,
    gap: spacing[2],
  },
  blockGrouped: { backgroundColor: '#161514' },
  connector: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing[4] + 20, backgroundColor: '#161514', paddingVertical: 2 },
  connectorLine: { width: 2, height: 20, backgroundColor: colors.brasa, borderRadius: 1 },
  blockHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.brasaTenue,
    borderRadius: radius.lg,
    padding: spacing[3],
  },
  note: { flexDirection: 'row', gap: spacing[2], alignItems: 'center', paddingVertical: spacing[1] },
  repsGoal: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingLeft: spacing[1] },
  noteInput: {
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inkMuted,
    padding: spacing[3],
    fontSize: 15,
  },
  menu: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], paddingVertical: spacing[1] },
  warmHead: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: TOUCH, paddingHorizontal: spacing[1] },
  tableHead: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing[2], paddingHorizontal: spacing[1] },
  colSet: { width: 52 },
  colPrev: { flex: 1.3 },
  colVal: { flex: 1, textAlign: 'center' },
  colCheck: { width: 44, alignItems: 'flex-end' },
  setLine: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TOUCH,
    paddingHorizontal: spacing[1],
    borderRadius: radius.md,
  },
  setNum: {
    minWidth: 32,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  check: {
    width: 30,
    height: 30,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.inkMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editor: {
    backgroundColor: colors.yunque,
    borderRadius: radius.lg,
    padding: spacing[3],
    gap: spacing[3],
    marginTop: spacing[1],
    marginBottom: spacing[2],
  },
  restWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});

