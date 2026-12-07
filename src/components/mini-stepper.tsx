import { StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';

import { colors, radius, spacing } from '@/theme';
import { Icon, Tap, Txt } from './ui';

/** Contador pequeño para series y rangos de reps en el editor de rutinas. */
export function MiniStepper({
  label,
  value,
  onChange,
  min = 1,
  max = 100,
  step = 1,
  format,
  muted,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Cómo mostrar el número (p. ej. 90 → "1:30"). */
  format?: (v: number) => string;
  /** Valor sugerido, todavía no elegido por el usuario: se ve más tenue. */
  muted?: boolean;
}) {
  const set = (v: number) => {
    const next = Math.max(min, Math.min(max, v));
    if (next !== value) {
      Haptics.selectionAsync().catch(() => {});
      onChange(next);
    }
  };
  return (
    <View style={styles.wrap} accessibilityLabel={`${label}: ${format ? format(value) : value}`} accessibilityRole="adjustable"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))}>
      <Txt variant="label" style={{ fontSize: 11 }}>{label}</Txt>
      <View style={styles.row}>
        <Tap haptic={false} onPress={() => set(value - step)} hitSlop={6} style={styles.btn} pressedStyle={styles.pressed} accessibilityLabel={`Menos ${label}`}>
          <Icon name="minus" size={16} />
        </Tap>
        <Txt variant="subtitulo" style={{ minWidth: format ? 40 : 28, textAlign: 'center', fontVariant: ['tabular-nums'], color: muted ? colors.inkMuted : colors.ink }}>
          {format ? format(value) : value}
        </Txt>
        <Tap haptic={false} onPress={() => set(value + step)} hitSlop={6} style={styles.btn} pressedStyle={styles.pressed} accessibilityLabel={`Más ${label}`}>
          <Icon name="plus" size={16} />
        </Tap>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  pressed: { backgroundColor: colors.acero, transform: [{ scale: 0.9 }] },
  btn: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.carbon, alignItems: 'center', justifyContent: 'center' },
});
