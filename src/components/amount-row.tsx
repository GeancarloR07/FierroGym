import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { formatNumber, parseNumber } from '@/lib/units';
import { colors, fonts, radius, spacing } from '@/theme';
import { Icon, Tap, Txt } from './ui';

/** Una cantidad en una fila: nombre, − número + . El número también se escribe. */
export function AmountRow({ label, detail, unit, value, step, min = 0, max, decimals, onChange }: {
  label: string; detail?: string; unit: string; value: number; step: number; min?: number; max: number; decimals?: boolean; onChange: (v: number) => void;
}) {
  // null = no se está escribiendo: se muestra el valor de afuera.
  const [text, setText] = useState<string | null>(null);
  const fix = (n: number) => Math.max(min, Math.min(max, decimals ? Math.round(n * 100) / 100 : Math.round(n)));

  function bump(dir: 1 | -1) {
    Haptics.selectionAsync().catch(() => {});
    setText(null);
    onChange(fix((dir > 0 ? Math.floor(value / step + 1e-9) + 1 : Math.ceil(value / step - 1e-9) - 1) * step));
  }

  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Txt variant="bodyStrong">{label}</Txt>
        {detail ? <Txt variant="caption">{detail}</Txt> : null}
      </View>
      <Tap haptic={false} onPress={() => bump(-1)} style={styles.btn} pressedStyle={styles.pressed} accessibilityRole="button" accessibilityLabel={`Menos ${label}`}>
        <Icon name="minus" size={20} />
      </Tap>
      <View style={styles.value}>
        <TextInput
          value={text ?? formatNumber(value, 2)}
          onFocus={() => setText(formatNumber(value, 2))}
          onChangeText={(t) => {
            setText(t);
            const n = parseNumber(t);
            if (n != null && n >= min) onChange(fix(n));
          }}
          onBlur={() => setText(null)}
          selectTextOnFocus
          keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
          returnKeyType="done"
          maxLength={6}
          accessibilityLabel={label}
          style={styles.input}
        />
        <Txt variant="caption">{unit}</Txt>
      </View>
      <Tap haptic={false} onPress={() => bump(1)} style={styles.btn} pressedStyle={styles.pressed} accessibilityRole="button" accessibilityLabel={`Más ${label}`}>
        <Icon name="plus" size={20} />
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[1], minHeight: 64, paddingLeft: spacing[4], paddingRight: spacing[2] },
  btn: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.acero, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6, transform: [{ scale: 0.92 }] },
  value: { width: 76, alignItems: 'center' },
  input: { width: '100%', minWidth: 0, padding: 0, textAlign: 'center', color: colors.ink, fontFamily: fonts.displayBold, fontSize: 24, minHeight: 30 },
});
