import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { View } from 'react-native';

import { TabScreen } from '@/components/screen';
import { Tip } from '@/components/tip';
import { WeekGoal } from '@/components/week-goal';
import { Button, Card, Divider, Empty, ExerciseThumb, Row, SectionLabel, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { listMeasurements, listPhotoSessions, nextRoutineId, weekGoalStatus } from '@/db/progress';
import { getActiveWorkout, getRestPrefs, getRoutine, listHistory, listRoutines, newAssignedRoutines, startWorkout } from '@/db/repo';
import { estimateMinutes } from '@/lib/progression';
import { formatDuration, resolveRest } from '@/lib/rest';
import { nextReevalDate } from '@/state/reminders';
import { useLoad, useSettings } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';
import { useSync } from '@/sync/provider';

export default function Home() {
  const db = useSQLiteContext();
  const { settings, update } = useSettings();
  const sync = useSync();
  const { data } = useLoad(async () => {
    const [active, routines, history, nextId, prefs, ms, photos, week] = await Promise.all([
      getActiveWorkout(db),
      listRoutines(db),
      listHistory(db, 1),
      nextRoutineId(db),
      getRestPrefs(db),
      listMeasurements(db),
      listPhotoSessions(db),
      weekGoalStatus(db, settings?.weeklyGoal ?? 3),
    ]);
    const fromCoach = await newAssignedRoutines(db);
    const next = nextId ? await getRoutine(db, nextId) : null;
    const lastCheck = [ms.at(-1)?.measuredAt, photos.at(-1)?.takenAt].filter(Boolean).sort().at(-1) ?? null;
    return { active, routines, last: history[0] ?? null, next, prefs, lastCheck, week, fromCoach };
  }, [db, settings?.weeklyGoal]);

  async function start(routineId: string | null) {
    await startWorkout(db, routineId);
    router.push('/entreno');
  }

  if (!data || !settings) return <TabScreen title="Entrenar">{null}</TabScreen>;
  const { active, routines, last, next, prefs, lastCheck, week, fromCoach } = data;

  const minutes = (r: NonNullable<typeof next>) =>
    estimateMinutes(
      r.exercises.map((re) => ({
        sets: re.sets,
        restSeconds: resolveRest({
          routineRest: re.restSeconds,
          exercisePref: prefs[re.exerciseId],
          kind: getExercise(re.exerciseId)?.kind ?? 'comp',
          experience: settings.experience,
        }),
      })),
    );
  const reevalDue = last && (!lastCheck || nextReevalDate(new Date(lastCheck), settings.reevalWeeks).getTime() <= Date.now());

  return (
    <TabScreen title="Entrenar">
      {active ? (
        <Card tone="brasa" style={{ margin: spacing[4] }}>
          <View style={{ gap: 2 }}>
            <Txt variant="label" style={{ color: colors.brasa }}>
              En curso
            </Txt>
            <Txt variant="subtitulo">{active.name}</Txt>
            <Txt variant="caption" style={{ color: colors.ink }}>
              Empezaste hace {formatDuration((Date.now() - new Date(active.startedAt).getTime()) / 60000)}
            </Txt>
          </View>
          <Button title="Seguir entrenando" variant="primary" icon="play" onPress={() => router.push('/entreno')} />
        </Card>
      ) : next ? (
        // Pareto + efecto por defecto: lo que harás el 80 % de las veces, a un toque.
        <Card style={{ margin: spacing[4] }}>
          <Txt variant="label">Te toca hoy</Txt>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="titulo">{next.name}</Txt>
              <Txt variant="caption">
                {next.exercises.length} ejercicios · ≈{formatDuration(minutes(next))}
              </Txt>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {next.exercises.slice(0, 3).map((e, k) => (
                <View key={e.id} style={{ marginLeft: k ? -14 : 0, borderWidth: 2, borderColor: colors.yunque, borderRadius: radius.md + 2 }}>
                  <ExerciseThumb id={e.exerciseId} size={40} />
                </View>
              ))}
            </View>
          </View>
          <Button title={`Empezar ${next.name}`} variant="primary" icon="play" onPress={() => start(next.id)} />
        </Card>
      ) : null}

      {last ? (
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <WeekGoal status={week} />
        </Card>
      ) : null}

      {/* Rutina nueva del entrenador: se ve sin tener que buscarla (reconocer en vez de recordar) */}
      {!active && fromCoach.length ? (
        <Card tone="oro" style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <Txt variant="label" style={{ color: colors.ink }}>
            {fromCoach.length === 1 ? 'Rutina nueva de tu entrenador' : `${fromCoach.length} rutinas nuevas de tu entrenador`}
          </Txt>
          {fromCoach.map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{r.name}</Txt>
                <Txt variant="caption" style={{ color: colors.ink }}>De {r.by}</Txt>
              </View>
              <Button title="Ver" onPress={() => router.push({ pathname: '/rutina/[id]', params: { id: r.id } })} />
            </View>
          ))}
        </Card>
      ) : null}

      {sync.enabled && !sync.session && last && !active && !settings.tipsSeen.includes('cuenta-nube') ? (
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <Txt variant="bodyStrong">Tu progreso solo está en este celular</Txt>
          <Txt variant="caption" style={{ color: colors.ink }}>
            Crea una cuenta y queda guardado en la nube: si lo pierdes o lo cambias, no pierdes nada.
          </Txt>
          <View style={{ flexDirection: 'row', gap: spacing[2] }}>
            <Button title="Crear cuenta" variant="primary" onPress={() => router.push('/cuenta')} style={{ flex: 1 }} />
            <Button title="Ahora no" variant="ghost" onPress={() => update('tips_seen', JSON.stringify([...settings.tipsSeen, 'cuenta-nube']))} />
          </View>
        </Card>
      ) : null}

      {reevalDue && !active ? (
        <Tip id={`reeval-${lastCheck ?? 'primera'}`}>
          {lastCheck
            ? `Ya pasaron ${settings.reevalWeeks} semanas desde tus últimas medidas. Ve a Progreso → Registrar.`
            : 'Registra tu peso, medidas y fotos de hoy (en Progreso). En 3 meses vas a querer compararlas.'}
        </Tip>
      ) : null}

      {routines.length === 0 ? (
        <Empty title="Aún no tienes rutinas" detail="Arma la tuya o empieza con una plantilla: Full Body, Torso/Pierna o Empuje/Jalón/Pierna.">
          <Button title="Ver rutinas" variant="primary" onPress={() => router.push('/rutinas')} />
          <Button title="Entreno libre" onPress={() => start(null)} disabled={!!active} />
        </Empty>
      ) : (
        <>
          <SectionLabel>{active ? 'Tus rutinas' : 'U otra rutina'}</SectionLabel>
          {routines
            .filter((r) => r.id !== next?.id || active)
            .map((r, i) => (
              <View key={r.id}>
                {i > 0 ? <Divider /> : null}
                <Row onPress={() => router.push({ pathname: '/rutina/[id]', params: { id: r.id } })} accessibilityLabel={`Rutina ${r.name}`}>
                  <View style={{ flexDirection: 'row' }}>
                    {r.exerciseIds.slice(0, 3).map((id, k) => (
                      <View key={id + k} style={{ marginLeft: k ? -16 : 0, borderWidth: 2, borderColor: colors.carbon, borderRadius: radius.md + 2 }}>
                        <ExerciseThumb id={id} size={40} />
                      </View>
                    ))}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">{r.name}</Txt>
                    <Txt variant="caption">{r.exerciseCount} ejercicios</Txt>
                  </View>
                  <Button
                    title="Empezar"
                    disabled={!!active || r.exerciseCount === 0}
                    onPress={() => start(r.id)}
                    style={{ minHeight: 40 }}
                  />
                </Row>
              </View>
            ))}
          <View style={{ padding: spacing[4] }}>
            <Button title="Entreno libre" variant="ghost" icon="plus" onPress={() => start(null)} disabled={!!active} style={{ alignSelf: 'flex-start' }} />
          </View>
        </>
      )}

      {last ? (
        <>
          <SectionLabel>Último entreno</SectionLabel>
          <Row onPress={() => router.push({ pathname: '/sesion/[id]', params: { id: last.id } })}>
            <View style={{ flex: 1 }}>
              <Txt variant="bodyStrong">{last.name}</Txt>
              <Txt variant="caption">
                {new Date(last.startedAt).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })} · {last.sets} {last.sets === 1 ? 'serie' : 'series'}
              </Txt>
            </View>
          </Row>
        </>
      ) : null}
    </TabScreen>
  );
}
