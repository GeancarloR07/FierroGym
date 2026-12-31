import { View } from 'react-native';

import { Divider, ExerciseThumb, Icon, Row, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import type { WorkoutExerciseRow } from '@/db/repo';
import { useCatalogVersion } from '@/gym/version';
import { cardioLine, cardioMinutes } from '@/lib/cardio';
import { progressOf } from '@/lib/workout-flow';
import { colors, radius, spacing } from '@/theme';

/** Todo el entreno en una lista corta: qué va hecho, qué falta, y tocar para ir a cualquiera. */
export function AllExercises({ exercises, currentId, onPick }: { exercises: WorkoutExerciseRow[]; currentId: string | null; onPick: (weId: string) => void }) {
  const v = useCatalogVersion();
  return (
    <View style={{ backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
      {exercises.map((we, i) => {
        const p = progressOf(we);
        const joined = !!we.supersetGroup && exercises[i - 1]?.supersetGroup === we.supersetGroup;
        const ex = getExercise(we.exerciseId, v);
        const name = ex?.name ?? 'Ejercicio';
        const time = we.sets.reduce((t, s) => t + (s.durationS ?? 0), 0);
        const detail =
          ex?.kind === 'cardio'
            ? time ? `${cardioMinutes(time)} min${p.complete ? '' : ' · en pausa o sin terminar'}` : cardioLine(we.cardioMin)
            : p.complete ? 'Listo' : p.done ? `${p.done} de ${p.total} series` : `${p.total} ${p.total === 1 ? 'serie' : 'series'}`;
        return (
          <View key={we.id}>
            {i > 0 ? (
              joined ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingLeft: spacing[4] + 12 }}>
                  <Icon name="link" size={14} color={colors.inkMuted} />
                  <Txt variant="caption">sin descansar</Txt>
                </View>
              ) : (
                <Divider />
              )
            ) : null}
            <Row onPress={() => onPick(we.id)} accessibilityRole="button" accessibilityLabel={`${name}, ${detail}`}>
              <ExerciseThumb id={we.exerciseId} size={44} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong" style={p.complete ? { color: colors.inkMuted } : undefined}>{name}</Txt>
                <Txt variant="caption">{detail}</Txt>
              </View>
              {p.complete ? <Icon name="check" color={colors.brasa} /> : we.id === currentId ? <Txt variant="label" style={{ color: colors.ink }}>Aquí vas</Txt> : <Icon name="right" color={colors.inkMuted} />}
            </Row>
          </View>
        );
      })}
    </View>
  );
}
