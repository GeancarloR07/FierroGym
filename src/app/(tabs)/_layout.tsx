import { NativeTabs } from 'expo-router/native-tabs';

import { TabsGate } from '@/components/tabs-gate';
import { useNutrition } from '@/nutrition/state';
import { useSync } from '@/sync/provider';
import { colors } from '@/theme';

/**
 * Pestañas del celular. En el computador se usa `_layout.web.tsx` (menú a la izquierda).
 * Pocas y fijas: Entrenar, Progreso y Perfil para todos; Equipo solo para quien entrena a otros
 * y Nutrición solo si el entrenador la activó. Son 5 en total, contando las escondidas (el máximo de Android).
 */
export default function TabsLayout() {
  const { isStaff } = useSync();
  const { active } = useNutrition();
  return (
    <TabsGate>
      <NativeTabs
        backgroundColor={colors.carbon}
        indicatorColor={colors.yunque}
        tintColor={colors.brasa}
        labelStyle={{ default: { color: colors.inkMuted }, selected: { color: colors.ink } }}>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>Entrenar</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="dumbbell.fill" md="fitness_center" />
        </NativeTabs.Trigger>
        {/* Solo entrenadores y dueños ven la pestaña de su equipo */}
        <NativeTabs.Trigger name="equipo" hidden={!isStaff}>
          <NativeTabs.Trigger.Label>Equipo</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="person.3.fill" md="groups" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="nutricion" hidden={!active}>
          <NativeTabs.Trigger.Label>Nutrición</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="fork.knife" md="restaurant" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="progreso">
          <NativeTabs.Trigger.Label>Progreso</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" md="show_chart" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="perfil">
          <NativeTabs.Trigger.Label>Perfil</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="person.fill" md="person" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </TabsGate>
  );
}
