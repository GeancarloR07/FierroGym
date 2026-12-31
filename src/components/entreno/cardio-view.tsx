import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigStepper } from '@/components/big-stepper';
import { HideVideoRow } from '@/components/exercise-media';
import { MiniStepper } from '@/components/mini-stepper';
import { RestBar } from '@/components/rest-bar';
import { afterClose, Sheet } from '@/components/sheet';
import { Button, Divider, ExerciseThumb, Icon, LinkRow, Row, Tap, Txt } from '@/components/ui';
import type { Exercise } from '@/data/exercises';
import type { SetRow, WorkoutExerciseRow } from '@/db/repo';
import { cardioMinutes, DEFAULT_CARDIO_MIN, elapsedOf, formatStopwatch, MAX_CARDIO_MIN } from '@/lib/cardio';
import { useCardioSeconds, useCardioTimer } from '@/state/cardio-timer';
import { colors, column, fonts, radius, spacing, TOUCH } from '@/theme';

/** Cardio: solo el cronómetro. Nada de velocidad, inclinación ni calorías. */
export function CardioView(props: {
  we: WorkoutExerciseRow;
  ex: Exercise;
  note: string;
  menuOpen: boolean;
  onCloseMenu: () => void;
  onPatch: (setId: string, patch: Partial<SetRow>) => void;
  onComplete: (set: SetRow, seconds: number) => void;
  onUndo: (set: SetRow) => void;
  onGoal: (minutes: number | null) => void;
  onNote: (note: string) => void;
  onRemove: () => void;
  /** Se guardó el tiempo de otro cardio que estaba corriendo: hay que volver a leer. */
  onReload: () => void;
  whenDone: { title: string; onPress: () => void };
  children?: ReactNode;
}) {
  const { we, ex } = props;
  const insets = useSafeAreaInsets();
  const timer = useCardioTimer();
  const set = we.sets.find((s) => !s.done) ?? we.sets[0] ?? null;
  const watch = set && timer.watch?.setId === set.id ? timer.watch : null;
  const seconds = useCardioSeconds(watch, set?.durationS ?? null);
  const [fixing, setFixing] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [editingNote, setEditingNote] = useState(false);
  const [noteText, setNoteText] = useState(props.note);
  useEffect(() => setNoteText(props.note), [props.note]);

  const goal = we.cardioMin ? we.cardioMin * 60 : null;
  const reached = goal != null && seconds >= goal;
  const last = we.previous.find((p) => p.durationS)?.durationS ?? null;

  const leave = (fn: () => void) => {
    props.onCloseMenu();
    afterClose(fn);
  };

  async function start() {
    if (!set) return;
    const other = timer.watch && timer.watch.setId !== set.id;
    await timer.start(set.id, ex.name, set.durationS ?? 0, goal);
    if (other) props.onReload();
  }

  function pause() {
    if (!set || !watch) return;
    props.onPatch(set.id, { durationS: elapsedOf(watch, Date.now()) });
    timer.pause();
  }

  function openFix() {
    setMinutes(seconds ? cardioMinutes(seconds) : (we.cardioMin ?? null));
    setFixing(true);
  }

  function saveFix() {
    setFixing(false);
    if (!set || !minutes) return;
    // Si no movió los minutos, no se pierden los segundos.
    if (minutes === cardioMinutes(seconds)) return;
    if (watch) timer.correct(minutes * 60);
    else props.onPatch(set.id, { durationS: minutes * 60 });
  }

  function setGoal(min: number | null) {
    props.onGoal(min);
    if (watch) timer.setGoal(min ? min * 60 : null);
  }

  return (
    <>
      <ScrollView contentContainerStyle={{ ...column, flexGrow: 1, padding: spacing[4], paddingTop: spacing[2], gap: spacing[3] }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          <Tap onPress={() => router.push({ pathname: '/ejercicio/[id]', params: { id: ex.id } })} accessibilityLabel={`Ver cómo se hace ${ex.name}`} style={{ borderRadius: radius.md }}>
            <ExerciseThumb id={ex.id} size={64} />
          </Tap>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="titulo" numberOfLines={2} style={{ fontSize: 28, lineHeight: 30 }}>{ex.name}</Txt>
            <Txt variant="caption">{last ? `La vez pasada: ${cardioMinutes(last)} min` : 'Solo cuenta el tiempo'}</Txt>
          </View>
        </View>

        {props.note && !editingNote ? (
          <Tap onPress={() => setEditingNote(true)} style={styles.line} pressedStyle={{ opacity: 0.6 }} accessibilityLabel={`Nota: ${props.note}. Toca para cambiarla`}>
            <Icon name="note" size={16} color={colors.inkMuted} />
            <Txt variant="caption" style={{ flex: 1, color: colors.ink }}>{props.note}</Txt>
          </Tap>
        ) : null}
        {editingNote ? (
          <TextInput
            value={noteText}
            onChangeText={setNoteText}
            autoFocus
            placeholder="Ej: la caminadora del fondo"
            placeholderTextColor={colors.inkMuted}
            onBlur={() => {
              setEditingNote(false);
              props.onNote(noteText);
            }}
            style={styles.noteInput}
            accessibilityLabel="Nota del ejercicio"
          />
        ) : null}

        <Tap onPress={openFix} disabled={!set} style={styles.clock} pressedStyle={{ opacity: 0.7 }} accessibilityRole="button" accessibilityLabel={`Llevas ${formatStopwatch(seconds)}. Toca para corregir el tiempo`}>
          <Txt variant="label" style={{ color: watch ? colors.ink : colors.inkMuted }}>{set?.done ? 'Hiciste' : watch ? 'Contando' : seconds ? 'En pausa' : 'Listo para empezar'}</Txt>
          <Txt variant="numero" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 96, lineHeight: 104, fontVariant: ['tabular-nums'], color: seconds || watch ? colors.ink : colors.inkMuted }}>
            {formatStopwatch(seconds)}
          </Txt>
          {goal != null ? (
            <>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.min(100, (seconds / goal) * 100)}%` }]} />
              </View>
              <Txt style={{ color: reached ? colors.ink : colors.inkMuted }}>
                {reached ? `Cumpliste los ${we.cardioMin} min. Puedes parar o seguir.` : `de ${formatStopwatch(goal)}`}
              </Txt>
            </>
          ) : null}
          <Txt variant="caption">{seconds ? 'Toca el tiempo para corregirlo' : '¿Ya lo hiciste? Toca el tiempo y pon los minutos'}</Txt>
        </Tap>

        {props.children}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
        <View style={{ ...column, gap: spacing[2] }}>
          <RestBar />
          {!set || set.done ? (
            <Button title={props.whenDone.title} variant="primary" onPress={props.whenDone.onPress} style={styles.main} />
          ) : (
            <View style={{ flexDirection: 'row', gap: spacing[2] }}>
              {seconds > 0 ? <Button title="Terminar" icon="check" onPress={() => props.onComplete(set, seconds)} style={{ ...styles.main, flex: 1 }} /> : null}
              {watch ? (
                <Button title="Pausar" icon="pause" variant="primary" onPress={pause} style={{ ...styles.main, flex: 1 }} />
              ) : (
                <Button title={seconds ? 'Seguir' : 'Iniciar'} icon="play" variant="primary" onPress={start} style={{ ...styles.main, flex: 1 }} />
              )}
            </View>
          )}
        </View>
      </View>

      <Sheet visible={fixing} onClose={() => setFixing(false)} title="Corregir el tiempo">
        <View style={{ padding: spacing[4], gap: spacing[4] }}>
          <BigStepper large label="Minutos" value={minutes} step={1} min={1} decimals={false} startAt={DEFAULT_CARDIO_MIN} onChange={(n) => setMinutes(n == null ? null : Math.min(360, n))} />
          <Button title="Guardar" variant="primary" disabled={!minutes} onPress={saveFix} />
        </View>
      </Sheet>

      <Sheet visible={props.menuOpen} onClose={props.onCloseMenu} title={ex.name}>
        <Row>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong">Meta de hoy</Txt>
            <Txt variant="caption">{we.cardioMin ? 'Te avisa al llegar; el tiempo sigue' : 'Sin meta: solo cuenta el tiempo'}</Txt>
          </View>
          {we.cardioMin ? (
            <MiniStepper label="Minutos" value={we.cardioMin} min={5} max={MAX_CARDIO_MIN} step={5} format={(n) => `${n} min`} onChange={setGoal} hideLabel />
          ) : (
            <Button title="Poner meta" style={{ backgroundColor: colors.acero }} onPress={() => setGoal(DEFAULT_CARDIO_MIN)} />
          )}
        </Row>
        {we.cardioMin ? <LinkRow icon="close" title="Quitar la meta" onPress={() => setGoal(null)} /> : null}
        <Divider />
        {set?.done ? <LinkRow icon="undo" title="Sumarle más tiempo" onPress={() => { props.onCloseMenu(); props.onUndo(set); }} /> : null}
        <LinkRow icon="play" title="Ver cómo se hace" onPress={() => leave(() => router.push({ pathname: '/ejercicio/[id]', params: { id: ex.id } }))} />
        <HideVideoRow id={ex.id} onDone={props.onCloseMenu} />
        <LinkRow icon="note" title={props.note ? 'Cambiar la nota' : 'Escribir una nota'} onPress={() => leave(() => setEditingNote(true))} />
        <LinkRow icon="trash" title="Quitar este cardio de hoy" onPress={() => leave(props.onRemove)} />
      </Sheet>
    </>
  );
}

/** Mientras el cardio corre y estás viendo otro ejercicio: el tiempo a la vista y a un toque. */
export function CardioRunning({ onPress }: { onPress: () => void }) {
  const { watch } = useCardioTimer();
  const seconds = useCardioSeconds(watch, null);
  if (!watch) return null;
  return (
    <Tap onPress={onPress} style={styles.running} accessibilityRole="button" accessibilityLabel={`${watch.label} corriendo, ${formatStopwatch(seconds)}. Toca para volver`}>
      <Icon name="timer" size={18} />
      <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{watch.label}</Txt>
      <Txt variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{formatStopwatch(seconds)}</Txt>
    </Tap>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 28 },
  noteInput: {
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inkMuted,
    padding: spacing[3],
    fontFamily: fonts.sans,
    fontSize: 16,
  },
  clock: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[2], paddingVertical: spacing[6], borderRadius: radius.lg },
  track: { alignSelf: 'stretch', height: 10, borderRadius: radius.sm, backgroundColor: colors.acero, overflow: 'hidden' },
  fill: { height: 10, borderRadius: radius.sm, backgroundColor: colors.brasa },
  footer: { paddingHorizontal: spacing[4], paddingTop: spacing[2], backgroundColor: colors.carbon, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.acero },
  main: { minHeight: TOUCH + 12 },
  running: {
    ...column,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    minHeight: 48,
    paddingHorizontal: spacing[4],
    backgroundColor: colors.brasaTenue,
  },
});
