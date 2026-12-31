import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { CardioPicker } from '@/components/cardio-picker';
import { TabScreen } from '@/components/screen';
import { Tip } from '@/components/tip';
import { WeekGoal } from '@/components/week-goal';
import { Badge, Button, Card, Divider, ExerciseThumb, Icon, Row, SectionLabel, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { listMeasurements, listPhotoSessions, nextRoutineId, weekGoalStatus } from '@/db/progress';
import { getActiveWorkout, getRestPrefs, getRoutine, listHistory, listRoutines, newAssignedRoutines, startCardio, startWorkout } from '@/db/repo';
import { estimateMinutes } from '@/lib/progression';
import { formatDuration, resolveRest } from '@/lib/rest';
import { nextReevalDate } from '@/state/reminders';
import { useLoad, useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors, radius, spacing } from '@/theme';

/**
 * Una sola pregunta por visita: ¿qué hago hoy? La respuesta va grande con su botón;
 * lo demás (la semana, otras rutinas) queda debajo y en voz baja.
 */
export default function Home() {
  const db = useSQLiteContext();
  const { settings, update } = useSettings();
  const sync = useSync();
  const [pickingCardio, setPickingCardio] = useState(false);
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
        cardio: getExercise(re.exerciseId)?.kind === 'cardio',
        cardioMin: re.cardioMin,
        restSeconds: resolveRest({
          routineRest: re.restSeconds,
          exercisePref: prefs[re.exerciseId],
          kind: getExercise(re.exerciseId)?.kind ?? 'comp',
          experience: settings.experience,
        }),
      })),
    );
  const reevalDue = last && (!lastCheck || nextReevalDate(new Date(lastCheck), settings.reevalWeeks).getTime() <= Date.now());
  const firstName = sync.displayName.trim().split(/\s+/)[0];
  const others = routines.filter((r) => active || r.id !== next?.id);

  return (
    <TabScreen title={active ? 'Vas en un entreno' : next ? 'Hoy te toca' : 'Tu primer entreno'} eyebrow={firstName ? `Hola, ${firstName}` : undefined}>
      {active ? (
        <Card tone="brasa" style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <View style={{ gap: 2 }}>
            <Txt variant="titulo">{active.name}</Txt>
            <Txt variant="caption" style={{ color: colors.ink }}>
              Empezaste hace {formatDuration((Date.now() - new Date(active.startedAt).getTime()) / 60000)}
            </Txt>
          </View>
          <Button title="Seguir entrenando" variant="primary" icon="play" onPress={() => router.push('/entreno')} />
        </Card>
      ) : next ? (
        // Pareto + efecto por defecto: lo que harás el 80 % de las veces, a un toque.
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <View style={{ gap: 2 }}>
            <Txt variant="numero">{next.name.toUpperCase()}</Txt>
            <Txt style={{ color: colors.inkMuted }}>
              {next.exercises.length} {next.exercises.length === 1 ? 'ejercicio' : 'ejercicios'} · unos {formatDuration(minutes(next))}
            </Txt>
          </View>
          <View style={{ flexDirection: 'row', gap: spacing[2] }}>
            {next.exercises.slice(0, 5).map((e) => (
              <ExerciseThumb key={e.id} id={e.exerciseId} size={44} />
            ))}
          </View>
          <Button title="Empezar" variant="primary" icon="play" onPress={() => start(next.id)} accessibilityLabel={`Empezar ${next.name}`} />
          <Button title="Ver o cambiar ejercicios" variant="ghost" onPress={() => router.push({ pathname: '/rutina/[id]', params: { id: next.id } })} />
        </Card>
      ) : (
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <Txt>Escoge una rutina lista o arma la tuya. Después, la app te dice qué te toca cada día.</Txt>
          <Button title="Elegir mi rutina" variant="primary" icon="plus" onPress={() => router.push('/nueva-rutina')} />
          <Button title="Entrenar sin rutina" variant="ghost" onPress={() => start(null)} />
          <Button title="Solo cardio" variant="ghost" onPress={() => setPickingCardio(true)} />
        </Card>
      )}

      {/* Rutina nueva del entrenador: se ve sin tener que buscarla (reconocer en vez de recordar) */}
      {!active && fromCoach.length ? (
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <Txt variant="label">{fromCoach.length === 1 ? 'Tu entrenador te mandó una rutina' : 'Tu entrenador te mandó rutinas'}</Txt>
          {fromCoach.map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{r.name}</Txt>
                <Txt variant="caption">De {r.by}</Txt>
              </View>
              <Button title="Ver" style={{ backgroundColor: colors.acero }} onPress={() => router.push({ pathname: '/rutina/[id]', params: { id: r.id } })} />
            </View>
          ))}
        </Card>
      ) : null}

      {last ? (
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <WeekGoal status={week} />
        </Card>
      ) : null}

      {sync.enabled && !sync.session && last && !active && !settings.tipsSeen.includes('cuenta-nube') ? (
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[2] }}>
          <Txt variant="bodyStrong">Tu progreso solo está en este celular</Txt>
          <Txt variant="caption" style={{ color: colors.ink }}>
            Crea una cuenta y queda guardado en la nube: si lo pierdes o lo cambias, no pierdes nada.
          </Txt>
          <View style={{ flexDirection: 'row', gap: spacing[2] }}>
            <Button title="Crear cuenta" style={{ flex: 1, backgroundColor: colors.acero }} onPress={() => router.push('/cuenta')} />
            <Button title="Ahora no" variant="ghost" onPress={() => update('tips_seen', JSON.stringify([...settings.tipsSeen, 'cuenta-nube']))} />
          </View>
        </Card>
      ) : null}

      {reevalDue && !active ? (
        <Tip id={`reeval-${lastCheck ?? 'primera'}`}>
          {lastCheck
            ? `Ya pasaron ${settings.reevalWeeks} semanas desde tus últimas medidas. Regístralas en Progreso.`
            : 'Registra tu peso, medidas y fotos de hoy en Progreso. En 3 meses vas a querer compararlas.'}
        </Tip>
      ) : null}

      {routines.length ? (
        <>
          <SectionLabel>{active ? 'Tus rutinas' : others.length ? '¿Prefieres otra?' : 'Tus rutinas'}</SectionLabel>
          <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
            {others.map((r) => (
              <View key={r.id}>
                <Row onPress={() => router.push({ pathname: '/rutina/[id]', params: { id: r.id } })} accessibilityLabel={`Rutina ${r.name}`}>
                  <ExerciseThumb id={r.exerciseIds[0] ?? ''} size={44} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">{r.name}</Txt>
                    <Txt variant="caption">
                      {r.exerciseCount === 0 ? 'Sin ejercicios' : `${r.exerciseCount} ${r.exerciseCount === 1 ? 'ejercicio' : 'ejercicios'}`}
                    </Txt>
                  </View>
                  {r.assignedByName ? <Badge label={`De ${r.assignedByName.split(/\s+/)[0]}`} /> : null}
                  <Icon name="right" color={colors.inkMuted} />
                </Row>
                <Divider />
              </View>
            ))}
            <Row onPress={() => router.push('/nueva-rutina')} accessibilityRole="button" accessibilityLabel="Nueva rutina">
              <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.acero, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="plus" />
              </View>
              <Txt variant="bodyStrong" style={{ flex: 1 }}>Nueva rutina</Txt>
            </Row>
            {!active ? (
              <>
                <Divider />
                <Row onPress={() => start(null)} accessibilityRole="button" accessibilityLabel="Entrenar sin rutina">
                  <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.acero, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="play" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">Entrenar sin rutina</Txt>
                    <Txt variant="caption">Vas agregando los ejercicios sobre la marcha</Txt>
                  </View>
                </Row>
                <Divider />
                <Row onPress={() => setPickingCardio(true)} accessibilityRole="button" accessibilityLabel="Solo cardio">
                  <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.acero, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="timer" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">Solo cardio</Txt>
                    <Txt variant="caption">Escoges la máquina y la app cuenta el tiempo</Txt>
                  </View>
                </Row>
              </>
            ) : null}
          </View>
        </>
      ) : null}
      <CardioPicker
        visible={pickingCardio}
        onClose={() => setPickingCardio(false)}
        onPick={async (id) => {
          await startCardio(db, id);
          router.push('/entreno');
        }}
        onOther={() => router.push({ pathname: '/ejercicios', params: { cardio: '1' } })}
      />
    </TabScreen>
  );
}
