import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { CardioPicker } from '@/components/cardio-picker';
import { Button, Card, Divider, Empty, ExerciseThumb, Row, SectionLabel, Txt } from '@/components/ui';
import { WeekBars } from '@/components/week-bars';
import { cardioSessions } from '@/db/progress';
import { exerciseName, startCardio } from '@/db/repo';
import { cardioMinutes, minutesByWeek } from '@/lib/cardio';
import { startOfWeek } from '@/lib/progression';
import { useLoad } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

/** Cuánto cardio llevas: esta semana en grande, las últimas 4 y las sesiones. */
export default function Cardio() {
  const db = useSQLiteContext();
  const [picking, setPicking] = useState(false);
  const { data } = useLoad(() => cardioSessions(db, 200), [db]);
  if (!data) return null;

  const picker = (
    <CardioPicker
      visible={picking}
      onClose={() => setPicking(false)}
      onPick={async (id) => {
        await startCardio(db, id);
        router.push('/entreno');
      }}
      onOther={() => router.push({ pathname: '/ejercicios', params: { cardio: '1' } })}
    />
  );
  if (!data.length) {
    return (
      <>
        <Empty title="Todavía no hay cardio" detail="Escoge la máquina, dale a Iniciar y la app cuenta el tiempo.">
          <Button title="Hacer cardio" variant="primary" icon="play" onPress={() => setPicking(true)} />
        </Empty>
        {picker}
      </>
    );
  }

  const monday = startOfWeek(new Date());
  const starts = [3, 2, 1, 0].map((k) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - k * 7));
  const totals = minutesByWeek(data, starts.map((d) => d.getTime()));

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing[8] * 2 }}>
      <Card style={{ margin: spacing[4], marginBottom: 0 }}>
        <View>
          <Txt variant="numero">{totals[3]} min</Txt>
          <Txt style={{ color: colors.inkMuted }}>de cardio esta semana</Txt>
        </View>
        <WeekBars weeks={starts.map((start, i) => ({ start, minutes: totals[i] }))} />
      </Card>
      <SectionLabel>Últimas veces</SectionLabel>
      <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
        {data.slice(0, 20).map((s, i) => (
          <View key={`${s.workoutId}-${s.exerciseId}-${i}`}>
            {i > 0 ? <Divider /> : null}
            <Row onPress={() => router.push({ pathname: '/sesion/[id]', params: { id: s.workoutId } })} accessibilityRole="button">
              <ExerciseThumb id={s.exerciseId} size={44} />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">{exerciseName(s.exerciseId)}</Txt>
                <Txt variant="caption">{new Date(s.date).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })}</Txt>
              </View>
              <Txt variant="bodyStrong">{cardioMinutes(s.seconds)} min</Txt>
            </Row>
          </View>
        ))}
      </View>
      {picker}
    </ScrollView>
  );
}
