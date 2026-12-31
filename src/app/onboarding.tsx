import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LogoMark } from '@/components/logo';
import { RoleForm } from '@/components/role-form';
import { Button, Chip, Option, Txt } from '@/components/ui';
import { notify } from '@/lib/ask';
import { DEFAULT_GYM } from '@/lib/plates';
import { EXPERIENCE_LABEL, type Experience } from '@/lib/rest';
import type { Unit } from '@/lib/units';
import { askNotificationPermission } from '@/state/rest-timer';
import { useSettings } from '@/state/settings';
import { CLOUD_ENABLED } from '@/sync/config';
import { useSync } from '@/sync/provider';
import { friendlyError } from '@/sync/supabase';
import { colors, column, fonts, radius, spacing, TOUCH } from '@/theme';

type Step = 'nombre' | 'rol' | 'entreno';

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { settings, update, updateGym } = useSettings();
  const [experience, setExperience] = useState<Experience | null>(null);
  const [unit, setUnit] = useState<Unit>('kg');
  const [goal, setGoal] = useState(3);
  const [saving, setSaving] = useState(false);
  const sync = useSync();
  const meta = (sync.session?.user.user_metadata ?? {}) as { name?: string; full_name?: string };
  // Con cuenta: primero el nombre y el rol; sin nube (modo local), directo al entreno.
  const [step, setStep] = useState<Step>(CLOUD_ENABLED && sync.session ? 'nombre' : 'entreno');
  const [name, setName] = useState(sync.displayName || meta.full_name || meta.name || '');
  const [busy, setBusy] = useState(false);

  async function saveName() {
    setBusy(true);
    try {
      await sync.saveName(name);
      // Si ya es de un gimnasio (por ejemplo, entró con su cuenta en otro celular), no se pregunta el rol.
      setStep(sync.membership ? 'entreno' : 'rol');
    } catch (e) {
      notify('No se pudo guardar', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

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
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ ...column, padding: spacing[4], paddingTop: insets.top + spacing[8], paddingBottom: insets.bottom + spacing[6], gap: spacing[6] }}>
      <View style={{ gap: spacing[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          <LogoMark size={64} />
          <Txt variant="numeroXl">FIERRO</Txt>
        </View>
        <Txt style={{ color: colors.inkMuted }}>Registra. Sube. Repite. Funciona sin señal.</Txt>
      </View>

      {step === 'nombre' ? (
        <View style={{ gap: spacing[3] }}>
          <Txt variant="label">Paso 1 de 3</Txt>
          <Txt variant="subtitulo">¿Cómo te llamas?</Txt>
          <Txt variant="caption">Así te ven tu entrenador y tu gimnasio. Lo puedes cambiar después.</Txt>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Nombre y apellido"
            placeholderTextColor={colors.inkMuted}
            autoCapitalize="words"
            autoComplete="name"
            maxLength={60}
            style={styles.input}
            accessibilityLabel="Tu nombre"
          />
          <Button title="Continuar" variant="primary" disabled={name.trim().length < 2} loading={busy} onPress={saveName} />
        </View>
      ) : step === 'rol' ? (
        <View style={{ gap: spacing[3] }}>
          <Txt variant="label">Paso 2 de 3</Txt>
          <Txt variant="subtitulo">¿Cómo vas a usar Fierro?</Txt>
          <Txt variant="caption">Lo puedes cambiar después en Perfil.</Txt>
          <RoleForm onDone={() => setStep('entreno')} />
        </View>
      ) : (
      <>
      {CLOUD_ENABLED && sync.session ? <Txt variant="label">Paso 3 de 3</Txt> : null}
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
        <Txt variant="caption">Si los discos de tu gimnasio vienen en libras, lo configuras después en Perfil → Barra y discos.</Txt>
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
      </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: TOUCH,
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    fontFamily: fonts.sans,
    fontSize: 16,
  },
});
