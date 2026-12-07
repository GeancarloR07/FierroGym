import { View } from 'react-native';

import type { WeekStatus } from '@/lib/motivation';
import { colors, radius, spacing } from '@/theme';
import { Icon, Txt } from './ui';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Meta de la semana y racha. La racha es de SEMANAS: los días de descanso no la rompen. */
export function WeekGoal({ status }: { status: WeekStatus }) {
  const { thisWeek, goal, streak, days } = status;
  const met = thisWeek >= goal;
  const today = (new Date().getDay() + 6) % 7;
  return (
    <View style={{ gap: spacing[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="label">Meta de la semana</Txt>
          <Txt variant="subtitulo">
            {met ? `Cumplida: ${thisWeek} de ${goal}` : `${thisWeek} de ${goal} entrenos`}
          </Txt>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }} accessibilityLabel={`Racha de ${streak} ${streak === 1 ? 'semana' : 'semanas'}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="flame" size={20} color={streak > 0 ? colors.brasa : colors.acero} />
            <Txt variant="numero" style={{ fontSize: 32, lineHeight: 34 }}>
              {streak}
            </Txt>
          </View>
          <Txt variant="caption">{streak === 1 ? 'semana seguida' : 'semanas seguidas'}</Txt>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing[1] }} accessibilityLabel={`Entrenaste ${thisWeek} días esta semana`}>
        {DAYS.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View
              style={{
                height: 8,
                alignSelf: 'stretch',
                borderRadius: radius.sm,
                backgroundColor: days[i] ? colors.brasa : colors.acero,
              }}
            />
            <Txt variant="caption" style={{ color: i === today ? colors.ink : colors.inkMuted }}>
              {d}
            </Txt>
          </View>
        ))}
      </View>
      {!met && thisWeek > 0 ? (
        <Txt variant="caption">
          Te {goal - thisWeek === 1 ? 'falta 1 entreno' : `faltan ${goal - thisWeek} entrenos`} para {streak > 0 ? 'mantener la racha' : 'cumplir tu meta'}.
        </Txt>
      ) : null}
    </View>
  );
}
