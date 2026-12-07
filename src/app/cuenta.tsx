import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LogoMark } from '@/components/logo';
import { Button, Card, Chip, Icon, Row, SectionLabel, Txt } from '@/components/ui';
import { ask, notify } from '@/lib/ask';
import { useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';

function ago(iso: string | null) {
  if (!iso) return 'todavía no';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'hace un momento';
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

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

  // ─────────── Con sesión: estado de la nube ───────────
  if (sync.session) {
    const st = sync.status;
    const stateText =
      st.state === 'syncing' ? 'Sincronizando…'
        : st.state === 'offline' ? 'Sin conexión: se sube cuando vuelva el internet'
          : st.state === 'error' ? `No se pudo sincronizar: ${st.error}`
            : st.pending > 0 ? `${st.pending} cambios por subir`
              : 'Todo guardado en la nube';
    return (
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing[8] }}>
        <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
          <Txt variant="titulo">{sync.displayName || 'Tu cuenta'}</Txt>
          <Txt variant="caption">{sync.session.user.email}</Txt>
        </View>
        <Card style={{ margin: spacing[4] }} tone={st.state === 'error' ? 'brasa' : 'yunque'}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
            <Icon name={st.state === 'idle' && st.pending === 0 ? 'check' : 'upload'} color={st.state === 'error' ? colors.brasa : colors.ink} />
            <Txt variant="bodyStrong" style={{ flex: 1 }}>{stateText}</Txt>
          </View>
          <Txt variant="caption">
            Última sincronización: {ago(st.lastSyncAt)}. Se sincroniza sola cada vez que tienes wifi o datos, al abrir la app y unos segundos después de cada cambio.
          </Txt>
          <Button title="Sincronizar ahora" icon="upload" loading={st.state === 'syncing'} onPress={() => sync.syncNow()} />
        </Card>

        <SectionLabel>Gimnasio</SectionLabel>
        <Row onPress={() => router.push('/mi-gym')}>
          <View style={{ flex: 1 }}>
            <Txt variant="bodyStrong">{sync.membership ? sync.membership.name : 'Unirme a mi gimnasio'}</Txt>
            <Txt variant="caption">
              {sync.membership
                ? sync.membership.role === 'member' ? 'Miembro' : sync.membership.role === 'owner' ? 'Dueño · entrenador' : 'Entrenador'
                : 'Con el código que te da tu entrenador'}
            </Txt>
          </View>
          <Icon name="right" color={colors.inkMuted} />
        </Row>

        <View style={{ padding: spacing[4], gap: spacing[2] }}>
          <Button
            title="Cerrar sesión"
            variant="ghost"
            onPress={() =>
              ask(
                '¿Cerrar sesión?',
                st.pending > 0
                  ? `Hay ${st.pending} cambios que todavía no subieron (sin conexión). Si cierras sesión ahora se pierden.`
                  : 'Tus datos quedan guardados en la nube y este celular queda limpio. Para verlos otra vez, inicia sesión.',
                'Cerrar sesión',
                async () => {
                  await sync.signOut();
                  await reload();
                  router.replace('/');
                },
                { destructive: true },
              )
            }
            style={{ alignSelf: 'flex-start' }}
          />
          <Button
            title="Borrar mi cuenta"
            variant="ghost"
            icon="trash"
            onPress={() =>
              ask(
                '¿Borrar tu cuenta?',
                'Se borra de la nube TODO: entrenos, rutinas, medidas, fotos y logros, y sales de tu gimnasio. No se puede deshacer. Si quieres conservar algo, exporta un respaldo antes (Ajustes → Respaldo).',
                'Continuar',
                () =>
                  ask('Última confirmación', `Se borra para siempre la cuenta ${sync.session?.user.email}.`, 'Borrar para siempre', async () => {
                    try {
                      await sync.deleteAccount();
                      await reload();
                      router.replace('/');
                    } catch (e) {
                      notify('No se pudo borrar', (e as Error).message);
                    }
                  }, { destructive: true }),
                { destructive: true },
              )
            }
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      </ScrollView>
    );
  }

  // ─────────── Sin sesión: crear cuenta o entrar ───────────
  const valid = /.+@.+\..+/.test(email.trim()) && password.length >= (mode === 'crear' ? 8 : 6) && (mode === 'entrar' || name.trim().length >= 2);
  return (
    <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[4], paddingBottom: insets.bottom + spacing[8] }} keyboardShouldPersistTaps="handled">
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
