import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BigStepper } from '@/components/big-stepper';
import { Button, Txt } from '@/components/ui';
import { solvePlates, type GymConfig, type PlateLoad } from '@/lib/plates';
import { formatNumber, fromKg, toKg, weightStep } from '@/lib/units';
import { useSettings } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

/** Calculadora de discos: qué poner a cada lado según los discos de TU gimnasio. */
export default function Discos() {
  const { kg } = useLocalSearchParams<{ kg?: string }>();
  const { settings } = useSettings();
  const [targetKg, setTargetKg] = useState<number>(() => Number(kg) || 0);
  if (!settings) return null;
  const { unit, gym } = settings;
  const result = solvePlates(targetKg, gym);

  return (
    <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[4] }}>
      <BigStepper
        label="Peso total en la barra"
        unit={unit}
        value={Math.round(fromKg(targetKg, unit) * 100) / 100}
        step={weightStep(unit)}
        onChange={(v) => setTargetKg(toKg(v ?? 0, unit))}
      />
      <Txt variant="caption">
        Barra de {formatNumber(gym.bar, 2)} {gym.unit} · discos en {gym.unit}
        {gym.unit !== unit ? ` (tú registras en ${unit})` : ''}
      </Txt>

      {result.kind === 'below-bar' ? (
        <Txt style={{ color: colors.inkMuted }}>
          Es menos que la barra sola ({formatNumber(result.bar, 2)} {gym.unit}).
        </Txt>
      ) : result.kind === 'empty-bar' ? (
        <Txt variant="subtitulo">Solo la barra</Txt>
      ) : result.kind === 'ok' ? (
        <LoadView load={result.load} gym={gym} />
      ) : (
        <View style={{ gap: spacing[4] }}>
          <Txt style={{ color: colors.inkMuted }}>Con los discos de tu gimnasio no se arma ese peso exacto. Lo más cercano:</Txt>
          {result.below ? <LoadView load={result.below} gym={gym} /> : null}
          {result.above ? <LoadView load={result.above} gym={gym} /> : null}
        </View>
      )}

      <Button title="Configurar barra y discos" variant="ghost" onPress={() => router.push('/gimnasio')} style={{ alignSelf: 'flex-start' }} />
    </ScrollView>
  );
}

function LoadView({ load, gym }: { load: PlateLoad; gym: GymConfig }) {
  const max = Math.max(...gym.plates.map((p) => p.weight), 1);
  return (
    <View style={styles.load}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Txt variant="label">{load.exact ? 'Cada lado' : `Total ${formatNumber(load.total, 2)} ${gym.unit} · cada lado`}</Txt>
        <Txt variant="caption">{load.perSide.length} {load.perSide.length === 1 ? 'disco' : 'discos'}</Txt>
      </View>
      {/* Dibujo de la barra vista de lado: discos más altos = más pesados. */}
      <View style={styles.bar} accessibilityLabel={`Cada lado: ${load.perSide.map((p) => `${formatNumber(p, 2)} ${gym.unit}`).join(', ')}`}>
        <View style={styles.sleeve} />
        {load.perSide.map((p, i) => (
          <View key={i} style={[styles.plate, { height: 40 + 70 * (p / max) }]} />
        ))}
        <View style={styles.collar} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
        {load.perSide.map((p, i) => (
          <View key={i} style={styles.tag}>
            <Txt variant="subtitulo" style={{ color: colors.onBrasa }}>
              {formatNumber(p, 2)}
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  load: { gap: spacing[3], padding: spacing[3], backgroundColor: colors.carbon, borderRadius: radius.md },
  bar: { height: 120, flexDirection: 'row', alignItems: 'center', gap: 3 },
  sleeve: { position: 'absolute', left: 0, right: 0, height: 8, backgroundColor: colors.inkMuted, borderRadius: radius.sm },
  plate: { width: 16, backgroundColor: colors.brasa, borderRadius: radius.sm },
  collar: { width: 10, height: 26, backgroundColor: colors.oro, borderRadius: radius.sm },
  tag: { backgroundColor: colors.brasa, borderRadius: radius.sm, paddingHorizontal: spacing[2], minWidth: 40, alignItems: 'center' },
});
