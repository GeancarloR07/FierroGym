import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { Divider, Empty, Row, SectionLabel, Txt } from '@/components/ui';
import { listHistory, type HistoryItem } from '@/db/repo';
import { sessionLine } from '@/lib/cardio';
import { formatDuration } from '@/lib/rest';
import { formatNumber, fromKg } from '@/lib/units';
import { useLoad, useSettings } from '@/state/settings';

export default function Historial() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const { data } = useLoad(() => listHistory(db), [db]);

  if (!data || !settings) return null;
  if (data.length === 0) {
    return <Empty title="Aún no hay entrenos" detail="Cuando termines tu primer entreno, aparece aquí con sus series y el peso que moviste." />;
  }

  // Agrupa por mes: "noviembre de 2026".
  const groups = new Map<string, HistoryItem[]>();
  for (const w of data) {
    const key = new Date(w.startedAt).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 64 }}>
      {[...groups.entries()].map(([month, items]) => (
        <View key={month}>
          <SectionLabel>{month}</SectionLabel>
          {items.map((w, i) => {
            const d = new Date(w.startedAt);
            const minutes = (new Date(w.finishedAt).getTime() - d.getTime()) / 60000;
            return (
              <View key={w.id}>
                {i > 0 ? <Divider /> : null}
                <Row onPress={() => router.push({ pathname: '/sesion/[id]', params: { id: w.id } })}>
                  <View style={{ width: 44, alignItems: 'center' }}>
                    <Txt variant="subtitulo">{d.getDate()}</Txt>
                    <Txt variant="caption">{d.toLocaleDateString('es-CO', { weekday: 'short' })}</Txt>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">{w.name}</Txt>
                    <Txt variant="caption">
                      {[formatDuration(minutes), sessionLine(w.sets, w.cardioS), w.volumeKg ? `${formatNumber(Math.round(fromKg(w.volumeKg, settings.unit)))} ${settings.unit}` : null].filter(Boolean).join(' · ')}
                    </Txt>
                  </View>
                </Row>
              </View>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}
