import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { LeaveGymButton, RoleForm } from '@/components/role-form';
import { Button, Card, Txt } from '@/components/ui';
import { ask, notify } from '@/lib/ask';
import { useSync, type Membership } from '@/sync/provider';
import { cloud, friendlyError } from '@/sync/supabase';
import { GYM_ROLE_LABEL } from '@/lib/role';
import { colors, column, spacing } from '@/theme';

export default function MiGym() {
  const sync = useSync();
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
    }
  }

  if (m) {
    const staff = m.role !== 'member';
    return (
      <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }}>
        <View style={{ gap: spacing[1] }}>
          <Txt variant="titulo">{m.name}</Txt>
          <Txt variant="caption">{GYM_ROLE_LABEL[m.role]}</Txt>
        </View>
        {staff && m.member_code ? (
          <Card>
            <Txt variant="label">Código para tus miembros</Txt>
            <Txt variant="numeroXl" style={{ letterSpacing: 6 }} selectable>{m.member_code}</Txt>
            <Txt variant="caption" style={{ color: colors.ink }}>
              Cada miembro lo escribe al registrarse, o en Perfil → Mi gimnasio. Desde ahí ves su progreso y le mandas rutinas.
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
            <Button title="Plantillas de alimentación" icon="food" onPress={() => router.push('/plan/plantillas')} />
            {m.role === 'owner' ? <Button title="Actividad del gimnasio" icon="history" onPress={() => router.push('/actividad')} /> : null}
          </View>
        ) : (
          <Txt style={{ color: colors.inkMuted }}>Tus entrenadores ven tus entrenos, récords y medidas (nunca tus fotos), y te pueden mandar rutinas.</Txt>
        )}
        {m.role !== 'owner' ? <LeaveGymButton /> : null}
      </ScrollView>
    );
  }

  // Todavía sin gimnasio: la misma pregunta del registro (unirse con código o crear el suyo).
  return (
    <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }} keyboardShouldPersistTaps="handled">
      <Txt variant="titulo">¿Cómo usas Fierro?</Txt>
      <RoleForm onDone={() => (router.canGoBack() ? router.back() : router.replace('/perfil'))} />
    </ScrollView>
  );
}
