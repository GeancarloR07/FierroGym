import * as Sharing from 'expo-sharing';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import Svg, { Rect } from 'react-native-svg';

import { REGION_LABEL, setsByRegion } from '@/components/body-map';
import { LogoMark } from '@/components/logo';
import { Button, Chip, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { monthsWithWorkouts, monthSummary, weekGoalStatus, type MonthSummary } from '@/db/progress';
import { formatNumber, formatWeight, fromKg, type Unit } from '@/lib/units';
import { useLoad, useSettings } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/**
 * “Tu mes”: una imagen vertical (9:16) para compartir en historias.
 * Lleva el logo de Fierro: cada historia es publicidad gratis.
 */
export default function Mes() {
  const db = useSQLiteContext();
  const { settings } = useSettings();
  const today = new Date();
  const [sel, setSel] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [sharing, setSharing] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const { data } = useLoad(async () => {
    const [months, summary, week] = await Promise.all([
      monthsWithWorkouts(db),
      monthSummary(db, sel.year, sel.month),
      weekGoalStatus(db, settings?.weeklyGoal ?? 3),
    ]);
    return { months, summary, streak: week.streak };
  }, [db, sel.year, sel.month, settings?.weeklyGoal]);

  if (!data || !settings) return null;
  const options = [{ year: today.getFullYear(), month: today.getMonth() }, ...data.months].filter(
    (m, i, arr) => arr.findIndex((x) => x.year === m.year && x.month === m.month) === i,
  );

  async function share() {
    if (!card.current) return;
    setSharing(true);
    try {
      const uri = await captureRef(card, { format: 'png', quality: 1, width: 1080, height: 1920, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Compartir tu mes en Fierro', UTI: 'public.png' });
    } finally {
      setSharing(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[4], paddingBottom: spacing[8] * 2, alignItems: 'center' }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ alignSelf: 'stretch' }} contentContainerStyle={{ gap: spacing[2] }}>
        {options.slice(0, 12).map((m) => (
          <Chip
            key={`${m.year}-${m.month}`}
            label={`${MONTHS[m.month][0].toUpperCase()}${MONTHS[m.month].slice(1, 3)} ${String(m.year).slice(2)}`}
            selected={m.year === sel.year && m.month === sel.month}
            onPress={() => setSel(m)}
          />
        ))}
      </ScrollView>

      <WrappedCard ref={card} s={data.summary} streak={data.streak} unit={settings.unit} />

      {Platform.OS === 'web' ? (
        <Txt variant="caption">Para compartir la imagen, ábrelo desde la app en tu celular.</Txt>
      ) : (
        <Button title="Compartir en historias" variant="primary" icon="share" loading={sharing} disabled={data.summary.workouts === 0} onPress={share} style={{ alignSelf: 'stretch' }} />
      )}
    </ScrollView>
  );
}

const W = 340;
const H = (W * 16) / 9;

function WrappedCard({ s, streak, unit, ref }: { s: MonthSummary; streak: number; unit: Unit; ref: Ref<ComponentRef<typeof View>> }) {
  const best = [...s.records].sort((a, b) => b.e1rm - a.e1rm)[0];
  const region = s.topTarget ? Object.keys(setsByRegion({ [s.topTarget]: 1 }))[0] : null;
  const muscle = region ? REGION_LABEL[region as keyof typeof REGION_LABEL] : s.topTarget;
  const volume = fromKg(s.volumeKg, unit);
  const hours = s.minutes / 60;

  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      {/* Motivo de la marca: la manga de la barra cargada, entrando por la derecha */}
      <View style={styles.motif} pointerEvents="none">
        <Svg width={150} height={210} viewBox="0 0 150 210">
          <Rect x={0} y={101} width={150} height={8} rx={2} fill={colors.inkMuted} />
          <Rect x={40} y={10} width={22} height={190} rx={2} fill={colors.brasa} />
          <Rect x={68} y={30} width={18} height={150} rx={2} fill={colors.brasa} />
          <Rect x={92} y={55} width={14} height={100} rx={2} fill={colors.brasa} />
          <Rect x={112} y={89} width={14} height={32} rx={2} fill={colors.oro} />
        </Svg>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
        <LogoMark size={26} />
        <Txt variant="subtitulo" style={{ letterSpacing: 2 }}>FIERRO</Txt>
      </View>
      <Txt variant="label" style={{ marginTop: spacing[2] }}>
        Tu {MONTHS[s.month]} {s.year}
      </Txt>

      <View style={{ marginTop: spacing[4] }}>
        <Txt variant="numeroXl" style={{ fontSize: 96, lineHeight: 92 }}>
          {s.workouts}
        </Txt>
        <Txt variant="titulo" style={{ color: colors.brasa }}>
          {s.workouts === 1 ? 'Entreno' : 'Entrenos'}
        </Txt>
      </View>

      <Calendar year={s.year} month={s.month} trained={s.trainedDays} />

      <View style={styles.grid}>
        <Stat label="Horas" value={formatNumber(hours, hours < 10 ? 1 : 0)} />
        <Stat label={unit === 'kg' ? 'Toneladas' : 'Mil lb'} value={formatNumber(volume / 1000, 1)} />
        <Stat label="Series" value={String(s.sets)} />
        <Stat label="Récords" value={String(s.records.length)} gold={s.records.length > 0} />
      </View>

      <View style={{ gap: spacing[1], marginTop: spacing[3] }}>
        {muscle ? <Line label="Lo que más le di" value={muscle} /> : null}
        {best ? <Line label="Mejor récord" value={`${getExercise(best.exerciseId)?.name ?? ''} · ${formatWeight(best.weightKg, unit)} × ${best.reps}`} gold /> : null}
        {streak > 0 ? <Line label="Racha" value={`${streak} ${streak === 1 ? 'semana seguida' : 'semanas seguidas'}`} /> : null}
      </View>

      <View style={{ flex: 1, minHeight: spacing[2] }} />
      <Txt variant="label" style={{ color: colors.ink, letterSpacing: 1.5 }}>
        Registra. Sube. Repite.
      </Txt>
    </View>
  );
}

function Calendar({ year, month, trained }: { year: number; month: number; trained: number[] }) {
  const first = (new Date(year, month, 1).getDay() + 6) % 7; // lunes = 0
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...Array.from({ length: first }, () => 0), ...Array.from({ length: days }, (_, i) => i + 1)];
  const size = 12;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 7 * (size + 3), gap: 3, marginTop: spacing[3] }} accessibilityLabel={`Entrenaste ${trained.length} días`}>
      {cells.map((d, i) => (
        <View
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: radius.sm,
            backgroundColor: d === 0 ? 'transparent' : trained.includes(d) ? colors.brasa : colors.acero,
          }}
        />
      ))}
    </View>
  );
}

function Stat({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <View style={{ width: '50%', paddingVertical: spacing[1] }}>
      <Txt variant="numero" style={{ color: gold ? colors.oro : colors.ink, fontSize: 32, lineHeight: 34 }}>
        {value}
      </Txt>
      <Txt variant="label">{label}</Txt>
    </View>
  );
}

function Line({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <View>
      <Txt variant="label" style={{ fontSize: 11 }}>
        {label}
      </Txt>
      <Txt variant="bodyStrong" numberOfLines={1} style={{ color: gold ? colors.oro : colors.ink }}>
        {value}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: W, height: H, backgroundColor: colors.carbon, borderRadius: radius.lg, padding: spacing[6], overflow: 'hidden', borderWidth: 1, borderColor: colors.acero },
  motif: { position: 'absolute', right: -40, top: 56 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing[3] },
});
