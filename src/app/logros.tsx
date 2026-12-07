import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { AchievementBadge } from '@/components/achievement';
import { Divider, SectionLabel, Txt } from '@/components/ui';
import { motivationStats, syncAchievements, unlockedAchievements } from '@/db/progress';
import { ACHIEVEMENTS, progressOf } from '@/lib/motivation';
import { useLoad, useSettings } from '@/state/settings';
import { spacing } from '@/theme';

export default function Logros() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const goal = settings?.weeklyGoal ?? 3;
  const { data } = useLoad(async () => {
    await syncAchievements(db, goal);
    const [stats, unlocked] = await Promise.all([motivationStats(db, goal), unlockedAchievements(db)]);
    return { stats, unlocked };
  }, [db, goal]);
  if (!data) return null;
  const { stats, unlocked } = data;
  const done = ACHIEVEMENTS.filter((a) => unlocked[a.key]);
  // Los que están cerca primero: un empujón para el siguiente.
  const pending = ACHIEVEMENTS.filter((a) => !unlocked[a.key]).sort((x, y) => progressOf(y, stats) - progressOf(x, stats));

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing[8] * 2 }}>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
        <Txt variant="titulo">Logros</Txt>
        <Txt variant="caption">
          {done.length} de {ACHIEVEMENTS.length} desbloqueados
        </Txt>
      </View>
      {done.length ? (
        <>
          <SectionLabel>Desbloqueados</SectionLabel>
          {[...done].sort((x, y) => (unlocked[y.key] > unlocked[x.key] ? 1 : -1)).map((a, i) => (
            <View key={a.key} style={{ paddingHorizontal: spacing[4] }}>
              {i > 0 ? <Divider /> : null}
              <AchievementBadge a={a} unlockedAt={unlocked[a.key]} />
            </View>
          ))}
        </>
      ) : null}
      <SectionLabel>Por desbloquear</SectionLabel>
      {pending.map((a, i) => (
        <View key={a.key} style={{ paddingHorizontal: spacing[4] }}>
          {i > 0 ? <Divider /> : null}
          <AchievementBadge a={a} progress={progressOf(a, stats)} />
        </View>
      ))}
    </ScrollView>
  );
}
