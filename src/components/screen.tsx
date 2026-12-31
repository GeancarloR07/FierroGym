import type { ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, column, spacing } from '@/theme';
import { Txt } from './ui';

/** Pantalla raíz de una pestaña: título grande arriba y contenido con scroll. */
export function TabScreen({
  title,
  eyebrow,
  right,
  children,
  ...rest
}: ScrollViewProps & { title: string; eyebrow?: string; right?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={{ ...column, paddingTop: insets.top + spacing[4], paddingBottom: spacing[8] * 3 }}
      keyboardShouldPersistTaps="handled"
      {...rest}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: spacing[4],
          paddingBottom: spacing[2],
        }}>
        <View style={{ flex: 1 }}>
          {eyebrow ? <Txt style={{ color: colors.inkMuted }}>{eyebrow}</Txt> : null}
          <Txt variant="titulo" accessibilityRole="header">
            {title}
          </Txt>
        </View>
        {right}
      </View>
      {children}
    </ScrollView>
  );
}
