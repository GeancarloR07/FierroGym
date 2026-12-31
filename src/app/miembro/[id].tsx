import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Sparkline } from '@/components/line-chart';
import { Badge, Button, Card, Divider, ExerciseThumb, Icon, LinkRow, Row, SectionLabel, Txt } from '@/components/ui';
import { WeekBars } from '@/components/week-bars';
import { getExercise } from '@/data/exercises';
import { MEASURES } from '@/db/progress';
import { sessionLine } from '@/lib/cardio';
import { dayText, isActive } from '@/lib/nutrition';
import { formatNumber, formatWeight } from '@/lib/units';
import { cachedMember, rememberMember, type MemberDetail } from '@/state/member-cache';
import { takePicked } from '@/state/pick-store';
import { ask, notify } from '@/lib/ask';
import { useSync } from '@/sync/provider';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, radius, spacing } from '@/theme';

const DAY = 86400000;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Lo que el entrenador ve de un miembro: primero lo que pide acción (estancado, inactivo),
 * luego sus rutinas, cómo va en cada ejercicio, sus entrenos y sus medidas. Nunca sus fotos.
 */
export default function Miembro() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const insets = useSafeAreaInsets();
  const [d, setD] = useState<MemberDetail | null>(cachedMember(id) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [allEx, setAllEx] = useState(false);
  const [allW, setAllW] = useState(false);
  const sync = useSync();
  const myRole = sync.membership?.role;

  async function admin(fn: string, args: Record<string, unknown>, done: 'back' | 'reload') {
    try {
      await cloud.rpc(fn, args);
      await sync.refreshMembership();
      if (done === 'back') router.back();
      else await load();
    } catch (e) {
      notify('No se pudo', friendlyError(e));
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await cloud.rpc<MemberDetail>('member_detail', { p_member: id });
      rememberMember(id, r);
      setD(r);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
      // Vuelve de escoger el ejercicio al que se le pone un video propio.
      const picked = takePicked();
      if (picked?.length) router.push({ pathname: '/miembro/video', params: { member: id, exercise: picked[0] } });
    }, [load, id]),
  );

  const who = d?.profile?.name || name || 'Miembro';
  const unit = d?.profile?.unit ?? 'kg';
  const first = who.split(' ')[0];

  if (!d) {
    return (
      <View style={{ padding: spacing[6], gap: spacing[3] }}>
        <Stack.Screen options={{ title: who }} />
        <Txt style={{ color: colors.inkMuted }}>{error ?? 'Cargando…'}</Txt>
        {error ? <Button title="Reintentar" onPress={load} /> : null}
      </View>
    );
  }

  const last = d.workouts[0]?.started_at ?? null;
  const daysAgo = last ? Math.floor((Date.now() - new Date(last).getTime()) / DAY) : null;
  const last28 = d.workouts.filter((w) => Date.now() - new Date(w.started_at).getTime() < 28 * DAY).length;
  const stalled = d.exercises.filter((e) => e.stalled);
  const assigned = d.routines.filter((r) => r.assigned_by);
  const own = d.routines.filter((r) => !r.assigned_by);
  const exercises = allEx ? d.exercises : d.exercises.slice(0, 6);
  const workouts = allW ? d.workouts : d.workouts.slice(0, 5);

  // Medidas: la más reciente contra la más antigua de las últimas 10.
  const mNew = d.measurements[0];
  const mOld = d.measurements[d.measurements.length - 1];
  const measureRows = [{ key: 'weight_kg', label: 'Peso', unit: 'kg' }, ...MEASURES]
    .map((m) => {
      const now = mNew?.[m.key] as number | null | undefined;
      const before = mOld && mOld !== mNew ? (mOld[m.key] as number | null | undefined) : null;
      return { ...m, now, delta: now != null && before != null ? now - before : null };
    })
    .filter((m) => m.now != null);

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing[8] }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.brasa} />}>
      <Stack.Screen options={{ title: who }} />

      <View style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2], gap: spacing[1] }}>
        <Txt variant="caption">
          {daysAgo == null ? 'Todavía no ha entrenado' : daysAgo === 0 ? 'Entrenó hoy' : daysAgo === 1 ? 'Entrenó ayer' : `Último entreno hace ${daysAgo} días`}
          {` · ${last28} entrenos en 4 semanas · meta ${d.profile?.weekly_goal ?? 3} por semana · usa ${unit}`}
        </Txt>
        {error ? <Txt variant="caption" style={{ color: colors.brasa }}>Sin conexión: mostrando lo último que cargaste.</Txt> : null}
      </View>

      {/* Lo que pide acción primero */}
      {stalled.length ? (
        <Card tone="brasa" style={{ margin: spacing[4] }}>
          <Txt variant="bodyStrong">
            Estancado en {stalled.length === 1 ? getExercise(stalled[0].exercise_id)?.name ?? 'un ejercicio' : `${stalled.length} ejercicios`}
          </Txt>
          <Txt style={{ color: colors.ink }}>
            3 sesiones sin superar su mejor marca. La app ya le sugiere una semana de descarga al 90 %; también puedes cambiarle el rango de reps o el ejercicio.
          </Txt>
        </Card>
      ) : null}
      {daysAgo != null && daysAgo >= 7 ? (
        <Card tone="brasa" style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <Txt variant="bodyStrong">Lleva {daysAgo} días sin entrenar</Txt>
          <Txt style={{ color: colors.ink }}>Un mensaje tuyo a tiempo hace la diferencia entre que vuelva o que se retire.</Txt>
        </Card>
      ) : null}

      <SectionLabel>Rutinas que le asignaste</SectionLabel>
      {assigned.map((r, i) => (
        <View key={r.id}>
          {i > 0 ? <Divider /> : null}
          <Row onPress={() => router.push({ pathname: '/miembro/rutina', params: { member: id, routine: r.id } })}>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">{r.name}</Txt>
              <Txt variant="caption">
                {r.exercises.length} {r.exercises.length === 1 ? 'ejercicio' : 'ejercicios'}{r.assigned_by_name ? ` · de ${r.assigned_by_name}` : ''}
              </Txt>
            </View>
            <Icon name="right" color={colors.inkMuted} />
          </Row>
        </View>
      ))}
      <View style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
        <Button title={`Nueva rutina para ${first}`} variant={assigned.length ? 'secondary' : 'primary'} icon="plus" onPress={() => router.push({ pathname: '/miembro/rutina', params: { member: id } })} />
      </View>

      {d.nutrition ? (
        <>
          <SectionLabel>Alimentación</SectionLabel>
          <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
            <LinkRow
              icon="food"
              title={isActive(d.nutrition) ? `Activa hasta el ${dayText(d.nutrition.until!)}` : 'No está activada'}
              detail={isActive(d.nutrition) ? 'Su plan y cómo va' : `Actívala para armarle un plan a ${first}`}
              onPress={() => router.push({ pathname: '/miembro/alimentacion', params: { member: id } })}
            />
          </View>
        </>
      ) : null}

      {own.length ? (
        <>
          <SectionLabel>Rutinas que armó {first}</SectionLabel>
          {own.map((r, i) => (
            <View key={r.id}>
              {i > 0 ? <Divider /> : null}
              <Row onPress={() => router.push({ pathname: '/miembro/rutina', params: { member: id, copy: r.id } })}>
                <View style={{ flex: 1 }}>
                  <Txt variant="bodyStrong">{r.name}</Txt>
                  <Txt variant="caption">{r.exercises.length} {r.exercises.length === 1 ? 'ejercicio' : 'ejercicios'} · toca para ajustarla y mandársela como tuya</Txt>
                </View>
                <Icon name="right" color={colors.inkMuted} />
              </Row>
            </View>
          ))}
        </>
      ) : null}

      <SectionLabel>Cómo va en cada ejercicio</SectionLabel>
      {d.exercises.length === 0 ? <Txt variant="caption" style={{ paddingHorizontal: spacing[4] }}>Cuando registre series con peso, aquí ves su progreso.</Txt> : null}
      {exercises.map((e, i) => {
        const ex = getExercise(e.exercise_id);
        return (
          <View key={e.exercise_id}>
            {i > 0 ? <Divider /> : null}
            <Row accessibilityLabel={`${ex?.name}. Mejor marca ${formatWeight(e.best, unit)}`}>
              <ExerciseThumb id={e.exercise_id} size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="bodyStrong" numberOfLines={1}>{ex?.name ?? e.exercise_id}</Txt>
                <Txt variant="caption">
                  Fuerza {formatWeight(e.best, unit)} · {e.sessions} {e.sessions === 1 ? 'sesión' : 'sesiones'}
                </Txt>
                {e.stalled || e.records ? (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {e.stalled ? <Badge label="Estancado" tone="brasa" /> : null}
                    {e.records ? <Badge label={e.records === 1 ? '1 récord' : `${e.records} récords`} tone="oro" /> : null}
                  </View>
                ) : null}
              </View>
              <Sparkline values={e.trend ?? []} />
            </Row>
          </View>
        );
      })}
      {d.exercises.length > 6 ? (
        <Button title={allEx ? 'Ver menos' : `Ver los ${d.exercises.length}`} variant="ghost" onPress={() => setAllEx(!allEx)} style={{ alignSelf: 'flex-start', marginLeft: spacing[2] }} />
      ) : null}

      {d.cardio?.some((w) => w.minutes > 0) ? (
        <>
          <SectionLabel>Cardio por semana</SectionLabel>
          <Card style={{ marginHorizontal: spacing[4] }}>
            <WeekBars weeks={d.cardio.map((w) => ({ start: new Date(`${w.week}T00:00:00`), minutes: w.minutes }))} />
          </Card>
        </>
      ) : null}

      <SectionLabel>Últimos entrenos</SectionLabel>
      {d.workouts.length === 0 ? <Txt variant="caption" style={{ paddingHorizontal: spacing[4] }}>Sin entrenos todavía.</Txt> : null}
      {workouts.map((w, i) => (
        <View key={w.id}>
          {i > 0 ? <Divider /> : null}
          <Row>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">{w.name}</Txt>
              <Txt variant="caption">
                {[fmtDate(w.started_at), sessionLine(w.sets, w.cardio_s ?? 0), w.volume_kg ? `${formatWeight(w.volume_kg, unit)} en total` : null].filter(Boolean).join(' · ')}
              </Txt>
            </View>
          </Row>
        </View>
      ))}
      {d.workouts.length > 5 ? (
        <Button title={allW ? 'Ver menos' : `Ver los ${d.workouts.length}`} variant="ghost" onPress={() => setAllW(!allW)} style={{ alignSelf: 'flex-start', marginLeft: spacing[2] }} />
      ) : null}

      {d.media ? (
        <>
          <SectionLabel>Videos solo para {first}</SectionLabel>
          <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
            {d.media.map((m) => (
              <View key={m.exercise_id}>
                <LinkRow
                  icon={m.media_off ? 'hidden' : 'video'}
                  title={getExercise(m.exercise_id)?.name ?? 'Ejercicio'}
                  detail={m.media_off ? 'Sin video' : 'Con su propio video'}
                  onPress={() => router.push({ pathname: '/miembro/video', params: { member: id, exercise: m.exercise_id } })}
                />
                <Divider />
              </View>
            ))}
            <LinkRow icon="plus" title="Cambiarle el video a un ejercicio" onPress={() => router.push({ pathname: '/ejercicios', params: { pick: '1', one: '1' } })} />
          </View>
        </>
      ) : null}

      <SectionLabel>Medidas</SectionLabel>
      {measureRows.length === 0 ? (
        <Txt variant="caption" style={{ paddingHorizontal: spacing[4] }}>Todavía no ha registrado medidas.</Txt>
      ) : (
        <Card style={{ marginHorizontal: spacing[4] }}>
          <Txt variant="caption">
            {fmtDate(mNew.measured_at)}
            {mOld && mOld !== mNew ? ` · cambio desde ${fmtDate(mOld.measured_at)}` : ''}
          </Txt>
          {measureRows.map((m) => (
            <View key={m.key} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt>{m.label}</Txt>
              <Txt variant="bodyStrong">
                {formatNumber(m.now!, 1)} {m.unit}
                {m.delta != null && Math.abs(m.delta) >= 0.05 ? <Txt variant="caption">{`  ${m.delta > 0 ? '+' : '−'}${formatNumber(Math.abs(m.delta), 1)}`}</Txt> : null}
              </Txt>
            </View>
          ))}
        </Card>
      )}
      <Txt variant="caption" style={{ padding: spacing[4] }}>
        Las fotos de progreso son privadas de cada persona: no se comparten con el gimnasio.
      </Txt>

      {/* Administración: al final y separada, para no tocarla por error (posición serial) */}
      {d.role && d.role !== 'owner' && (myRole === 'owner' || d.role === 'member') ? (
        <>
          <SectionLabel>Gimnasio</SectionLabel>
          <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
            <Txt variant="caption">{first} es {d.role === 'trainer' ? 'entrenador' : 'miembro'} del gimnasio.</Txt>
            {myRole === 'owner' && d.role === 'member' ? (
              <Button
                title="Volverlo entrenador"
                icon="shield"
                onPress={() =>
                  ask(`¿Volver entrenador a ${first}?`, 'Va a ver el progreso de todos los miembros y podrá mandarles rutinas.', 'Sí, entrenador', () =>
                    admin('set_member_role', { p_user: id, p_role: 'trainer' }, 'reload'),
                  )
                }
              />
            ) : null}
            {myRole === 'owner' && d.role === 'trainer' ? (
              <>
                <Button title="Quitarle lo de entrenador" icon="shield" onPress={() => admin('set_member_role', { p_user: id, p_role: 'member' }, 'reload')} />
                <Button
                  title="Pasarle el gimnasio"
                  icon="key"
                  variant="ghost"
                  onPress={() =>
                    ask(
                      `¿Pasarle el gimnasio a ${first}?`,
                      `${first} queda como dueño (con los códigos y la actividad) y tú como entrenador. Solo ${first} puede devolvértelo.`,
                      'Pasar el gimnasio',
                      () => admin('transfer_ownership', { p_user: id }, 'back'),
                      { destructive: true },
                    )
                  }
                  style={{ alignSelf: 'flex-start' }}
                />
              </>
            ) : null}
            <Button
              title="Sacar del gimnasio"
              icon="trash"
              variant="ghost"
              onPress={() =>
                ask(
                  `¿Sacar a ${first} del gimnasio?`,
                  `Deja de aparecer en tu equipo y ya no ves su progreso. Sus datos siguen siendo de ${first}, y las rutinas que le mandaste se le quedan.`,
                  'Sacar',
                  () => admin('remove_member', { p_user: id }, 'back'),
                  { destructive: true },
                )
              }
              style={{ alignSelf: 'flex-start' }}
            />
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}
