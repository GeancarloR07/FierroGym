import * as Haptics from 'expo-haptics';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Button, Card, ExerciseThumb, Icon, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { AchievementBadge } from '@/components/achievement';
import { allRecords, syncAchievements } from '@/db/progress';
import { ACHIEVEMENTS } from '@/lib/motivation';
import { getWorkout, listHistory } from '@/db/repo';
import { cardioMinutes, formatStopwatch } from '@/lib/cardio';
import { SET_TYPE_LABEL, volumeKg } from '@/lib/prefill';
import { formatDuration } from '@/lib/rest';
import { formatNumber, fromKg } from '@/lib/units';
import { useLoad, useSettings } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

export default function Sesion() {
  const { id, recien } = useLocalSearchParams<{ id: string; recien?: string }>();
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const { data } = useLoad(async () => {
    const [w, records, history] = await Promise.all([getWorkout(db, id), allRecords(db), listHistory(db, 200)]);
    if (!w) return null;
    const i = history.findIndex((h) => h.id === id);
    const previous = history.slice(i + 1).find((h) => h.name === w.workout.name) ?? null;
    return { ...w, records: records.filter((r) => r.workoutId === id), previous };
  }, [db, id]);
  // Logros nuevos: se revisan una sola vez al llegar desde el entreno.
  const [fresh, setFresh] = useState<string[]>([]);
  const goal = settings?.weeklyGoal;
  useEffect(() => {
    if (!recien || goal == null) return;
    syncAchievements(db, goal).then((k) => {
      setFresh(k);
      if (k.length) setTimeout(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}), 400);
    });
  }, [db, recien, goal]);

  if (!data || !settings) return null;
  const { workout, exercises, records, previous } = data;
  const unit = settings.unit;
  const allSets = exercises.flatMap((e) => e.sets);
  const minutes = workout.finishedAt ? (new Date(workout.finishedAt).getTime() - new Date(workout.startedAt).getTime()) / 60000 : 0;
  const vol = fromKg(volumeKg(allSets), unit);
  const lifts = allSets.filter((s) => s.type !== 'warmup' && s.durationS == null).length;
  const cardioS = allSets.reduce((t, s) => t + (s.durationS ?? 0), 0);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing[8] * 2 }}>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
        {recien ? (
          <Txt variant="label" style={{ color: colors.brasa }}>
            Entreno guardado
          </Txt>
        ) : null}
        <Txt variant="titulo">{workout.name}</Txt>
        <Txt variant="caption">
          {new Date(workout.startedAt).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}
        </Txt>
      </View>

      {/* Regla del pico y el final: el entreno cierra mostrando lo mejor que hiciste. */}
      {records.length ? (
        <Card tone="oro" style={{ margin: spacing[4], marginBottom: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
            <Icon name="trophy" color={colors.oro} />
            <Txt variant="subtitulo">
              {records.length === 1 ? 'Rompiste 1 récord' : `Rompiste ${records.length} récords`}
            </Txt>
          </View>
          {records.map((r) => (
            <Txt key={r.exerciseId}>
              {getExercise(r.exerciseId)?.name}: {formatNumber(fromKg(r.weightKg, unit), 2)} {unit} × {r.reps}
            </Txt>
          ))}
        </Card>
      ) : null}
      {fresh.length ? (
        <Card tone="oro" style={{ margin: spacing[4], marginBottom: 0, gap: 0 }}>
          <Txt variant="label" style={{ color: colors.oro, marginBottom: spacing[1] }}>
            {fresh.length === 1 ? 'Logro desbloqueado' : `${fresh.length} logros desbloqueados`}
          </Txt>
          {fresh.map((k, i) => {
            const a = ACHIEVEMENTS.find((x) => x.key === k);
            return a ? <AchievementBadge key={k} a={a} unlockedAt={new Date().toISOString()} animate delay={i * 150} /> : null;
          })}
          <Button title="Ver todos los logros" variant="ghost" onPress={() => router.push('/logros')} style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}
      {previous && previous.volumeKg > 0 && volumeKg(allSets) > previous.volumeKg ? (
        <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingTop: spacing[3] }}>
          {compare(volumeKg(allSets), previous.volumeKg)} que tu último {workout.name} (
          {new Date(previous.startedAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}).
        </Txt>
      ) : null}

      <View style={styles.stats}>
        <Stat label="Duración" value={formatDuration(minutes)} />
        {lifts || !cardioS ? <Stat label="Series" value={String(lifts)} /> : null}
        {cardioS ? <Stat label="Cardio" value={`${cardioMinutes(cardioS)} min`} /> : null}
        {lifts || !cardioS ? <Stat label={`Peso total (${unit})`} value={formatNumber(Math.round(vol))} /> : null}
      </View>

      {exercises.map((we) => {
        const ex = getExercise(we.exerciseId);
        let n = 0;
        return (
          <View key={we.id} style={styles.block}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
              <ExerciseThumb id={we.exerciseId} size={40} />
              <Txt variant="bodyStrong" style={{ flex: 1 }}>
                {ex?.name ?? 'Ejercicio'}
              </Txt>
            </View>
            {we.sets.map((s) => {
              if (s.durationS != null) {
                return (
                  <View key={s.id} style={styles.setRow}>
                    <Txt variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{formatStopwatch(s.durationS)}</Txt>
                    <Txt variant="caption">{s.durationS >= 3600 ? 'horas' : 'minutos'}</Txt>
                  </View>
                );
              }
              if (s.type !== 'warmup') n += 1;
              return (
                <View key={s.id} style={styles.setRow}>
                  <Txt variant="caption" style={{ width: 28 }}>
                    {s.type === 'warmup' ? SET_TYPE_LABEL.warmup.short : n}
                  </Txt>
                  <Txt variant="bodyStrong" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>
                    {s.weightKg == null ? 'Peso corporal' : `${formatNumber(fromKg(s.weightKg, unit), 2)} ${unit}`} × {s.reps ?? '—'}
                    {s.rir != null ? `  ·  te salían ${s.rir} más` : ''}
                  </Txt>
                  {s.type !== 'normal' && s.type !== 'warmup' ? <Badge label={SET_TYPE_LABEL[s.type].long} /> : null}
                </View>
              );
            })}
          </View>
        );
      })}
    </ScrollView>
  );
}

function compare(now: number, before: number) {
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return 'Moviste el mismo peso';
  return pct > 0 ? `Moviste ${pct} % más peso` : `Moviste ${Math.abs(pct)} % menos peso`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt variant="label">{label}</Txt>
      <Txt variant="subtitulo">{value}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: {
    flexDirection: 'row',
    margin: spacing[4],
    padding: spacing[4],
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    gap: spacing[3],
  },
  block: {
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    gap: spacing[1],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.acero,
  },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 28, paddingLeft: 52 },
});
