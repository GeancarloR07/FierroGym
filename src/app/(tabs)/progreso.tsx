import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import { LineChart } from '@/components/line-chart';
import { TabScreen } from '@/components/screen';
import { afterClose, Sheet } from '@/components/sheet';
import { Button, Card, Divider, ExerciseThumb, Icon, LinkRow, Row, SectionLabel, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { allRecords, listMeasurements, listPhotoSessions, trainedExercises, weekCardio, weekMuscles } from '@/db/progress';
import { useCatalogVersion } from '@/gym/version';
import { cardioMinutes } from '@/lib/cardio';
import { gainOf } from '@/lib/progression';
import { BODY_UNIT, formatNumber, formatWeight, fromKg } from '@/lib/units';
import { nextReevalDate } from '@/state/reminders';
import { useLoad, useSettings } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

const fmtDay = (iso: string | Date) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

/** Una pregunta: ¿estoy subiendo? La respuesta en grande con un ejercicio; lo demás, en "Ver más". */
export default function Progreso() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const v = useCatalogVersion();
  const [picked, setPickedId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const { data } = useLoad(async () => {
    const [week, records, exercises, ms, photos, cardio] = await Promise.all([
      weekMuscles(db),
      allRecords(db),
      trainedExercises(db),
      listMeasurements(db),
      listPhotoSessions(db),
      weekCardio(db),
    ]);
    return { week, records, exercises, ms, photos, cardio };
  }, [db]);

  if (!data || !settings) return <TabScreen title="Progreso">{null}</TabScreen>;
  const { week, records, exercises, ms, photos, cardio } = data;
  const unit = settings.unit;
  const lastW = ms.filter((m) => m.weightKg != null).at(-1);
  const lastCheck = [ms.at(-1)?.measuredAt, photos.at(-1)?.takenAt].filter(Boolean).sort().at(-1);
  const due = !lastCheck || nextReevalDate(new Date(lastCheck), settings.reevalWeeks).getTime() <= Date.now();

  // De entrada, el ejercicio con más historia entre los que entrenas ahora.
  const withTrend = exercises.filter((e) => e.points.length > 0);
  const main = withTrend.find((e) => e.exerciseId === picked) ?? withTrend.slice(0, 6).sort((a, b) => b.points.length - a.points.length)[0] ?? null;
  const name = (id: string) => getExercise(id, v)?.name ?? 'Ejercicio';
  const gain = main ? gainOf(main.points) : null;
  const delta = gain ? Math.round(fromKg(gain.deltaKg, unit) * 10) / 10 : 0;
  const record = records[0];

  return (
    <TabScreen title="Progreso">
      {main ? (
        <Card style={{ marginHorizontal: spacing[4] }}>
          <Row onPress={withTrend.length > 1 ? () => setChoosing(true) : undefined} accessibilityRole="button" accessibilityLabel={`${name(main.exerciseId)}. Toca para ver otro ejercicio`} style={{ paddingHorizontal: 0, paddingVertical: 0, minHeight: 48 }}>
            <ExerciseThumb id={main.exerciseId} size={44} />
            <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={2}>{name(main.exerciseId)}</Txt>
            {withTrend.length > 1 ? <Icon name="down" color={colors.inkMuted} /> : null}
          </Row>
          <View>
            <Txt variant="numero">{gain ? (delta === 0 ? 'Igual' : `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta))} ${unit}`) : formatWeight(main.points.at(-1)!.kg, unit)}</Txt>
            <Txt style={{ color: colors.inkMuted }}>
              {gain ? `en ${gain.weeks} ${gain.weeks === 1 ? 'semana' : 'semanas'}` : 'Tu punto de partida. Entrénalo otra vez y aquí ves cuánto subes.'}
            </Txt>
          </View>
          {main.points.length > 1 ? (
            <LineChart data={main.points.map((p) => ({ t: new Date(p.date).getTime(), y: fromKg(p.kg, unit) }))} seriesLabel="Tu fuerza" formatY={(y) => `${formatNumber(y)} ${unit}`} height={160} />
          ) : null}
          <Txt variant="caption">Lo máximo que podrías levantar una vez, calculado con tu mejor serie de cada día.</Txt>
          <Button title="Ver todos los días" variant="ghost" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => router.push({ pathname: '/progreso/[id]', params: { id: main.exerciseId } })} />
        </Card>
      ) : (
        <Card style={{ marginHorizontal: spacing[4] }}>
          <Txt variant="subtitulo">Aquí vas a ver cómo subes</Txt>
          <Txt style={{ color: colors.inkMuted }}>Haz tu primer entreno y mira crecer cada ejercicio semana a semana.</Txt>
          <Button title="Ir a entrenar" variant="primary" onPress={() => router.navigate('/')} />
        </Card>
      )}

      {record ? (
        <Card tone="oro" style={{ marginHorizontal: spacing[4], marginTop: spacing[2] }}>
          <Row onPress={() => router.push({ pathname: '/progreso/[id]', params: { id: record.exerciseId } })} accessibilityRole="button" style={{ paddingHorizontal: 0, paddingVertical: 0, minHeight: 48 }}>
            <Icon name="trophy" color={colors.oro} />
            <View style={{ flex: 1 }}>
              <Txt variant="caption" style={{ color: colors.ink }}>Tu último récord · {fmtDay(record.date)}</Txt>
              <Txt variant="bodyStrong">{name(record.exerciseId)}: {formatWeight(record.weightKg, unit)} × {record.reps}</Txt>
            </View>
          </Row>
        </Card>
      ) : null}

      <SectionLabel>Ver más</SectionLabel>
      <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
        <LinkRow
          icon="dumbbell"
          title="Músculos de la semana"
          detail={week.workouts === 0 ? 'Todavía no entrenas esta semana' : `${week.workouts} ${week.workouts === 1 ? 'entreno' : 'entrenos'} desde el lunes`}
          onPress={() => router.push('/musculos')}
        />
        <Divider />
        <LinkRow icon="timer" title={cardio ? `Cardio esta semana: ${cardioMinutes(cardio)} min` : 'Cardio'} detail={cardio ? undefined : 'Todavía no haces esta semana'} onPress={() => router.push('/cardio')} />
        <Divider />
        <LinkRow
          icon="scale"
          title="Peso y medidas"
          detail={[lastW ? formatWeight(lastW.weightKg, BODY_UNIT) : null, due ? (lastCheck ? 'toca medirte otra vez' : 'registra tu punto de partida') : `última vez el ${fmtDay(lastCheck!)}`].filter(Boolean).join(' · ')}
          onPress={() => router.push('/cuerpo')}
        />
        <Divider />
        <LinkRow icon="camera" title="Fotos de progreso" detail={photos.length ? `${photos.length} ${photos.length === 1 ? 'sesión' : 'sesiones'}` : 'Solo las ves tú'} onPress={() => router.push('/cuerpo/fotos')} />
        <Divider />
        <LinkRow icon="history" title="Entrenos anteriores" onPress={() => router.push('/historial')} />
        <Divider />
        <LinkRow icon="medal" title="Logros" onPress={() => router.push('/logros')} />
        <Divider />
        <LinkRow icon="share" title="Tu mes para compartir" onPress={() => router.push('/mes')} />
        <Divider />
        <LinkRow icon="calendar" title="Tus últimos 3 meses" onPress={() => router.push('/cuerpo/reporte')} />
      </View>

      <Sheet visible={choosing} onClose={() => setChoosing(false)} title="¿Qué ejercicio?">
        {withTrend.map((e, i) => (
          <View key={e.exerciseId}>
            {i > 0 ? <Divider /> : null}
            <Row
              onPress={() => {
                setChoosing(false);
                afterClose(() => setPickedId(e.exerciseId));
              }}
              accessibilityRole="button">
              <ExerciseThumb id={e.exerciseId} size={44} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{name(e.exerciseId)}</Txt>
                <Txt variant="caption">{e.sessions} {e.sessions === 1 ? 'día' : 'días'} · último el {fmtDay(e.lastDate)}</Txt>
              </View>
              {e.exerciseId === main?.exerciseId ? <Icon name="check" color={colors.brasa} /> : null}
            </Row>
          </View>
        ))}
      </Sheet>
    </TabScreen>
  );
}
