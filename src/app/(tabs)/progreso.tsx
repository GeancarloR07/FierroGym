import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { View } from 'react-native';

import { BodyMap } from '@/components/body-map';
import { Sparkline } from '@/components/line-chart';
import { TabScreen } from '@/components/screen';
import { Button, Card, Divider, ExerciseThumb, Icon, Row, SectionLabel, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { allRecords, listMeasurements, listPhotoSessions, trainedExercises, weekMuscles } from '@/db/progress';
import { BODY_UNIT, formatWeight } from '@/lib/units';
import { nextReevalDate } from '@/state/reminders';
import { useLoad, useSettings } from '@/state/settings';
import { colors, spacing } from '@/theme';

const fmtDay = (iso: string | Date) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

export default function Progreso() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const { data } = useLoad(async () => {
    const [week, records, exercises, ms, photos] = await Promise.all([
      weekMuscles(db),
      allRecords(db),
      trainedExercises(db),
      listMeasurements(db),
      listPhotoSessions(db),
    ]);
    return { week, records, exercises, ms, photos };
  }, [db]);

  if (!data || !settings) return <TabScreen title="Progreso">{null}</TabScreen>;
  const { week, records, exercises, ms, photos } = data;
  const unit = settings.unit;
  const weights = ms.filter((m) => m.weightKg != null);
  const lastW = weights.at(-1);
  const prevW = weights.at(-2);
  const lastCheck = [ms.at(-1)?.measuredAt, photos.at(-1)?.takenAt].filter(Boolean).sort().at(-1);
  const next = lastCheck ? nextReevalDate(new Date(lastCheck), settings.reevalWeeks) : null;
  const due = !lastCheck || (next && next.getTime() <= Date.now());

  return (
    <TabScreen title="Progreso">
      {/* Posición serial: lo de esta semana primero, el detalle al final. */}
      <SectionLabel>Esta semana</SectionLabel>
      <Card style={{ marginHorizontal: spacing[4] }}>
        <Txt variant="bodyStrong">
          {week.workouts === 0 ? 'Todavía no entrenas esta semana' : `${week.workouts} ${week.workouts === 1 ? 'entreno' : 'entrenos'} desde el lunes`}
        </Txt>
        <BodyMap byTarget={week.sets} />
      </Card>

      <SectionLabel>Cuerpo</SectionLabel>
      <Card style={{ marginHorizontal: spacing[4] }} tone={due ? 'brasa' : 'yunque'}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt variant="label">Peso</Txt>
            <Txt variant="numero">{lastW ? formatWeight(lastW.weightKg, BODY_UNIT) : '—'}</Txt>
            <Txt variant="caption" style={{ color: due ? colors.ink : colors.inkMuted }}>
              {lastW && prevW
                ? `${diffText(lastW.weightKg! - prevW.weightKg!, BODY_UNIT)} desde el ${fmtDay(prevW.measuredAt)}`
                : lastW
                  ? `Medido el ${fmtDay(lastW.measuredAt)}`
                  : 'Registra tu punto de partida'}
            </Txt>
          </View>
          <Sparkline values={weights.slice(-10).map((m) => m.weightKg!)} width={88} height={36} />
        </View>
        <Txt variant="caption" style={{ color: colors.ink }}>
          {due
            ? lastCheck
              ? `Ya pasaron ${settings.reevalWeeks} semanas: toca medirte y tomarte fotos.`
              : 'Mide cintura, pecho, brazo y pierna y tómate 3 fotos. Toma 3 minutos.'
            : `Próxima medición: ${fmtDay(next!)}`}
        </Txt>
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          <Button title="Registrar" variant={due ? 'primary' : 'secondary'} icon="ruler" onPress={() => router.push('/cuerpo/registrar')} style={{ flex: 1 }} />
          <Button title="Fotos" icon="camera" onPress={() => router.push('/cuerpo/fotos')} style={{ flex: 1 }} />
        </View>
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          <Button title="Medidas" variant="ghost" icon="chart" onPress={() => router.push('/cuerpo')} />
          <Button title="Tus 3 meses" variant="ghost" onPress={() => router.push('/cuerpo/reporte')} />
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], paddingTop: spacing[4] }}>
        <Button title="Logros" icon="medal" onPress={() => router.push('/logros')} style={{ flex: 1 }} />
        <Button title="Tu mes" icon="share" onPress={() => router.push('/mes')} style={{ flex: 1 }} />
      </View>
      <View style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
        <Button title="Historial de entrenos" icon="calendar" onPress={() => router.push('/historial')} />
      </View>

      <SectionLabel>Récords recientes</SectionLabel>
      {records.length === 0 ? (
        <Txt variant="caption" style={{ paddingHorizontal: spacing[4] }}>
          Cuando superes tu mejor marca en un ejercicio, aparece aquí en oro.
        </Txt>
      ) : (
        records.slice(0, 5).map((r, i) => (
          <View key={`${r.exerciseId}-${r.workoutId}`}>
            {i > 0 ? <Divider /> : null}
            <Row onPress={() => router.push({ pathname: '/progreso/[id]', params: { id: r.exerciseId } })}>
              <Icon name="trophy" color={colors.oro} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong" numberOfLines={1}>
                  {getExercise(r.exerciseId)?.name ?? 'Ejercicio'}
                </Txt>
                <Txt variant="caption">
                  {formatWeight(r.weightKg, unit)} × {r.reps} · 1RM est. {formatWeight(r.e1rm, unit)} · {fmtDay(r.date)}
                </Txt>
              </View>
            </Row>
          </View>
        ))
      )}

      <SectionLabel>Tus ejercicios</SectionLabel>
      {exercises.length === 0 ? (
        <Txt variant="caption" style={{ paddingHorizontal: spacing[4] }}>
          Después de tu primer entreno vas a ver aquí cómo sube cada ejercicio.
        </Txt>
      ) : (
        exercises.map((e, i) => (
          <View key={e.exerciseId}>
            {i > 0 ? <Divider /> : null}
            <Row onPress={() => router.push({ pathname: '/progreso/[id]', params: { id: e.exerciseId } })}>
              <ExerciseThumb id={e.exerciseId} size={44} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong" numberOfLines={1}>
                  {getExercise(e.exerciseId)?.name ?? 'Ejercicio'}
                </Txt>
                <Txt variant="caption">
                  {e.best > 0 ? `1RM est. ${formatWeight(e.best, unit)} · ` : ''}
                  {e.sessions} {e.sessions === 1 ? 'sesión' : 'sesiones'}
                </Txt>
              </View>
              <Sparkline values={e.trend} />
            </Row>
          </View>
        ))
      )}
    </TabScreen>
  );
}

function diffText(deltaKg: number, unit: 'kg' | 'lb') {
  if (Math.abs(deltaKg) < 0.05) return 'Igual';
  return `${deltaKg > 0 ? '+' : '−'}${formatWeight(Math.abs(deltaKg), unit)}`;
}
