import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { LineChart } from '@/components/line-chart';
import { Button, Card, Divider, Row, SectionLabel, Txt } from '@/components/ui';
import { deleteMeasurement, listMeasurements, MEASURES } from '@/db/progress';
import { movingAverage } from '@/lib/progression';
import { BODY_UNIT, formatNumber } from '@/lib/units';
import { useLoad, useSettings } from '@/state/settings';
import { colors, spacing } from '@/theme';
import { ask } from '@/lib/ask';

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

export default function Cuerpo() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const { data: ms, reload } = useLoad(() => listMeasurements(db), [db]);
  if (!ms || !settings) return null;
  const unit = BODY_UNIT; // el peso corporal siempre en kg
  const weights = ms.filter((m) => m.weightKg != null);
  const ys = weights.map((m) => m.weightKg!);
  const avg = movingAverage(ys, 7);

  // Para cada medida: la primera y la última que registraste.
  const rows = MEASURES.map((m) => {
    const vals = ms.filter((x) => x[m.key] != null);
    return { ...m, first: vals[0]?.[m.key] ?? null, last: vals.at(-1)?.[m.key] ?? null, prev: vals.at(-2)?.[m.key] ?? null };
  }).filter((r) => r.last != null);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing[8] * 2 }}>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        <Button title="Registrar" variant="primary" icon="ruler" onPress={() => router.push('/cuerpo/registrar')} style={{ flex: 1 }} />
        <Button title="Fotos" icon="camera" onPress={() => router.push('/cuerpo/fotos')} style={{ flex: 1 }} />
      </View>

      <SectionLabel>Peso corporal</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4] }}>
        {weights.length === 0 ? (
          <Txt variant="caption">Registra tu peso para ver la gráfica.</Txt>
        ) : (
          <>
            <LineChart
              data={weights.map((m, i) => ({ t: new Date(m.measuredAt).getTime(), y: ys[i] }))}
              avg={weights.length >= 3 ? avg : undefined}
              seriesLabel="Peso"
              avgLabel="Promedio de 7 registros"
              formatY={(v) => `${formatNumber(v)} ${unit}`}
            />
            <Txt variant="caption" style={{ marginTop: spacing[2] }}>
              El peso sube y baja día a día por agua y comida. Fíjate en la línea del promedio, no en un solo día.
            </Txt>
          </>
        )}
      </View>

      {rows.length ? (
        <>
          <SectionLabel>Medidas</SectionLabel>
          <Card style={{ marginHorizontal: spacing[4], gap: 0, paddingVertical: spacing[2] }}>
            <View style={{ flexDirection: 'row', paddingVertical: spacing[1] }}>
              <Txt variant="label" style={{ flex: 1.2 }}> </Txt>
              <Txt variant="label" style={{ flex: 1, textAlign: 'right' }}>Hoy</Txt>
              <Txt variant="label" style={{ flex: 1, textAlign: 'right' }}>Cambio</Txt>
              <Txt variant="label" style={{ flex: 1, textAlign: 'right' }}>Desde inicio</Txt>
            </View>
            {rows.map((r) => (
              <View key={r.key} style={{ flexDirection: 'row', paddingVertical: spacing[2], borderTopWidth: 1, borderTopColor: colors.acero }}>
                <Txt variant="bodyStrong" style={{ flex: 1.2 }}>{r.label}</Txt>
                <Txt style={{ flex: 1, textAlign: 'right' }}>
                  {formatNumber(r.last!)} {r.unit}
                </Txt>
                <Txt style={{ flex: 1, textAlign: 'right', color: colors.inkMuted }}>{delta(r.last, r.prev)}</Txt>
                <Txt style={{ flex: 1, textAlign: 'right', color: colors.inkMuted }}>{delta(r.last, r.first)}</Txt>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {ms.length ? (
        <>
          <SectionLabel>Registros</SectionLabel>
          {[...ms].reverse().map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <Divider /> : null}
              <Row
                onLongPress={() =>
                  ask('¿Borrar este registro?', fmtDay(m.measuredAt), 'Borrar', async () => { await deleteMeasurement(db, m.id); reload(); }, { destructive: true })
                }
>
                <View style={{ width: 64 }}>
                  <Txt variant="bodyStrong">{fmtDay(m.measuredAt)}</Txt>
                </View>
                <Txt variant="caption" style={{ flex: 1, color: colors.ink }}>
                  {[
                    m.weightKg != null ? `${formatNumber(m.weightKg)} ${unit}` : null,
                    ...MEASURES.filter((x) => m[x.key] != null).map((x) => `${x.label} ${formatNumber(m[x.key]!)}`),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Txt>
              </Row>
            </View>
          ))}
          <Txt variant="caption" style={{ padding: spacing[4] }}>
            Mantén presionado un registro para borrarlo.
          </Txt>
        </>
      ) : null}
    </ScrollView>
  );
}

function delta(a: number | null, b: number | null): string {
  if (a == null || b == null) return '—';
  const d = a - b;
  if (Math.abs(d) < 0.05) return '0';
  return `${d > 0 ? '+' : '−'}${formatNumber(Math.abs(d))}`;
}
