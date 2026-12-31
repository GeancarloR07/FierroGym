import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { BodyMap } from '@/components/body-map';
import { Txt } from '@/components/ui';
import { weekMuscles } from '@/db/progress';
import { useLoad } from '@/state/settings';
import { colors, column, spacing } from '@/theme';

/** Qué músculos llevas esta semana: cuantas más series, más encendido. */
export default function Musculos() {
  const db = useSQLiteContext();
  const { data: week } = useLoad(() => weekMuscles(db), [db]);
  if (!week) return null;
  return (
    <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4], paddingBottom: spacing[8] * 2 }}>
      <Txt style={{ color: colors.inkMuted }}>
        {week.workouts === 0
          ? 'Todavía no entrenas esta semana. Al terminar un entreno, aquí se encienden los músculos que trabajaste.'
          : `${week.workouts} ${week.workouts === 1 ? 'entreno' : 'entrenos'} desde el lunes. Mientras más encendido, más series.`}
      </Txt>
      <View>
        <BodyMap byTarget={week.sets} />
      </View>
    </ScrollView>
  );
}
