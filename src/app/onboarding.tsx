import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LogoMark } from '@/components/logo';
import { Button, Chip, Option, Txt } from '@/components/ui';
import { DEFAULT_GYM } from '@/lib/plates';
import { EXPERIENCE_LABEL, type Experience } from '@/lib/rest';
import type { Unit } from '@/lib/units';
import { askNotificationPermission } from '@/state/rest-timer';
import { useSettings } from '@/state/settings';
import { CLOUD_ENABLED } from '@/sync/config';
import { colors, spacing } from '@/theme';

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { settings, update, updateGym } = useSettings();
  const [experience, setExperience] = useState<Experience | null>(null);
  const [unit, setUnit] = useState<Unit>('kg');
  const [goal, setGoal] = useState(3);
  const [saving, setSaving] = useState(false);

  // Si inicia sesión con una cuenta que ya hizo esto (otro celular), los ajustes llegan de la nube.
  useEffect(() => {
    if (settings?.onboarded && !saving) router.replace('/');
  }, [settings?.onboarded]); // eslint-disable-line react-hooks/exhaustive-deps

  async function finish() {
    if (!experience) return;
    setSaving(true);
    await update('experience', experience);
    await update('unit', unit);
    await update('weekly_goal', String(goal));
    await updateGym(DEFAULT_GYM[unit]);
    await askNotificationPermission();
    await update('onboarded', '1');
    router.replace('/');
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.carbon }}
      contentContainerStyle={{ padding: spacing[4], paddingTop: insets.top + spacing[8], paddingBottom: insets.bottom + spacing[6], gap: spacing[6] }}>
      <View style={{ gap: spacing[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          <LogoMark size={64} />
          <Txt variant="numeroXl">FIERRO</Txt>
        </View>
        <Txt style={{ color: colors.inkMuted }}>Registra. Sube. Repite. Funciona sin señal.</Txt>
      </View>

      <View style={{ gap: spacing[2] }}>
        <Txt variant="subtitulo">¿Cuánto llevas entrenando?</Txt>
        <Txt variant="caption">Con esto te sugerimos cuánto descansar entre series. Lo puedes cambiar cuando quieras.</Txt>
        <View style={{ gap: spacing[2], marginTop: spacing[2] }}>
          {(Object.keys(EXPERIENCE_LABEL) as Experience[]).map((k) => (
            <Option
              key={k}
              title={EXPERIENCE_LABEL[k].title}
              detail={EXPERIENCE_LABEL[k].detail}
              selected={experience === k}
              onPress={() => setExperience(k)}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: spacing[2] }}>
        <Txt variant="subtitulo">¿En qué pesas?</Txt>
        <Txt variant="caption">Si los discos de tu gimnasio vienen en libras, lo configuras después en Ajustes.</Txt>
        <View style={{ flexDirection: 'row', gap: spacing[2], marginTop: spacing[2] }}>
          <View style={{ flex: 1 }}>
            <Option title="Kilos" detail="kg" selected={unit === 'kg'} onPress={() => setUnit('kg')} />
          </View>
          <View style={{ flex: 1 }}>
            <Option title="Libras" detail="lb" selected={unit === 'lb'} onPress={() => setUnit('lb')} />
          </View>
        </View>
      </View>

      <View style={{ gap: spacing[2] }}>
        <Txt variant="subtitulo">¿Cuántos días a la semana?</Txt>
        <Txt variant="caption">Es tu meta. Cada semana que la cumplas suma a tu racha; los días de descanso no la rompen.</Txt>
        <View style={{ flexDirection: 'row', gap: spacing[2], marginTop: spacing[2] }}>
          {[2, 3, 4, 5, 6].map((n) => (
            <Chip key={n} label={`${n} días`} selected={goal === n} onPress={() => setGoal(n)} />
          ))}
        </View>
      </View>

      <Button title="Empezar" variant="primary" disabled={!experience} loading={saving} onPress={finish} />
      {CLOUD_ENABLED ? (
        <View style={{ alignItems: 'center', gap: spacing[1] }}>
          <Txt variant="caption">¿Ya usabas Fierro en otro celular?</Txt>
          <Button title="Ya tengo cuenta" variant="ghost" onPress={() => router.push({ pathname: '/cuenta', params: { modo: 'entrar' } })} />
        </View>
      ) : null}
    </ScrollView>
  );
}
