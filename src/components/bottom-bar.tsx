import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, column, spacing } from '@/theme';

/** Barra fija abajo con el botón principal de la pantalla. */
export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + spacing[3] }]}>
      <View style={{ ...column, gap: spacing[3] }}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[3],
    backgroundColor: colors.carbon,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.acero,
  },
});
