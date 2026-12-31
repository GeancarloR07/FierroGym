import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { BeforeAfter } from '@/components/before-after';
import { Button, Card, Icon, SectionLabel, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { MEASURES, report } from '@/db/progress';
import { photoUri } from '@/lib/photos';
import { BODY_UNIT, formatNumber, formatWeight, fromKg } from '@/lib/units';
import { useLoad, useSettings } from '@/state/settings';
import { colors, spacing } from '@/theme';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

/** Tus 3 meses: el resumen para mirar atrás (y para mostrarle al entrenador). */
export default function Reporte() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const { data: r } = useLoad(() => report(db, 90), [db]);
  if (!r || !settings) return null;
  const unit = settings.unit;
  const { first, last } = r;
  const dW = first?.weightKg != null && last?.weightKg != null ? last.weightKg - first.weightKg : null;
  const changes = MEASURES.map((m) => ({ ...m, a: first?.[m.key] ?? null, b: last?.[m.key] ?? null })).filter((x) => x.a != null && x.b != null);
  const bestRecords = [...r.records].sort((a, b) => b.e1rm - a.e1rm).slice(0, 5);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing[8] * 2 }}>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[1] }}>
        <Txt variant="titulo">Tus 3 meses</Txt>
        <Txt variant="caption">
          {fmt(r.from)} – {fmt(r.to)}
        </Txt>
      </View>

      <View style={{ flexDirection: 'row', padding: spacing[4], gap: spacing[3] }}>
        <Stat label="Entrenos" value={String(r.workouts)} />
        <Stat label="Series" value={String(r.sets)} />
        <Stat label={`Peso total (${unit})`} value={formatNumber(Math.round(fromKg(r.volumeKg, unit) / 1000)) + ' mil'} />
      </View>

      {bestRecords.length ? (
        <>
          <SectionLabel>{r.records.length} récords en este tiempo</SectionLabel>
          <Card tone="oro" style={{ marginHorizontal: spacing[4] }}>
            {bestRecords.map((x) => (
              <View key={`${x.exerciseId}-${x.workoutId}`} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
                <Icon name="trophy" color={colors.oro} size={16} />
                <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                  {getExercise(x.exerciseId)?.name}
                </Txt>
                <Txt>
                  {formatWeight(x.weightKg, unit)} × {x.reps}
                </Txt>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionLabel>Cuerpo</SectionLabel>
      {first && last ? (
        <Card style={{ marginHorizontal: spacing[4], gap: spacing[2] }}>
          <Txt variant="caption">
            Del {fmt(first.measuredAt)} al {fmt(last.measuredAt)}
          </Txt>
          {dW != null ? <Line label="Peso" text={`${formatWeight(first.weightKg, BODY_UNIT)} → ${formatWeight(last.weightKg, BODY_UNIT)}`} delta={`${dW > 0 ? '+' : '−'}${formatWeight(Math.abs(dW), BODY_UNIT)}`} /> : null}
          {changes.map((c) => (
            <Line key={c.key} label={c.label} text={`${formatNumber(c.a!)} → ${formatNumber(c.b!)} ${c.unit}`} delta={`${c.b! - c.a! > 0 ? '+' : '−'}${formatNumber(Math.abs(c.b! - c.a!))}`} />
          ))}
        </Card>
      ) : (
        <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
          <Txt variant="caption">Necesitas al menos dos registros de medidas para ver el cambio.</Txt>
          <Button title="Registrar medidas" icon="ruler" onPress={() => router.push('/cuerpo/registrar')} />
        </View>
      )}

      {r.photos.first && r.photos.last && r.photos.first.photos.front && r.photos.last.photos.front ? (
        <>
          <SectionLabel>Antes y ahora</SectionLabel>
          <View style={{ paddingHorizontal: spacing[4] }}>
            <BeforeAfter
              before={photoUri(r.photos.first.photos.front)}
              after={photoUri(r.photos.last.photos.front)}
              beforeLabel={fmt(r.photos.first.takenAt)}
              afterLabel={fmt(r.photos.last.takenAt)}
            />
          </View>
        </>
      ) : null}

      {/* Regla del pico y el final: el reporte cierra con lo mejor. */}
      <Card tone="brasa" style={{ margin: spacing[4] }}>
        <Txt variant="subtitulo">{closing(r.workouts, r.records.length)}</Txt>
      </Card>
    </ScrollView>
  );
}

function closing(workouts: number, records: number) {
  if (workouts === 0) return 'Arranca hoy: en 3 meses vas a querer ver este resumen lleno.';
  if (records > 0) return `${workouts} entrenos y ${records} récords. Eso es constancia. Sigue así.`;
  return `${workouts} entrenos encima. La constancia ya está; los récords vienen.`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt variant="label">{label}</Txt>
      <Txt variant="subtitulo">{value}</Txt>
    </View>
  );
}

function Line({ label, text, delta }: { label: string; text: string; delta: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
      <Txt variant="bodyStrong" style={{ width: 72 }}>{label}</Txt>
      <Txt style={{ flex: 1 }}>{text}</Txt>
      <Txt variant="bodyStrong" style={{ color: colors.inkMuted }}>{delta}</Txt>
    </View>
  );
}
