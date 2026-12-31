import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { getExercise } from '@/data/exercises';
import { useCatalogVersion } from '@/gym/version';
import { cardioLine, DEFAULT_CARDIO_MIN, MAX_CARDIO_MIN } from '@/lib/cardio';
import { defaultIncrementKg, INCREMENT_OPTIONS, routineLine, type Progression } from '@/lib/progression';
import { formatClock, recommendedRest, type Experience } from '@/lib/rest';
import { formatNumber, fromKg, toKg, type Unit } from '@/lib/units';
import type { WarmupMode } from '@/lib/warmup';
import { colors, radius, spacing } from '@/theme';
import { MiniStepper } from './mini-stepper';
import { Button, Chip, Divider, ExerciseThumb, Icon, Row, Txt } from './ui';

export type RoutineItem = {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSeconds: number | null;
  incrementKg: number | null;
  progression: Progression;
  warmup: WarmupMode | null;
  /** Minutos meta si es cardio. null = sin meta. */
  cardioMin: number | null;
};

export type RoutineItemPatch = Partial<Pick<RoutineItem, 'sets' | 'repMin' | 'repMax' | 'restSeconds' | 'incrementKg' | 'progression' | 'warmup' | 'cardioMin'>>;

// null = lo que el miembro tenga en sus ajustes.
const WARMUP_CHOICES: { mode: WarmupMode | null; label: string; detail: string }[] = [
  { mode: null, label: 'Como lo tenga', detail: 'Según los ajustes del miembro' },
  { mode: 'auto', label: 'Sugerir', detail: 'La app le propone hasta 2, según el peso' },
  { mode: 'manual', label: 'A mano', detail: 'Solo si el miembro las agrega' },
  { mode: 'off', label: 'Nunca', detail: 'No le salen en este ejercicio' },
];

/** La lista de ejercicios de una rutina: una sola superficie, una línea por ejercicio. */
export function RoutineList({ children }: { children: ReactNode }) {
  return <View style={styles.list}>{children}</View>;
}

/**
 * Un ejercicio de la rutina. Cerrado: una línea que se lee como una frase. Abierto (solo uno a la
 * vez): series, repeticiones y descanso; lo demás, en "Más opciones".
 * Lo usan el usuario y el entrenador.
 */
export function RoutineExerciseCard({
  item,
  index,
  count,
  unit,
  experience,
  readOnly,
  open,
  onToggle,
  showWarmup,
  extra,
  onChange,
  onMove,
  onRemove,
}: {
  item: RoutineItem;
  index: number;
  count: number;
  unit: Unit;
  experience: Experience;
  readOnly?: boolean;
  open: boolean;
  onToggle: () => void;
  /** Modo de aproximación por ejercicio: solo lo fija el entrenador. */
  showWarmup?: boolean;
  /** Más acciones propias de quien usa la tarjeta (al final de "Más opciones"). */
  extra?: ReactNode;
  onChange: (patch: RoutineItemPatch) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [more, setMore] = useState(false);
  const v = useCatalogVersion();
  const ex = getExercise(item.exerciseId, v);
  const name = ex?.name ?? 'Ejercicio';
  const rest = item.restSeconds ?? recommendedRest(ex?.kind ?? 'comp', experience);
  // Incremento en la unidad del usuario (kg o lb).
  const options = INCREMENT_OPTIONS[unit];
  const incShown = fromKg(item.incrementKg ?? defaultIncrementKg(unit), unit);
  const nearest = options.reduce((best, o) => (Math.abs(o - incShown) < Math.abs(best - incShown) ? o : best), options[0]);
  const auto = item.progression !== 'none';
  const cardio = ex?.kind === 'cardio';
  const line = cardio ? cardioLine(item.cardioMin) : routineLine(item, rest);
  const warmup = WARMUP_CHOICES.find((c) => c.mode === item.warmup) ?? WARMUP_CHOICES[0];

  return (
    <View>
      {index > 0 ? <Divider /> : null}
      <Row onPress={readOnly ? undefined : onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${name}. ${line}`}>
        <ExerciseThumb id={item.exerciseId} size={48} />
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong" numberOfLines={2}>{name}</Txt>
          <Txt variant="caption">{line}</Txt>
        </View>
        {readOnly ? null : <Icon name={open ? 'up' : 'down'} color={colors.inkMuted} />}
      </Row>

      {open && !readOnly ? (
        <View style={styles.body}>
          {cardio ? (
            <>
              {/* Cardio: solo los minutos. */}
              {item.cardioMin != null ? (
                <Line title="Minutos">
                  <MiniStepper hideLabel label="Minutos" value={item.cardioMin} min={5} max={MAX_CARDIO_MIN} step={5} onChange={(n) => onChange({ cardioMin: n })} />
                </Line>
              ) : null}
              <View style={styles.chips}>
                <Chip label="Con meta de tiempo" selected={item.cardioMin != null} onPress={() => onChange({ cardioMin: item.cardioMin ?? DEFAULT_CARDIO_MIN })} />
                <Chip label="Sin meta" selected={item.cardioMin == null} onPress={() => onChange({ cardioMin: null })} />
              </View>
            </>
          ) : (
          <>
          <Line title="Series">
            <MiniStepper hideLabel label="Series" value={item.sets} max={10} onChange={(n) => onChange({ sets: n })} />
          </Line>
          <Line title="Repeticiones" detail={`De ${item.repMin} a ${item.repMax}`} stacked>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <MiniStepper hideLabel label="Mínimo de repeticiones" value={item.repMin} onChange={(n) => onChange({ repMin: n, repMax: Math.max(n, item.repMax) })} />
              <Txt style={{ color: colors.inkMuted }}>a</Txt>
              <MiniStepper hideLabel label="Máximo de repeticiones" value={item.repMax} onChange={(n) => onChange({ repMax: n, repMin: Math.min(n, item.repMin) })} />
            </View>
          </Line>
          <Line title="Descanso" detail={item.restSeconds == null ? 'El que sugiere la app' : undefined}>
            <MiniStepper hideLabel label="Descanso" value={rest} min={15} max={600} step={15} format={formatClock} muted={item.restSeconds == null} onChange={(n) => onChange({ restSeconds: n })} />
          </Line>
          </>
          )}

          {more ? (
            <View style={{ gap: spacing[4] }}>
              {cardio ? null : (
              <>
              {item.restSeconds != null ? (
                <Button title="Usar el descanso sugerido" onPress={() => onChange({ restSeconds: null })} style={styles.soft} />
              ) : null}
              <View style={{ gap: spacing[2] }}>
                <Txt variant="bodyStrong">Cuándo subir de peso</Txt>
                <View style={styles.chips}>
                  <Chip label="La app avisa" selected={auto} onPress={() => onChange({ progression: 'double' })} />
                  <Chip label="Yo decido" selected={!auto} onPress={() => onChange({ progression: 'none' })} />
                </View>
                {auto ? (
                  <>
                    <Txt variant="caption">Al llegar a {item.repMax} repeticiones en todas las series, sube:</Txt>
                    <View style={styles.chips}>
                      {options.map((o) => (
                        <Chip key={o} label={`${formatNumber(o, 2)} ${unit}`} selected={o === nearest} onPress={() => onChange({ incrementKg: toKg(o, unit) })} />
                      ))}
                    </View>
                  </>
                ) : null}
              </View>
              {showWarmup ? (
                <View style={{ gap: spacing[2] }}>
                  <Txt variant="bodyStrong">Series de aproximación</Txt>
                  <View style={styles.chips}>
                    {WARMUP_CHOICES.map((c) => (
                      <Chip key={c.label} label={c.label} selected={c.mode === warmup.mode} onPress={() => onChange({ warmup: c.mode })} />
                    ))}
                  </View>
                  <Txt variant="caption">{warmup.detail}</Txt>
                </View>
              ) : null}
              </>
              )}
              {extra}
              {count > 1 ? (
                <View style={{ flexDirection: 'row', gap: spacing[2] }}>
                  <Button title="Subir" icon="up" disabled={index === 0} onPress={() => onMove(-1)} accessibilityLabel={`Subir ${name}`} style={{ ...styles.soft, flex: 1 }} />
                  <Button title="Bajar" icon="down" disabled={index === count - 1} onPress={() => onMove(1)} accessibilityLabel={`Bajar ${name}`} style={{ ...styles.soft, flex: 1 }} />
                </View>
              ) : null}
              <Button title="Quitar de la rutina" icon="trash" onPress={onRemove} accessibilityLabel={`Quitar ${name} de la rutina`} style={styles.soft} />
            </View>
          ) : (
            <Button title="Más opciones" variant="ghost" onPress={() => setMore(true)} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
          )}
        </View>
      ) : null}
    </View>
  );
}

function Line({ title, detail, stacked, children }: { title: string; detail?: string; stacked?: boolean; children: ReactNode }) {
  return (
    <View style={stacked ? { gap: spacing[2] } : { flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
      <View style={stacked ? { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } : { flex: 1 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        {detail ? <Txt variant="caption">{detail}</Txt> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { marginHorizontal: spacing[4], borderRadius: radius.lg, backgroundColor: colors.yunque, overflow: 'hidden' },
  body: { paddingHorizontal: spacing[4], paddingTop: spacing[2], paddingBottom: spacing[4], gap: spacing[4] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  soft: { backgroundColor: colors.acero },
});
