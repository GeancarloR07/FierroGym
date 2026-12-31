import { StyleSheet, View } from 'react-native';

import { formatClock } from '@/lib/rest';
import { useRestTimer } from '@/state/rest-timer';
import { colors, radius, spacing } from '@/theme';
import { Button, Txt } from './ui';

/** Mientras corre el descanso, encima del botón principal. Color `descanso`, nunca brasa. */
export function RestBar() {
  const { rest, remaining, adjust, skip } = useRestTimer();
  if (!rest) return null;
  const progress = rest.total > 0 ? remaining / rest.total : 0;
  return (
    <View style={styles.wrap} accessibilityLiveRegion="polite">
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(0, Math.min(1, progress)) * 100}%` }]} />
      </View>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Txt variant="label">Descanso</Txt>
          <Txt variant="numero" style={{ color: colors.descanso }} accessibilityLabel={`Quedan ${formatClock(remaining)}`}>
            {formatClock(remaining)}
          </Txt>
        </View>
        <Button title="−15" onPress={() => adjust(-15)} accessibilityLabel="Quitar 15 segundos" style={styles.small} />
        <Button title="+15" onPress={() => adjust(15)} accessibilityLabel="Sumar 15 segundos" style={styles.small} />
        <Button title="Saltar" onPress={skip} accessibilityLabel="Saltar el descanso" style={styles.small} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.yunque,
    borderRadius: radius.lg,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  track: { height: 4, backgroundColor: colors.acero, borderRadius: radius.sm, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.descanso },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingTop: spacing[2] },
  small: { minWidth: 56, paddingHorizontal: spacing[2], backgroundColor: colors.carbon },
});
