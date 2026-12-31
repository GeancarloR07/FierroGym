import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LogoMark } from '@/components/logo';
import { Button, Card, Txt } from '@/components/ui';
import { notify } from '@/lib/ask';
import { useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors, column, fonts, radius, spacing, TOUCH } from '@/theme';

type Mode = 'inicio' | 'crear' | 'entrar';

/**
 * Lo primero al abrir la app: entrar o crear cuenta. Google en un toque (efecto por defecto:
 * lo más fácil va primero); el correo, para quien no quiera usar Google.
 * El nombre y el rol se piden después, en la bienvenida (divulgación progresiva).
 */
export default function Bienvenida() {
  const insets = useSafeAreaInsets();
  const sync = useSync();
  const { reload } = useSettings();
  const [mode, setMode] = useState<Mode>('inicio');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'google' | 'correo' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // En cuanto hay sesión (correo o Google), baja lo de la cuenta y sigue.
  // Si ya la usaba en otro celular, vuelve todo y no se repite la bienvenida.
  const going = useRef(false);
  useEffect(() => {
    if (!sync.session || going.current) return;
    going.current = true;
    (async () => {
      await sync.syncNow().catch(() => {});
      await reload();
      router.replace('/');
    })();
  }, [sync.session]); // eslint-disable-line react-hooks/exhaustive-deps

  async function google() {
    setBusy('google');
    setError(null);
    try {
      await sync.signInWithGoogle();
    } catch (e) {
      const msg = (e as Error).message;
      if (msg !== 'cancelado') setError(msg);
    } finally {
      setBusy(null);
    }
  }

  async function correo() {
    setBusy('correo');
    setError(null);
    try {
      if (mode === 'crear') await sync.signUp('', email, password);
      else await sync.signIn(email, password);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const valid = /.+@.+\..+/.test(email.trim()) && password.length >= (mode === 'crear' ? 8 : 6);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.carbon }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={{ ...column, maxWidth: 480, flexGrow: 1, padding: spacing[6], paddingTop: insets.top + spacing[8] * 2, paddingBottom: insets.bottom + spacing[6], gap: spacing[6] }}
        keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: spacing[3] }}>
          <LogoMark size={88} />
          <Txt variant="numeroXl">FIERRO</Txt>
          <Txt style={{ color: colors.inkMuted, textAlign: 'center' }}>Registra. Sube. Repite.{'\n'}Funciona sin señal.</Txt>
        </View>

        <View style={{ flex: 1 }} />

        {mode === 'inicio' ? (
          <View style={{ gap: spacing[3] }}>
            <Button title="Continuar con Google" variant="primary" loading={busy === 'google'} disabled={!!busy} onPress={google} />
            <Button title="Crear cuenta con correo" disabled={!!busy} onPress={() => setMode('crear')} />
            <Button title="Ya tengo cuenta con correo" variant="ghost" disabled={!!busy} onPress={() => setMode('entrar')} />
          </View>
        ) : (
          <View style={{ gap: spacing[3] }}>
            <Txt variant="subtitulo">{mode === 'crear' ? 'Crear cuenta' : 'Entrar'}</Txt>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="tucorreo@gmail.com"
              placeholderTextColor={colors.inkMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              style={styles.input}
              accessibilityLabel="Correo"
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder={mode === 'crear' ? 'Contraseña (mínimo 8 caracteres)' : 'Contraseña'}
              placeholderTextColor={colors.inkMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={mode === 'crear' ? 'new-password' : 'current-password'}
              style={styles.input}
              accessibilityLabel="Contraseña"
            />
            <Button title={mode === 'crear' ? 'Crear cuenta' : 'Entrar'} variant="primary" disabled={!valid || !!busy} loading={busy === 'correo'} onPress={correo} />
            {mode === 'entrar' ? (
              <Button
                title="Olvidé mi contraseña"
                variant="ghost"
                onPress={() => notify('Recuperar contraseña', 'Por ahora escríbele al administrador de Fierro. O entra con Google si tu correo es de Gmail.')}
              />
            ) : null}
            <Button title="Volver" variant="ghost" onPress={() => { setMode('inicio'); setError(null); }} />
          </View>
        )}

        {error ? (
          <Card tone="brasa">
            <Txt style={{ color: colors.ink }}>{error}</Txt>
          </Card>
        ) : null}

        <Txt variant="caption" style={{ textAlign: 'center' }}>
          Tu cuenta guarda tu progreso en la nube: si pierdes o cambias el celular, no pierdes nada. Inicias sesión una vez y queda abierta.
        </Txt>
      </ScrollView>
    </KeyboardAvoidingView>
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
