import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/theme';
import { Txt } from './ui';

/** Minutos por semana, de la más vieja a la actual. Una barra por renglón con su número al lado. */
export function WeekBars({ weeks }: { weeks: { start: Date; minutes: number }[] }) {
  const max = Math.max(1, ...weeks.map((w) => w.minutes));
  return (
    <View style={{ gap: spacing[2] }}>
      {weeks.map((w, i) => {
        const current = i === weeks.length - 1;
        const label = current ? 'Esta semana' : `Del ${w.start.toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}`;
        return (
          <View key={w.start.getTime()} style={styles.row} accessible accessibilityLabel={`${label}: ${w.minutes} minutos`}>
            <Txt variant="caption" style={{ width: 92, color: current ? colors.ink : colors.inkMuted }}>{label}</Txt>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(w.minutes / max) * 100}%`, backgroundColor: current ? colors.brasa : colors.inkMuted }]} />
            </View>
            <Txt variant="bodyStrong" style={{ width: 64, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{w.minutes} min</Txt>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 28 },
  track: { flex: 1, height: 10, borderRadius: radius.sm, backgroundColor: colors.acero, overflow: 'hidden' },
  fill: { height: 10, borderRadius: radius.sm },
});
