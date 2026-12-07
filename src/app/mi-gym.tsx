import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Txt } from '@/components/ui';
import { ask, notify } from '@/lib/ask';
import { useSync, type Membership } from '@/sync/provider';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';

const ROLE: Record<string, string> = { member: 'Miembro', trainer: 'Entrenador', owner: 'Dueño · entrenador' };

export default function MiGym() {
  const sync = useSync();
  const [code, setCode] = useState('');
  const [gymName, setGymName] = useState('');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const m = sync.membership;

  if (!sync.session) {
    return (
      <View style={{ padding: spacing[6], gap: spacing[3] }}>
        <Txt variant="subtitulo">Primero crea tu cuenta</Txt>
        <Txt style={{ color: colors.inkMuted }}>Para unirte a tu gimnasio necesitas una cuenta: así tu entrenador ve tu progreso y te manda rutinas.</Txt>
        <Button title="Crear cuenta" variant="primary" onPress={() => router.replace('/cuenta')} />
      </View>
    );
  }

  async function run(fn: () => Promise<Membership | { error: string }>) {
    setBusy(true);
    try {
      const res = await fn();
      if (res && 'error' in res) {
        notify('No se pudo', res.error);
        return;
      }
      sync.setMembership(res);
      await sync.refreshMembership();
      await sync.syncNow();
    } catch (e) {
      notify('No se pudo', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (m) {
    const staff = m.role !== 'member';
    return (
      <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[4] }}>
        <View style={{ gap: spacing[1] }}>
          <Txt variant="titulo">{m.name}</Txt>
          <Txt variant="caption">{ROLE[m.role]}</Txt>
        </View>
        {staff && m.member_code ? (
          <Card>
            <Txt variant="label">Código para tus miembros</Txt>
            <Txt variant="numeroXl" style={{ letterSpacing: 6 }} selectable>{m.member_code}</Txt>
            <Txt variant="caption" style={{ color: colors.ink }}>
              Cada miembro lo escribe en Fierro → Ajustes → Cuenta → Gimnasio. Desde ese momento ves su progreso y le puedes mandar rutinas.
            </Txt>
            <View style={{ flexDirection: 'row', gap: spacing[2] }}>
              <Button title="Copiar" variant="ghost" onPress={() => Clipboard.setStringAsync(m.member_code!)} />
              {m.role === 'owner' ? (
                <Button
                  title="Cambiar código"
                  variant="ghost"
                  icon="key"
                  onPress={() =>
                    ask('¿Cambiar el código de miembros?', 'El actual deja de servir. Los que ya entraron siguen dentro.', 'Cambiar', () =>
                      run(() => cloud.rpc<Membership>('regenerate_code', { p_which: 'member' })),
                    )
                  }
                />
              ) : null}
            </View>
          </Card>
        ) : null}
        {m.role === 'owner' && m.trainer_code ? (
          <Card>
            <Txt variant="label">Código para entrenadores</Txt>
            <Txt variant="subtitulo" style={{ letterSpacing: 4 }} selectable>{m.trainer_code}</Txt>
            <Txt variant="caption" style={{ color: colors.ink }}>
              Solo para tu equipo: quien lo use queda como entrenador y ve a todos los miembros. No lo publiques. También puedes volver entrenador a un miembro desde su ficha.
            </Txt>
            <View style={{ flexDirection: 'row', gap: spacing[2] }}>
              <Button title="Copiar" variant="ghost" onPress={() => Clipboard.setStringAsync(m.trainer_code!)} />
              <Button
                title="Cambiar código"
                variant="ghost"
                icon="key"
                onPress={() =>
                  ask('¿Cambiar el código de entrenadores?', 'Hazlo si se filtró o si alguien dejó de trabajar contigo. Los que ya entraron siguen dentro: sácalos desde su ficha.', 'Cambiar', () =>
                    run(() => cloud.rpc<Membership>('regenerate_code', { p_which: 'trainer' })),
                  )
                }
              />
            </View>
          </Card>
        ) : null}
        {staff ? (
          <View style={{ gap: spacing[2] }}>
            <Button title="Ver mis miembros" variant="primary" icon="group" onPress={() => router.push('/equipo')} />
            <Button title="Ejercicios y videos del gimnasio" icon="video" onPress={() => router.push('/biblioteca')} />
            {m.role === 'owner' ? <Button title="Actividad del gimnasio" icon="history" onPress={() => router.push('/actividad')} /> : null}
          </View>
        ) : (
          <Txt style={{ color: colors.inkMuted }}>Tus entrenadores ven tus entrenos, récords y medidas (nunca tus fotos), y te pueden mandar rutinas.</Txt>
        )}
        {m.role !== 'owner' ? (
          <Button
            title="Salir del gimnasio"
            variant="ghost"
            onPress={() =>
              ask('¿Salir del gimnasio?', 'Tus entrenadores dejan de ver tu progreso. Tus datos siguen siendo tuyos.', 'Salir', () =>
                run(async () => {
                  await cloud.rpc('leave_gym');
                  return null;
                }), { destructive: true })
            }
            style={{ alignSelf: 'flex-start' }}
          />
        ) : null}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[4] }} keyboardShouldPersistTaps="handled">
      <Txt variant="titulo">Tu gimnasio</Txt>
      <Card>
        <Txt variant="bodyStrong">Únete con el código de tu entrenador</Txt>
        <TextInput
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase())}
          placeholder="ABC123"
          placeholderTextColor={colors.inkMuted}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={12}
          style={[styles.input, { letterSpacing: 6, textAlign: 'center', fontFamily: fonts.display, fontSize: 28 }]}
          accessibilityLabel="Código del gimnasio"
        />
        <Txt variant="caption" style={{ color: colors.ink }}>
          Al unirte, los entrenadores de tu gimnasio ven tus entrenos, récords, rutinas y medidas, y te pueden mandar rutinas. Tus fotos nunca. Puedes salirte cuando quieras.
        </Txt>
        <Button
          title="Unirme"
          variant="primary"
          disabled={code.trim().length < 6}
          loading={busy && !creating}
          onPress={() => run(() => cloud.rpc<Membership | { error: string }>('join_gym', { p_code: code }))}
        />
      </Card>

      {!creating ? (
        <Button title="Soy dueño: crear mi gimnasio" variant="ghost" onPress={() => setCreating(true)} style={{ alignSelf: 'flex-start' }} />
      ) : (
        <Card>
          <Txt variant="bodyStrong">Crear gimnasio</Txt>
          <Txt variant="caption" style={{ color: colors.ink }}>Quedas como dueño y entrenador. Te damos un código para tus miembros y otro para tus entrenadores.</Txt>
          <TextInput
            value={gymName}
            onChangeText={setGymName}
            placeholder="Nombre del gimnasio"
            placeholderTextColor={colors.inkMuted}
            style={styles.input}
            accessibilityLabel="Nombre del gimnasio"
          />
          <Button title="Crear" variant="primary" disabled={gymName.trim().length < 2} loading={busy} onPress={() => run(() => cloud.rpc<Membership>('create_gym', { p_name: gymName }))} />
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: TOUCH,
    color: colors.ink,
    backgroundColor: colors.carbon,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inkMuted,
    paddingHorizontal: spacing[3],
    fontFamily: fonts.sans,
    fontSize: 16,
  },
});
