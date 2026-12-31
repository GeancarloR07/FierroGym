import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LogoMark } from '@/components/logo';
import { Button, Card, Chip, Txt } from '@/components/ui';
import { notify } from '@/lib/ask';
import { useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors, column, fonts, radius, spacing, TOUCH } from '@/theme';

export default function Cuenta() {
  const params = useLocalSearchParams<{ modo?: string }>();
  const insets = useSafeAreaInsets();
  const sync = useSync();
  const { reload } = useSettings();
  const [mode, setMode] = useState<'crear' | 'entrar'>(params.modo === 'entrar' ? 'entrar' : 'crear');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!sync.enabled) {
    return (
      <View style={{ padding: spacing[6], gap: spacing[3] }}>
        <Txt variant="subtitulo">La nube no está configurada</Txt>
        <Txt style={{ color: colors.inkMuted }}>
          Falta poner la URL y la clave de Supabase en el archivo .env del proyecto. Mientras tanto, todo sigue guardándose en este celular.
        </Txt>
      </View>
    );
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'crear') await sync.signUp(name, email, password);
      else await sync.signIn(email, password);
      // Al entrar se sincroniza solo. Si este celular venía de cero, vuelve al inicio con todo restaurado.
      await sync.syncNow();
      await reload(); // ajustes que llegaron de la nube (unidad, experiencia, meta…)
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Con sesión ya no hay nada que hacer aquí: la nube y los datos viven en Mis datos.
  if (sync.session && !busy) return <Redirect href="/ajustes/datos" />;

  // ─────────── Sin sesión: crear cuenta o entrar ───────────
  const valid = /.+@.+\..+/.test(email.trim()) && password.length >= (mode === 'crear' ? 8 : 6) && (mode === 'entrar' || name.trim().length >= 2);
  return (
    <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4], paddingBottom: insets.bottom + spacing[8] }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
        <LogoMark size={44} />
        <View style={{ flex: 1 }}>
          <Txt variant="subtitulo">Tu progreso, a salvo</Txt>
          <Txt variant="caption">Si pierdes o cambias el celular, inicias sesión y vuelve todo.</Txt>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: spacing[2] }}>
        <Chip label="Crear cuenta" selected={mode === 'crear'} onPress={() => setMode('crear')} />
        <Chip label="Ya tengo cuenta" selected={mode === 'entrar'} onPress={() => setMode('entrar')} />
      </View>

      {mode === 'crear' ? (
        <Field label="Tu nombre" value={name} onChange={setName} placeholder="Así te verá tu entrenador" autoComplete="name" />
      ) : null}
      <Field label="Correo" value={email} onChange={setEmail} placeholder="tucorreo@gmail.com" keyboard="email-address" autoComplete="email" />
      <Field label="Contraseña" value={password} onChange={setPassword} placeholder={mode === 'crear' ? 'Mínimo 8 caracteres' : 'Tu contraseña'} secure autoComplete={mode === 'crear' ? 'new-password' : 'current-password'} />

      {error ? (
        <Card tone="brasa">
          <Txt style={{ color: colors.ink }}>{error}</Txt>
        </Card>
      ) : null}

      <Button title={mode === 'crear' ? 'Crear cuenta' : 'Entrar'} variant="primary" disabled={!valid} loading={busy} onPress={submit} />
      <Txt variant="caption">
        {mode === 'crear'
          ? 'Lo que ya tienes en este celular (entrenos, rutinas, medidas, fotos) se sube a tu cuenta.'
          : 'Al entrar se baja todo lo de tu cuenta. Si este celular tenía algo, se junta con lo de la nube.'}
      </Txt>
      {mode === 'entrar' ? (
        <Button
          title="Olvidé mi contraseña"
          variant="ghost"
          onPress={() => notify('Recuperar contraseña', 'Por ahora pídesela al administrador de Fierro. Pronto podrás recuperarla desde aquí.')}
          style={{ alignSelf: 'flex-start' }}
        />
      ) : null}
    </ScrollView>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  secure,
  keyboard,
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (t: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboard?: 'email-address' | 'default';
  autoComplete?: 'email' | 'name' | 'new-password' | 'current-password';
}) {
  return (
    <View style={{ gap: spacing[1] }}>
      <Txt variant="label">{label}</Txt>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.inkMuted}
        secureTextEntry={secure}
        keyboardType={keyboard ?? 'default'}
        autoCapitalize={keyboard === 'email-address' || secure ? 'none' : 'words'}
        autoCorrect={false}
        autoComplete={autoComplete}
        style={styles.input}
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: TOUCH,
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inkMuted,
    paddingHorizontal: spacing[3],
    fontFamily: fonts.sans,
    fontSize: 16,
  },
});
