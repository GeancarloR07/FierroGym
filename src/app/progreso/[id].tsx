import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { LineChart } from '@/components/line-chart';
import { Button, Card, Divider, Icon, SectionLabel, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { exerciseSessions } from '@/db/progress';
import { bestOf, recordsOf, stagnation } from '@/lib/progression';
import { formatNumber, formatWeight, fromKg } from '@/lib/units';
import { useLoad, useSettings } from '@/state/settings';
import { colors, column, spacing } from '@/theme';

export default function ProgresoEjercicio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const ex = getExercise(id);
  const { data: sessions } = useLoad(() => exerciseSessions(db, id), [db, id]);
  if (!sessions || !settings || !ex) return null;
  const unit = settings.unit;

  const points = sessions
    .map((s) => ({ s, b: bestOf(s.sets) }))
    .filter((x) => x.b)
    .map((x) => ({ t: new Date(x.s.date).getTime(), y: fromKg(x.b!.e1rm, unit) }));
  const records = recordsOf(sessions);
  const recordIds = new Set(records.map((r) => r.workoutId));
  const allBest = sessions.map((s) => bestOf(s.sets)).filter(Boolean).sort((a, b) => b!.e1rm - a!.e1rm)[0];
  const stall = stagnation(sessions, unit);

  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: spacing[8] * 2 }}>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
        <Txt variant="titulo">{ex.name}</Txt>
        <Txt variant="caption">
          {ex.target} · {ex.equipment}
        </Txt>
      </View>

      {sessions.length === 0 ? (
        <Txt style={{ padding: spacing[4], color: colors.inkMuted }}>Todavía no has registrado este ejercicio.</Txt>
      ) : (
        <>
          <View style={{ flexDirection: 'row', padding: spacing[4], gap: spacing[3] }}>
            <Stat label="Tu fuerza" value={allBest ? formatWeight(allBest.e1rm, unit) : '—'} />
            <Stat label="Mejor serie" value={allBest ? `${formatNumber(fromKg(allBest.weightKg, unit), 2)}×${allBest.reps}` : '—'} />
            <Stat label="Días" value={String(sessions.length)} />
          </View>

          {stall ? (
            <Card tone="brasa" style={{ marginHorizontal: spacing[4] }}>
              <Txt variant="bodyStrong">Baja a {formatWeight(stall.weightKg, unit)} una semana</Txt>
              <Txt variant="caption" style={{ color: colors.ink }}>
                {stall.text}. La próxima vez que lo entrenes, la app te lo propone.
              </Txt>
            </Card>
          ) : null}

          <SectionLabel>Tu fuerza, día a día</SectionLabel>
          <View style={{ paddingHorizontal: spacing[4] }}>
            <LineChart data={points} seriesLabel="Tu fuerza" formatY={(v) => `${formatNumber(v)} ${unit}`} />
            <Txt variant="caption" style={{ marginTop: spacing[2] }}>
              Es lo máximo que podrías levantar una vez, calculado con tu mejor serie del día. Así se comparan días con distintas repeticiones.
            </Txt>
          </View>

          {/* La tabla es la versión accesible de la gráfica */}
          <SectionLabel>Días que lo entrenaste</SectionLabel>
          {[...sessions].reverse().map((s, i) => {
            const b = bestOf(s.sets);
            const isRecord = recordIds.has(s.workoutId);
            return (
              <View key={s.workoutId}>
                {i > 0 ? <Divider /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingVertical: spacing[2], minHeight: 52 }}>
                  <View style={{ width: 52 }}>
                    <Txt variant="bodyStrong">{new Date(s.date).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}</Txt>
                  </View>
                  <Txt style={{ flex: 1 }} numberOfLines={2}>
                    {s.sets.map((x) => `${x.weightKg == null ? 'tu peso ' : formatNumber(fromKg(x.weightKg, unit), 2)}×${x.reps ?? '—'}`).join('  ')}
                  </Txt>
                  {isRecord ? <Icon name="trophy" color={colors.oro} size={18} /> : null}
                  <Txt variant="caption" style={{ width: 64, textAlign: 'right' }}>
                    {b ? formatWeight(b.e1rm, unit) : ''}
                  </Txt>
                </View>
              </View>
            );
          })}
        </>
      )}

      <View style={{ padding: spacing[4] }}>
        <Button title="Ver cómo se hace" variant="ghost" icon="info" onPress={() => router.push({ pathname: '/ejercicio/[id]', params: { id: ex.id } })} style={{ alignSelf: 'flex-start' }} />
      </View>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt variant="label">{label}</Txt>
      <Txt variant="subtitulo">{value}</Txt>
    </View>
  );
}
