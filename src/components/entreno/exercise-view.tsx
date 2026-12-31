import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigStepper } from '@/components/big-stepper';
import { MiniStepper } from '@/components/mini-stepper';
import { RestBar } from '@/components/rest-bar';
import { afterClose, Sheet } from '@/components/sheet';
import { HideVideoRow } from '@/components/exercise-media';
import { Tip } from '@/components/tip';
import { Button, Card, Chip, Divider, ExerciseThumb, Icon, LinkRow, Tap, Txt } from '@/components/ui';
import type { Exercise } from '@/data/exercises';
import type { SetRow, WorkoutExerciseRow } from '@/db/repo';
import type { GymConfig } from '@/lib/plates';
import { previousFor, SET_TYPE_HELP, SET_TYPE_LABEL, SET_TYPES } from '@/lib/prefill';
import type { Suggestion } from '@/lib/progression';
import { formatClock } from '@/lib/rest';
import { formatNumber, formatWeight, fromKg, toKg, weightStep, type Unit } from '@/lib/units';
import { suggestWarmups, type WarmupMode } from '@/lib/warmup';
import { colors, column, fonts, radius, spacing, TOUCH } from '@/theme';

export type Values = { weightKg: number | null; reps: number | null; rir: number | null };
const isWarmup = (s: { type: SetRow['type'] }) => s.type === 'warmup';

/** Un ejercicio a pantalla completa: la serie que toca, dos números grandes y un botón. */
export function ExerciseView(props: {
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
  /** "Superserie A · sin descanso con Remo" */
  superset: string | null;
  suggestion: Suggestion;
  prSets: string[];
  setId: string | null;
  canSuperset: boolean;
  menuOpen: boolean;
  onCloseMenu: () => void;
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
  /** Botón principal cuando este ejercicio ya no tiene series por hacer. */
  whenDone: { title: string; onPress: () => void };
  /** "Después sigue…" y lo demás del entreno. */
  children?: ReactNode;
}) {
  const { we, ex, unit, gym, warmupMode, firstOfMuscle } = props;
  const insets = useSafeAreaInsets();
  const [editingNote, setEditingNote] = useState(false);
  const [noteText, setNoteText] = useState(props.note);
  useEffect(() => setNoteText(props.note), [props.note]);
  const bodyweight = ex.equipment === 'Peso corporal';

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
            durationS: null,
            done: false,
          }))
        : [],
    [canSuggest, workKg, ex.kind, ex.equipment, ex.barbell, gym, unit, firstOfMuscle, we.id],
  );
  const isSuggested = saved.length === 0;
  const warm = isSuggested ? suggested : saved;

  // La serie elegida, sea de trabajo o de aproximación.
  const warmIndex = warm.findIndex((s) => s.id === props.setId);
  const set = warmIndex >= 0 ? warm[warmIndex] : (work.find((s) => s.id === props.setId) ?? null);
  const list = warmIndex >= 0 ? warm : work;
  const prev = set ? previousFor(list, list.indexOf(set), we.previous) : null;
  const repsHint = warmIndex >= 0 ? null : we.repMax;
  const weightKg = set?.weightKg ?? prev?.weightKg ?? null;
  const reps = set?.reps ?? prev?.reps ?? repsHint ?? null;
  // Se habilita apenas hay reps y peso (en ejercicios con el propio cuerpo, el peso es opcional).
  const ready = reps != null && reps > 0 && (bodyweight || weightKg != null);

  function patch(p: Partial<SetRow>) {
    if (!set) return;
    // Una serie ya completada se puede corregir, pero no dejar sin repeticiones.
    if (set.done && 'reps' in p && !p.reps) return;
    if (warmIndex >= 0 && isSuggested) props.onWarmupPatch(suggested, warmIndex, p);
    else props.onPatch(set.id, p);
  }

  function complete() {
    if (!set) return;
    const v = { weightKg, reps, rir: set.rir };
    if (warmIndex >= 0 && isSuggested) props.onWarmupComplete(suggested, warmIndex, v);
    else props.onComplete(set, v);
  }

  const leave = (fn: () => void) => {
    props.onCloseMenu();
    afterClose(fn);
  };

  const goal = we.repMin && we.repMax ? (we.repMin === we.repMax ? `${we.repMin} repeticiones` : `${we.repMin} a ${we.repMax} repeticiones`) : null;
  const setName = set ? (warmIndex >= 0 ? 'Aproximación' : `Serie ${work.indexOf(set) + 1}`) : null;
  const nextSet = work.find((s) => !s.done);

  return (
    <>
      <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], paddingTop: spacing[2], gap: spacing[3] }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          <Tap onPress={() => router.push({ pathname: '/ejercicio/[id]', params: { id: ex.id } })} accessibilityLabel={`Ver cómo se hace ${ex.name}`} style={{ borderRadius: radius.md }}>
            <ExerciseThumb id={ex.id} size={64} />
          </Tap>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="titulo" numberOfLines={2} style={{ fontSize: 28, lineHeight: 30 }}>{ex.name}</Txt>
            <Txt variant="caption">{[goal, `descanso ${formatClock(props.restSeconds)}`].filter(Boolean).join(' · ')}</Txt>
          </View>
        </View>

        {props.superset ? (
          <View style={styles.line}>
            <Icon name="link" color={colors.inkMuted} size={16} />
            <Txt variant="caption" style={{ flex: 1, color: colors.ink }}>{props.superset}</Txt>
          </View>
        ) : null}

        {props.suggestion ? (
          <Card style={{ backgroundColor: colors.brasaTenue, gap: spacing[2] }}>
            <Txt variant="bodyStrong">
              {props.suggestion.kind === 'up-weight'
                ? props.suggestion.bodyweight
                  ? `Hoy agrega ${formatWeight(props.suggestion.weightKg, unit)}`
                  : `Hoy sube a ${formatWeight(props.suggestion.weightKg, unit)}`
                : props.suggestion.kind === 'deload'
                  ? `Hoy baja a ${formatWeight(props.suggestion.weightKg, unit)}`
                  : 'Tu meta de hoy'}
            </Txt>
            <Txt variant="caption" style={{ color: colors.ink }}>{props.suggestion.text}</Txt>
            <View style={{ flexDirection: 'row', gap: spacing[2] }}>
              <Button title="Usar" onPress={() => props.onApply(props.suggestion!)} style={{ backgroundColor: colors.acero, minWidth: 96 }} />
              <Button title="Ahora no" onPress={props.onDismiss} style={{ backgroundColor: 'transparent' }} />
            </View>
          </Card>
        ) : null}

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

        {/* Las series como fichas: se ve cuántas van y cuál sigue sin leer una tabla. */}
        <View style={styles.chips}>
          {[...warm, ...work].map((s, k) => {
            const w = k < warm.length;
            const num = w ? SET_TYPE_LABEL.warmup.short : String(k - warm.length + 1);
            const record = props.prSets.includes(s.id);
            return (
              <SetChip
                key={w ? `a${k}` : s.id}
                set={s}
                number={num}
                unit={unit}
                record={record}
                selected={s.id === props.setId}
                onPress={() => props.onFocus(s.id)}
              />
            );
          })}
          <Tap onPress={props.onAddSet} style={[styles.chip, styles.chipAdd]} accessibilityRole="button" accessibilityLabel="Agregar una serie">
            <Icon name="plus" color={colors.inkMuted} size={20} />
          </Tap>
        </View>
        {warm.some((s) => !s.done) ? <Tip id="entreno-aproximacion">Las A son de aproximación: más livianas, para llegar listo al peso. Hazlas si quieres.</Tip> : null}

        {set ? (
          <View style={{ gap: spacing[3] }}>
            <Txt style={{ color: colors.inkMuted }}>
              {prev
                ? `La vez pasada: ${prev.weightKg == null ? (bodyweight ? 'solo tu peso' : 'sin peso') : formatWeight(prev.weightKg, unit)} × ${prev.reps ?? '—'}`
                : warmIndex >= 0
                  ? SET_TYPE_HELP.warmup
                  : 'Primera vez: empieza con un peso que controles bien.'}
            </Txt>
            <BigStepper
              large
              label={bodyweight ? 'Peso extra' : 'Peso'}
              unit={unit}
              value={weightKg == null ? null : Math.round(fromKg(weightKg, unit) * 100) / 100}
              step={weightStep(unit)}
              startAt={props.barStart}
              emptyText={bodyweight ? 'Tu peso' : '—'}
              onChange={(v) => patch({ weightKg: v == null ? null : toKg(v, unit), reps })}
            />
            <BigStepper large label="Repeticiones" value={reps} step={1} decimals={false} onChange={(v) => patch({ reps: v, weightKg })} />
            {props.trackRir && warmIndex < 0 ? (
              <View style={{ gap: spacing[2] }}>
                <Txt variant="label" style={{ textAlign: 'center' }}>¿Cuántas más te salían?</Txt>
                <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing[2] }}>
                  {[0, 1, 2, 3, 4].map((n) => (
                    <Chip key={n} label={n === 4 ? '4 o más' : String(n)} selected={set.rir === n} onPress={() => patch({ rir: set.rir === n ? null : n })} />
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : work.length ? (
          <View style={{ paddingVertical: spacing[4], gap: spacing[1] }}>
            <Txt variant="subtitulo">Listo este ejercicio</Txt>
            <Txt style={{ color: colors.inkMuted }}>Toca una serie si quieres corregirla.</Txt>
          </View>
        ) : null}

        {props.children}
      </ScrollView>

      {/* Fitts: lo que más se toca, grande, abajo y siempre en el mismo sitio. */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
        <View style={{ ...column, gap: spacing[2] }}>
          <RestBar />
          {set && !set.done ? (
            <Button
              title={ready ? 'Completar serie' : reps == null || !reps ? 'Pon las repeticiones' : 'Pon el peso'}
              variant="primary"
              icon={ready ? 'check' : undefined}
              disabled={!ready}
              onPress={complete}
              style={styles.main}
            />
          ) : set && nextSet ? (
            <Button title={`Seguir con la serie ${work.indexOf(nextSet) + 1}`} onPress={() => props.onFocus(nextSet.id)} style={styles.main} />
          ) : work.length ? (
            <Button title={props.whenDone.title} variant="primary" onPress={props.whenDone.onPress} style={styles.main} />
          ) : (
            <Button title="Agregar una serie" variant="primary" icon="plus" onPress={props.onAddSet} style={styles.main} />
          )}
        </View>
      </View>

      <Sheet visible={props.menuOpen} onClose={props.onCloseMenu} title={ex.name}>
        {set ? (
          <View style={{ padding: spacing[4], paddingTop: spacing[1], gap: spacing[2] }}>
            <Txt variant="label">{setName} es</Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
              {SET_TYPES.map((t) => (
                <Chip
                  key={t}
                  label={SET_TYPE_LABEL[t].long}
                  selected={set.type === t}
                  onPress={() => (warmIndex >= 0 && isSuggested ? undefined : props.onPatch(set.id, { type: t }))}
                />
              ))}
            </View>
            <Txt variant="caption">{SET_TYPE_HELP[set.type]}</Txt>
            {set.done ? (
              <Button title="Marcarla como no hecha" icon="undo" style={{ backgroundColor: colors.acero }} onPress={() => { props.onCloseMenu(); props.onUndo(set); }} />
            ) : null}
            {warmIndex >= 0 && isSuggested ? null : (
              <Button title="Borrar esta serie" icon="trash" style={{ backgroundColor: colors.acero }} onPress={() => { props.onCloseMenu(); props.onDeleteSet(set); }} />
            )}
          </View>
        ) : null}
        <Divider />
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[4], paddingVertical: spacing[3] }}>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong">Descanso</Txt>
            <Txt variant="caption">La app recuerda el tuyo en este ejercicio</Txt>
          </View>
          <MiniStepper label="Tiempo" value={props.restSeconds} min={15} max={600} step={15} format={formatClock} onChange={props.onRest} />
        </View>
        <Divider />
        <LinkRow icon="play" title="Ver cómo se hace" onPress={() => leave(() => router.push({ pathname: '/ejercicio/[id]', params: { id: ex.id } }))} />
        <HideVideoRow id={ex.id} onDone={props.onCloseMenu} />
        {ex.barbell ? (
          <LinkRow icon="disc" title="Qué discos poner" onPress={() => leave(() => router.push({ pathname: '/discos', params: { kg: String(weightKg ?? workKg ?? 0) } }))} />
        ) : null}
        <LinkRow icon="chart" title="Mi progreso en este ejercicio" onPress={() => leave(() => router.push({ pathname: '/progreso/[id]', params: { id: ex.id } }))} />
        <LinkRow icon="note" title={props.note ? 'Cambiar la nota' : 'Escribir una nota'} detail="Por ejemplo, la posición del asiento" onPress={() => leave(() => setEditingNote(true))} />
        {warmupMode !== 'off' ? (
          <LinkRow icon="plus" title="Agregar aproximación" onPress={() => { props.onCloseMenu(); props.onAddWarmup(warm, isSuggested && warm.length > 0, workKg); }} />
        ) : null}
        {warm.some((s) => !s.done) ? (
          <LinkRow icon="minus" title="Quitar las aproximaciones" onPress={() => { props.onCloseMenu(); props.onRemoveWarmups(); }} />
        ) : null}
        {props.canSuperset || props.superset ? (
          <LinkRow
            icon="link"
            title={props.superset ? 'Separar la superserie' : 'Unir con el siguiente'}
            detail={props.superset ? undefined : 'Superserie: haces los dos seguidos, sin descansar'}
            onPress={() => { props.onCloseMenu(); props.onSuperset(); }}
          />
        ) : null}
        <LinkRow icon="trash" title="Quitar este ejercicio de hoy" onPress={() => leave(props.onRemove)} />
      </Sheet>
    </>
  );
}

function SetChip({ set, number, unit, record, selected, onPress }: { set: SetRow; number: string; unit: Unit; record: boolean; selected: boolean; onPress: () => void }) {
  const warm = isWarmup(set);
  const kg = set.weightKg == null ? null : formatNumber(fromKg(set.weightKg, unit), 1);
  const detail = set.done ? `${kg ? `${kg}×` : ''}${set.reps ?? 0}` : set.type === 'drop' ? 'baja' : set.type === 'failure' ? 'al fallo' : null;
  const name = warm ? 'Aproximación' : `Serie ${number}`;
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${name}${set.type === 'drop' || set.type === 'failure' ? `, ${SET_TYPE_LABEL[set.type].long}` : ''}${set.done ? `, completada: ${detail}` : ''}${record ? ', récord' : ''}`}
      style={[
        styles.chip,
        set.done && { backgroundColor: record ? colors.oroTenue : warm ? colors.yunque : colors.brasaTenue },
        selected && { borderColor: colors.ink },
      ]}>
      {set.done ? (
        <Icon name={record ? 'trophy' : 'check'} size={18} color={record ? colors.oro : warm ? colors.inkMuted : colors.brasa} />
      ) : (
        <Txt variant="subtitulo" style={{ color: warm && !selected ? colors.inkMuted : colors.ink }}>{number}</Txt>
      )}
      {detail ? <Txt variant="caption" numberOfLines={1} style={{ fontSize: 11, lineHeight: 13, color: set.done ? colors.ink : colors.inkMuted }}>{detail}</Txt> : null}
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  chip: {
    minWidth: 56,
    height: 56,
    paddingHorizontal: spacing[1],
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.yunque,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipAdd: { minWidth: TOUCH, backgroundColor: 'transparent', borderColor: colors.acero, borderStyle: 'dashed', borderWidth: 1.5 },
  footer: { paddingHorizontal: spacing[4], paddingTop: spacing[2], backgroundColor: colors.carbon, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.acero },
  main: { minHeight: TOUCH + 12 },
});
