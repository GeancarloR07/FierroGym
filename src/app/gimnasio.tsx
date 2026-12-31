import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BigStepper } from '@/components/big-stepper';
import { MiniStepper } from '@/components/mini-stepper';
import { Button, IconButton, Option, SectionLabel, Txt } from '@/components/ui';
import { DEFAULT_GYM, type GymConfig } from '@/lib/plates';
import { formatNumber } from '@/lib/units';
import { useSettings } from '@/state/settings';
import { colors, column, radius, spacing } from '@/theme';

/** Barra y discos del gimnasio: cada gimnasio tiene los suyos, y algunos los tienen en libras. */
export default function Gimnasio() {
  const { settings, updateGym } = useSettings();
  const [gym, setGym] = useState<GymConfig | null>(null);
  const [newPlate, setNewPlate] = useState<number | null>(null);

  useEffect(() => {
    if (settings && !gym) setGym(settings.gym);
  }, [settings, gym]);

  if (!gym) return null;

  function save(next: GymConfig) {
    const sorted = { ...next, plates: [...next.plates].sort((a, b) => b.weight - a.weight) };
    setGym(sorted);
    updateGym(sorted);
  }

  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: spacing[8] * 2 }}>
      <SectionLabel>Unidad de los discos</SectionLabel>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        <View style={{ flex: 1 }}>
          <Option title="Kilos" selected={gym.unit === 'kg'} onPress={() => gym.unit !== 'kg' && save(DEFAULT_GYM.kg)} />
        </View>
        <View style={{ flex: 1 }}>
          <Option title="Libras" selected={gym.unit === 'lb'} onPress={() => gym.unit !== 'lb' && save(DEFAULT_GYM.lb)} />
        </View>
      </View>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
        Cambiar la unidad carga la configuración típica; después la ajustas.
      </Txt>

      <SectionLabel>Barra</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4] }}>
        <BigStepper label="Peso de la barra" unit={gym.unit} value={gym.bar} step={gym.unit === 'kg' ? 2.5 : 5}
          onChange={(v) => save({ ...gym, bar: v ?? 0 })} />
      </View>

      <SectionLabel>Discos disponibles (pares)</SectionLabel>
      {gym.plates.map((p, i) => (
        <View key={`${p.weight}-${i}`} style={styles.plateRow}>
          <View style={styles.plateTag}>
            <Txt variant="subtitulo" style={{ color: colors.onBrasa }}>{formatNumber(p.weight, 2)}</Txt>
          </View>
          <Txt variant="caption" style={{ flex: 1 }}>{gym.unit}</Txt>
          <MiniStepper label="Pares" value={p.pairs} min={0} max={12}
            onChange={(v) => save({ ...gym, plates: gym.plates.map((x, k) => (k === i ? { ...x, pairs: v } : x)) })} />
          <IconButton name="trash" label={`Quitar disco de ${formatNumber(p.weight, 2)}`} color={colors.inkMuted}
            onPress={() => save({ ...gym, plates: gym.plates.filter((_, k) => k !== i) })} />
        </View>
      ))}

      <SectionLabel>Agregar otro disco</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        <BigStepper label="Peso del disco" unit={gym.unit} value={newPlate} step={gym.unit === 'kg' ? 0.5 : 2.5} onChange={setNewPlate} />
        <Button
          title="Agregar disco"
          icon="plus"
          disabled={!newPlate || gym.plates.some((p) => p.weight === newPlate)}
          onPress={() => {
            if (!newPlate) return;
            save({ ...gym, plates: [...gym.plates, { weight: newPlate, pairs: 2 }] });
            setNewPlate(null);
          }}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  plateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingVertical: spacing[2] },
  plateTag: { backgroundColor: colors.brasa, borderRadius: radius.sm, minWidth: 56, paddingHorizontal: spacing[2], alignItems: 'center' },
});
