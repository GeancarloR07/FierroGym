import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ask, notify } from '@/lib/ask';
import { canContinue, currentRole, ROLE_OPTIONS, roleStep, type UseRole } from '@/lib/role';
import { useSync, type Membership } from '@/sync/provider';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';
import { Button, Card, Option, Txt } from './ui';

/**
 * "¿Cómo vas a usar Fierro?" Es la misma pregunta en el registro y en Perfil,
 * así quien se la saltó o cambió de papel la encuentra donde la espera.
 */
export function RoleForm({ onDone, cta = 'Continuar' }: { onDone: () => void; cta?: string }) {
  const sync = useSync();
  const gym = sync.membership;
  const [role, setRole] = useState<UseRole | null>(currentRole(gym));
  const [code, setCode] = useState('');
  const [gymName, setGymName] = useState('');
  const [busy, setBusy] = useState(false);
  const step = role ? roleStep(role, gym) : null;

  async function run(fn: () => Promise<boolean>) {
    setBusy(true);
    try {
      const done = await fn();
      await sync.refreshMembership();
      if (done) {
        sync.syncNow().catch(() => {});
        onDone();
      }
    } catch (e) {
      notify('No se pudo', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    if (!step) return;
    if (step.kind === 'listo' || (step.kind === 'codigo' && !code.trim())) return onDone();
    run(async () => {
      if (step.kind === 'crear') {
        sync.setMembership(await cloud.rpc<Membership>('create_gym', { p_name: gymName }));
        return true;
      }
      const m = await cloud.rpc<Membership | { error: string }>('join_gym', { p_code: code });
      if (m && 'error' in m) {
        notify('Código', m.error);
        return false;
      }
      sync.setMembership(m);
      setCode('');
      if (role === 'entrenador' && m?.role === 'member') {
        notify('Entraste como miembro', 'Ese es el código de miembros. Pídele al dueño el código de entrenadores, o que te vuelva entrenador desde tu ficha.');
      }
      return true;
    });
  }

  return (
    <View style={{ gap: spacing[3] }}>
      {ROLE_OPTIONS.map((o) => (
        <Option key={o.key} title={o.title} detail={o.detail} selected={role === o.key} onPress={() => setRole(o.key)} />
      ))}

      {step?.kind === 'codigo' ? (
        <Card>
          <Txt variant="label">{step.label}</Txt>
          <TextInput
            value={code}
            onChangeText={(t) => setCode(t.toUpperCase())}
            placeholder={role === 'entrenador' ? 'ABCD234X' : 'ABC123'}
            placeholderTextColor={colors.inkMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={12}
            style={[styles.input, styles.code]}
            accessibilityLabel={step.label}
          />
          <Txt variant="caption" style={{ color: colors.ink }}>
            {code.trim() && role === 'entreno'
              ? 'Al unirte, tus entrenadores ven tus entrenos, récords, rutinas y medidas. Tus fotos nunca.'
              : step.help}
          </Txt>
        </Card>
      ) : null}

      {step?.kind === 'crear' ? (
        <Card>
          <Txt variant="label">Nombre del gimnasio</Txt>
          <TextInput
            value={gymName}
            onChangeText={setGymName}
            placeholder="Ej: Titán Gym La Estrella"
            placeholderTextColor={colors.inkMuted}
            maxLength={60}
            style={styles.input}
            accessibilityLabel="Nombre del gimnasio"
          />
          <Txt variant="caption" style={{ color: colors.ink }}>{step.help}</Txt>
        </Card>
      ) : null}

      {step?.kind === 'bloqueado' ? (
        <Card>
          <Txt style={{ color: colors.ink }}>{step.help}</Txt>
          {step.leave ? <LeaveGymButton /> : null}
        </Card>
      ) : null}

      {step?.kind === 'bloqueado' ? null : (
        <Button title={cta} variant="primary" loading={busy} disabled={!step || !canContinue(step, code, gymName)} onPress={submit} />
      )}
    </View>
  );
}

export function LeaveGymButton() {
  const sync = useSync();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      title="Salir del gimnasio"
      variant="ghost"
      loading={busy}
      onPress={() =>
        ask(
          '¿Salir del gimnasio?',
          'Tus entrenadores dejan de ver tu progreso. Tus datos siguen siendo tuyos.',
          'Salir',
          async () => {
            setBusy(true);
            try {
              await cloud.rpc('leave_gym');
              sync.setMembership(null);
              await sync.refreshMembership();
              await sync.syncNow();
            } catch (e) {
              notify('No se pudo', friendlyError(e));
            } finally {
              setBusy(false);
            }
          },
          { destructive: true },
        )
      }
      style={{ alignSelf: 'flex-start' }}
    />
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
  code: { letterSpacing: 6, textAlign: 'center', fontFamily: fonts.display, fontSize: 28 },
});
