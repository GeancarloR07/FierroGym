import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { LogoMark } from '@/components/logo';
import { TabsGate } from '@/components/tabs-gate';
import { Icon, Txt, type IconName } from '@/components/ui';
import { useNutrition } from '@/nutrition/state';
import { useSync } from '@/sync/provider';
import { colors, radius, spacing, TOUCH, WIDE } from '@/theme';

/**
 * Navegación en el navegador: en el computador, menú a la izquierda (lo que usa el entrenador);
 * en una ventana angosta, la misma barra de abajo del celular.
 */
export default function TabsLayoutWeb() {
  const { isStaff } = useSync();
  const { active } = useNutrition();
  const wide = useWindowDimensions().width >= WIDE;

  return (
    <TabsGate>
      <Tabs style={[styles.root, wide && styles.rootWide]}>
        <TabSlot style={styles.slot} />
        <TabList style={wide ? styles.rail : styles.bar}>
          {wide ? (
            <View style={styles.brand}>
              <LogoMark size={32} />
              <Txt variant="subtitulo">Fierro</Txt>
            </View>
          ) : null}
          <TabTrigger name="index" href="/" asChild>
            <TabButton icon="dumbbell" label="Entrenar" wide={wide} />
          </TabTrigger>
          <TabTrigger name="equipo" href="/equipo" asChild>
            <TabButton icon="group" label="Equipo" wide={wide} hidden={!isStaff} />
          </TabTrigger>
          <TabTrigger name="nutricion" href="/nutricion" asChild>
            <TabButton icon="food" label="Nutrición" wide={wide} hidden={!active} />
          </TabTrigger>
          <TabTrigger name="progreso" href="/progreso" asChild>
            <TabButton icon="chart" label="Progreso" wide={wide} />
          </TabTrigger>
          <TabTrigger name="perfil" href="/perfil" asChild>
            <TabButton icon="person" label="Perfil" wide={wide} />
          </TabTrigger>
        </TabList>
      </Tabs>
    </TabsGate>
  );
}

// `style` llega de TabTrigger con su propia alineación: se ignora y manda la nuestra.
function TabButton({
  icon,
  label,
  wide,
  hidden,
  isFocused,
  style: _style,
  ref,
  ...props
}: TabTriggerSlotProps & { icon: IconName; label: string; wide: boolean; hidden?: boolean }) {
  if (hidden) return null;
  return (
    <Pressable
      {...props}
      ref={ref as never}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }}
      style={(s) => [
        wide ? styles.railItem : styles.barItem,
        isFocused && wide && { backgroundColor: colors.yunque },
        s.pressed && { opacity: 0.7 },
      ]}>
      <Icon name={icon} size={22} color={isFocused ? colors.brasa : colors.inkMuted} />
      <Txt variant={wide ? 'bodyStrong' : 'caption'} style={{ color: isFocused ? colors.ink : colors.inkMuted }}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.carbon },
  // La lista va después del contenido en el código, pero en pantalla queda a la izquierda.
  rootWide: { flexDirection: 'row-reverse' },
  slot: { flex: 1 },
  rail: {
    width: 220,
    flexDirection: 'column',
    justifyContent: 'flex-start',
    gap: spacing[1],
    padding: spacing[3],
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.acero,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], padding: spacing[3], marginBottom: spacing[2] },
  railItem: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: TOUCH, paddingHorizontal: spacing[3], borderRadius: radius.md },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.acero,
    backgroundColor: colors.carbon,
  },
  barItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56, gap: 2 },
});
