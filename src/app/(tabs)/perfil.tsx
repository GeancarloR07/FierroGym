import { router } from 'expo-router';
import { View } from 'react-native';

import { TabScreen } from '@/components/screen';
import { Button, Card, Divider, Icon, LinkRow, SectionLabel, Txt } from '@/components/ui';
import { ask } from '@/lib/ask';
import { EXPERIENCE_LABEL } from '@/lib/rest';
import { GYM_ROLE_LABEL } from '@/lib/role';
import { formatNumber } from '@/lib/units';
import { useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors, radius, spacing } from '@/theme';

/** Quién eres y en qué gimnasio, primero. Los ajustes, en cuatro filas con lo que ya elegiste. */
export default function Perfil() {
  const sync = useSync();
  const { settings, reload } = useSettings();
  if (!settings) return <TabScreen title="Perfil">{null}</TabScreen>;

  const m = sync.membership;
  const st = sync.status;
  const cloudText =
    st.state === 'syncing' ? 'Guardando…'
      : st.state === 'offline' ? 'Sin internet: se guarda en la nube cuando vuelva'
        : st.state === 'error' ? 'No se pudo guardar en la nube. Toca Mis datos'
          : st.pending > 0 ? `${st.pending} cambios por guardar en la nube`
            : 'Todo guardado en la nube';

  const avisos = [settings.restSound ? 'Campanita' : null, settings.restVibrate ? 'Vibración' : null].filter(Boolean).join(' y ') || 'Sin campanita ni vibración';

  return (
    <TabScreen title={sync.displayName || 'Perfil'} eyebrow={sync.session?.user.email}>
      {sync.session ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingHorizontal: spacing[4] }}>
          <Icon name={st.state === 'idle' && st.pending === 0 ? 'check' : 'cloud'} size={16} color={st.state === 'error' ? colors.brasa : colors.inkMuted} />
          <Txt variant="caption" style={{ flex: 1 }}>{cloudText}</Txt>
        </View>
      ) : null}

      {sync.enabled ? (
        <>
          <SectionLabel>Mi gimnasio</SectionLabel>
          <Card style={{ marginHorizontal: spacing[4] }}>
            {!sync.session ? (
              <>
                <Txt>Crea tu cuenta para guardar tu progreso y unirte a tu gimnasio.</Txt>
                <Button title="Crear cuenta o entrar" variant="primary" onPress={() => router.push('/cuenta')} />
              </>
            ) : m ? (
              <>
                <View style={{ gap: 2 }}>
                  <Txt variant="subtitulo">{m.name}</Txt>
                  <Txt variant="caption" style={{ color: colors.ink }}>Aquí eres: {GYM_ROLE_LABEL[m.role].toLowerCase()}</Txt>
                </View>
                {m.role !== 'member' ? (
                  <Button title="Invitar con código" icon="key" style={{ backgroundColor: colors.acero }} onPress={() => router.push('/mi-gym')} />
                ) : null}
                <Button title="Cambiar cómo uso Fierro" variant="ghost" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => router.push('/rol')} />
              </>
            ) : (
              <>
                <Txt>Únete con el código de tu gimnasio, o dinos si eres entrenador o dueño.</Txt>
                <Button title="Elegir cómo uso Fierro" variant="primary" onPress={() => router.push('/rol')} />
              </>
            )}
          </Card>
        </>
      ) : null}

      <SectionLabel>Ajustes</SectionLabel>
      <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
        <LinkRow
          icon="dumbbell"
          title="Mi entreno"
          detail={`${settings.weeklyGoal} días a la semana · ${settings.unit === 'kg' ? 'kilos' : 'libras'} · ${EXPERIENCE_LABEL[settings.experience].title}`}
          onPress={() => router.push('/ajustes/entreno')}
        />
        <Divider />
        <LinkRow icon="bell" title="Descanso y avisos" detail={avisos} onPress={() => router.push('/ajustes/avisos')} />
        <Divider />
        <LinkRow
          icon="disc"
          title="Barra y discos"
          detail={`Barra de ${formatNumber(settings.gym.bar, 2)} ${settings.gym.unit} · ${settings.gym.plates.length} tipos de disco`}
          onPress={() => router.push('/gimnasio')}
        />
        <Divider />
        <LinkRow icon="shield" title="Mis datos" detail={sync.session ? 'Nube, copia en archivo y borrar mi cuenta' : 'Copia en archivo y empezar de cero'} onPress={() => router.push('/ajustes/datos')} />
      </View>

      {sync.isAdmin ? (
        <>
          <SectionLabel>Administrador de Fierro</SectionLabel>
          <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
            <LinkRow icon="video" title="Catálogo base" detail="Los videos que ven todos los gimnasios" onPress={() => router.push({ pathname: '/biblioteca', params: { base: '1' } })} />
          </View>
        </>
      ) : null}

      {sync.session ? (
        <View style={{ padding: spacing[4] }}>
          <Button
            title="Cerrar sesión"
            variant="ghost"
            style={{ alignSelf: 'flex-start' }}
            onPress={() =>
              ask(
                '¿Cerrar sesión?',
                st.pending > 0
                  ? `Hay ${st.pending} cambios que todavía no están en la nube (sin internet). Si cierras sesión ahora, se pierden.`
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
          />
        </View>
      ) : null}
    </TabScreen>
  );
}
