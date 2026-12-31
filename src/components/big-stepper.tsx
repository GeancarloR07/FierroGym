import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { formatNumber, parseNumber } from '@/lib/units';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';
import { Icon, Tap, Txt } from './ui';

/**
 * Contador grande para peso o reps: [−] 80 kg [+].
 * Tocar el número abre el teclado para escribirlo directo.
 */
export function BigStepper({
  label,
  value,
  unit,
  step,
  min = 0,
  decimals = true,
  emptyText = '—',
  startAt = null,
  large,
  onChange,
}: {
  label: string;
  value: number | null;
  unit?: string;
  step: number;
  min?: number;
  decimals?: boolean;
  emptyText?: string;
  /** Si está vacío, el primer “+” salta a este valor (p. ej. la barra sola). */
  startAt?: number | null;
  /** Para el entreno: número gigante y botones anchos, para tocar sin mirar mucho. */
  large?: boolean;
  onChange: (v: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');

  useEffect(() => {
    if (!editing) setText(value == null ? '' : formatNumber(value, 2));
  }, [value, editing]);

  function bump(dir: 1 | -1) {
    if (value == null && dir > 0 && startAt != null) {
      Haptics.selectionAsync().catch(() => {});
      onChange(startAt);
      return;
    }
    const base = value ?? 0;
    // Redondea al múltiplo del paso para que 81 → 82,5 y no 83,5.
    const next = dir > 0 ? Math.floor(base / step + 1e-9) * step + step : Math.ceil(base / step - 1e-9) * step - step;
    const clamped = Math.max(min, Math.round(next * 100) / 100);
    Haptics.selectionAsync().catch(() => {});
    onChange(clamped);
  }

  function commit() {
    setEditing(false);
    const n = parseNumber(text);
    onChange(n == null ? null : Math.max(min, decimals ? n : Math.round(n)));
  }

  return (
    <View style={large ? styles.wrapLarge : styles.wrap}>
      <Txt variant="label" style={{ textAlign: 'center' }}>
        {label}
      </Txt>
      <View style={styles.row}>
        <Tap haptic={false} onPress={() => bump(-1)} style={[styles.btn, large && styles.btnLarge]} pressedStyle={styles.pressed} accessibilityLabel={`Menos ${label}`} hitSlop={4}>
          <Icon name="minus" size={large ? 28 : 22} />
        </Tap>
        {editing ? (
          <TextInput
            value={text}
            onChangeText={(t) => {
              setText(t);
              // Se aplica mientras escribes: el botón “Completar serie” se habilita de una.
              const n = parseNumber(t);
              if (n != null) onChange(Math.max(min, decimals ? n : Math.round(n)));
            }}
            onBlur={commit}
            onSubmitEditing={commit}
            autoFocus
            selectTextOnFocus
            keyboardType={decimals ? 'decimal-pad' : 'number-pad'}
            returnKeyType="done"
            style={[styles.input, large && { fontSize: 56 }]}
            accessibilityLabel={label}
          />
        ) : (
          <Tap onPress={() => setEditing(true)} style={styles.value} pressedStyle={{ opacity: 0.6 }} accessibilityRole="button" accessibilityLabel={`${label}: ${value == null ? 'vacío' : formatNumber(value)} ${unit ?? ''}. Toca para escribir`}>
            <Txt
              variant="numero"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[
                { color: value == null ? colors.inkMuted : colors.ink, fontSize: sizeFor(value == null ? emptyText : formatNumber(value, decimals ? 2 : 0)) },
                large && { fontSize: value == null && emptyText.length > 2 ? 32 : 60, lineHeight: 62 },
              ]}>
              {value == null ? emptyText : formatNumber(value, decimals ? 2 : 0)}
            </Txt>
            {unit ? <Txt variant={large ? 'label' : 'caption'} style={{ marginTop: large ? -2 : -4, textTransform: 'none' }}>{unit}</Txt> : null}
          </Tap>
        )}
        <Tap haptic={false} onPress={() => bump(1)} style={[styles.btn, large && styles.btnLarge]} pressedStyle={styles.pressed} accessibilityLabel={`Más ${label}`} hitSlop={4}>
          <Icon name="plus" size={large ? 28 : 22} />
        </Tap>
      </View>
    </View>
  );
}

// Números largos (102,5) bajan de tamaño para que quepan entre los botones.
function sizeFor(text: string): number {
  return text.length >= 5 ? 28 : text.length === 4 ? 34 : 40;
}

const styles = StyleSheet.create({
  wrap: { flex: 1, gap: spacing[1] },
  wrapLarge: { gap: spacing[1] },
  btnLarge: { width: 72, height: 72, backgroundColor: colors.yunque },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  btn: {
    width: TOUCH - 4,
    height: TOUCH + 8,
    borderRadius: radius.md,
    backgroundColor: colors.carbon,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { transform: [{ scale: 0.9 }], backgroundColor: colors.acero },
  value: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: TOUCH + 8 },
  input: {
    flex: 1,
    minWidth: 0, // en el navegador, un campo de texto no se encoge solo y empuja los botones
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 36,
    color: colors.ink,
    borderBottomWidth: 2,
    borderBottomColor: colors.brasa,
    minHeight: TOUCH + 8,
  },
});
