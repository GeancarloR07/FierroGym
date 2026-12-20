import { Redirect } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors } from '@/theme';

export default function TabsLayout() {
  const { settings } = useSettings();
  const { isStaff, enabled, ready, session } = useSync();
  if (!settings || !ready) return null;
  // Lo primero es la cuenta: sin sesión, a la pantalla de inicio (la sesión queda guardada).
  if (enabled && !session) return <Redirect href="/bienvenida" />;
  if (!settings.onboarded) return <Redirect href="/onboarding" />;

  return (
    <NativeTabs
      backgroundColor={colors.carbon}
      indicatorColor={colors.yunque}
      tintColor={colors.brasa}
      labelStyle={{ default: { color: colors.inkMuted }, selected: { color: colors.ink } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Entrenar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="dumbbell.fill" md="fitness_center" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="rutinas">
        <NativeTabs.Trigger.Label>Rutinas</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="list.bullet.rectangle" md="list_alt" />
      </NativeTabs.Trigger>
      {/* Solo entrenadores y dueños ven la pestaña de su equipo */}
      <NativeTabs.Trigger name="equipo" hidden={!isStaff}>
        <NativeTabs.Trigger.Label>Equipo</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.3.fill" md="groups" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="progreso">
        <NativeTabs.Trigger.Label>Progreso</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" md="show_chart" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="ajustes">
        <NativeTabs.Trigger.Label>Ajustes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
