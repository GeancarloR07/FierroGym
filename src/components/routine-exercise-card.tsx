import { StyleSheet, View } from 'react-native';

import { getExercise } from '@/data/exercises';
import { defaultIncrementKg, INCREMENT_OPTIONS, type Progression } from '@/lib/progression';
import { formatClock, recommendedRest, type Experience } from '@/lib/rest';
import { formatNumber, fromKg, toKg, type Unit } from '@/lib/units';
import type { WarmupMode } from '@/lib/warmup';
import { colors, radius, spacing } from '@/theme';
import { MiniStepper } from './mini-stepper';
import { Chip, ExerciseThumb, IconButton, Txt } from './ui';

export type RoutineItem = {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  restSeconds: number | null;
  incrementKg: number | null;
  progression: Progression;
  warmup: WarmupMode | null;
};

export type RoutineItemPatch = Partial<Pick<RoutineItem, 'sets' | 'repMin' | 'repMax' | 'restSeconds' | 'incrementKg' | 'progression' | 'warmup'>>;

// Un toque pasa al siguiente. null = lo que el miembro tenga en sus ajustes.
const WARMUP_CHOICES: { mode: WarmupMode | null; label: string; detail: string }[] = [
  { mode: null, label: 'Su ajuste', detail: 'Como lo tenga el miembro en sus ajustes' },
  { mode: 'auto', label: 'Sugerir', detail: 'La app le propone hasta 2, según el peso' },
  { mode: 'manual', label: 'A mano', detail: 'Solo si el miembro las agrega' },
  { mode: 'off', label: 'Nunca', detail: 'No le salen en este ejercicio' },
];

/**
 * Un ejercicio dentro de una rutina, con sus reglas: series, rango de reps, descanso
 * y sobrecarga progresiva (cuánto subir y si la app sugiere). Lo usan el usuario y el entrenador.
 */
export function RoutineExerciseCard({
  item,
  index,
  count,
  unit,
  experience,
  readOnly,
  restHint = 'Sugerido según tu experiencia',
  showWarmup,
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
  restHint?: string;
  /** Modo de aproximación por ejercicio: solo lo fija el entrenador. */
  showWarmup?: boolean;
  onChange: (patch: RoutineItemPatch) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const ex = getExercise(item.exerciseId);
  const rest = item.restSeconds ?? recommendedRest(ex?.kind ?? 'comp', experience);
  // Incremento en la unidad del usuario (kg o lb).
  const options = INCREMENT_OPTIONS[unit];
  const incKg = item.incrementKg ?? defaultIncrementKg(unit);
  const incShown = fromKg(incKg, unit);
  const nearest = options.reduce((best, o) => (Math.abs(o - incShown) < Math.abs(best - incShown) ? o : best), options[0]);
  const nextInc = options[(options.indexOf(nearest) + 1) % options.length];
  const auto = item.progression !== 'none';
  const warmupAt = Math.max(0, WARMUP_CHOICES.findIndex((c) => c.mode === item.warmup));
  const warmup = WARMUP_CHOICES[warmupAt];

  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
        <ExerciseThumb id={item.exerciseId} size={44} />
        <View style={{ flex: 1 }}>
          <Txt variant="bodyStrong" numberOfLines={2}>
            {ex?.name ?? 'Ejercicio'}
          </Txt>
          <Txt variant="caption">{ex ? `${ex.target} · ${ex.equipment}` : ''}</Txt>
        </View>
        {!readOnly ? (
          <>
            <IconButton name="up" label="Subir" size={18} color={index === 0 ? colors.acero : colors.inkMuted} onPress={() => onMove(-1)} />
            <IconButton name="down" label="Bajar" size={18} color={index === count - 1 ? colors.acero : colors.inkMuted} onPress={() => onMove(1)} />
            <IconButton name="close" label="Quitar de la rutina" size={18} color={colors.inkMuted} onPress={onRemove} />
          </>
        ) : null}
      </View>

      {readOnly ? (
        <Txt>
          {item.sets} × {item.repMin}–{item.repMax} reps · descanso {formatClock(rest)}
          {auto ? ` · sube de a ${formatNumber(incShown, 2)} ${unit}` : ' · progresión manual'}
        </Txt>
      ) : (
        <>
          <View style={styles.steppers}>
            <MiniStepper label="Series" value={item.sets} max={10} onChange={(v) => onChange({ sets: v })} />
            <MiniStepper label="Reps mín" value={item.repMin} onChange={(v) => onChange({ repMin: v, repMax: Math.max(v, item.repMax) })} />
            <MiniStepper label="Reps máx" value={item.repMax} onChange={(v) => onChange({ repMax: v, repMin: Math.min(v, item.repMin) })} />
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Txt variant="label">Descanso</Txt>
              <Txt variant="caption">{item.restSeconds == null ? restHint : 'Fijado en la rutina'}</Txt>
            </View>
            <MiniStepper label="" value={rest} min={15} max={600} step={15} format={formatClock} muted={item.restSeconds == null} onChange={(v) => onChange({ restSeconds: v })} />
            {item.restSeconds != null ? (
              <IconButton name="close" label="Volver al descanso sugerido" size={14} color={colors.inkMuted} onPress={() => onChange({ restSeconds: null })} />
            ) : null}
          </View>
          {/* Sobrecarga progresiva: la app sugiere subir cuando llegas al tope del rango. */}
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Txt variant="label">Progresión</Txt>
              <Txt variant="caption">{auto ? `Al tope de ${item.repMax} reps, sube ${formatNumber(nearest, 2)} ${unit}` : 'Sin sugerencias: el peso lo decides tú'}</Txt>
            </View>
            {auto ? (
              <Chip label={`+${formatNumber(nearest, 2)} ${unit}`} onPress={() => onChange({ incrementKg: toKg(nextInc, unit) })} />
            ) : null}
            <Chip label={auto ? 'Auto' : 'Manual'} selected={auto} onPress={() => onChange({ progression: auto ? 'none' : 'double' })} />
          </View>
          {showWarmup ? (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Txt variant="label">Aproximación</Txt>
                <Txt variant="caption">{warmup.detail}</Txt>
              </View>
              <Chip
                label={warmup.label}
                selected={warmup.mode != null}
                onPress={() => onChange({ warmup: WARMUP_CHOICES[(warmupAt + 1) % WARMUP_CHOICES.length].mode })}
              />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing[4],
    marginBottom: spacing[2],
    padding: spacing[3],
    borderRadius: radius.md,
    backgroundColor: colors.yunque,
    gap: spacing[3],
  },
  steppers: { flexDirection: 'row', justifyContent: 'space-around' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.acero, paddingTop: spacing[2] },
});
