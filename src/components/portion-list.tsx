import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { getFood } from '@/data/foods';
import { useCatalogVersion } from '@/gym/version';
import { bumpPortion, inMeasure, portionText, qText, thousands, totalsOf, type Food, type PlanFood } from '@/lib/nutrition';
import { colors, radius, spacing } from '@/theme';
import { AmountRow } from './amount-row';
import { MiniStepper } from './mini-stepper';
import { Sheet } from './sheet';
import { Button, Chip, Divider, Icon, Tap, Txt } from './ui';

/** Alimentos con su cantidad: − y + para lo de siempre, y al tocar el nombre, la medida, los gramos exactos o quitarlo. */
export function PortionList({ foods, onChange, onAdd, warn }: {
  foods: PlanFood[];
  onChange: (fn: (l: PlanFood[]) => PlanFood[]) => void;
  onAdd: () => void;
  /** Texto de aviso debajo de un alimento (alergias). */
  warn?: (f: Food) => ReactNode;
}) {
  const v = useCatalogVersion();
  const lookup = (id: string) => getFood(id, v);
  const [open, setOpen] = useState<number | null>(null);
  const setFood = (i: number, x: PlanFood) => onChange((l) => l.map((y, j) => (j === i ? x : y)));
  const cur = open == null ? undefined : foods[open];
  const curFood = cur && lookup(cur.id);

  return (
    <>
      <View style={styles.card}>
        {foods.map((x, i) => {
          const f = lookup(x.id);
          const value = x.u && x.q ? x.q : x.g;
          return (
            <View key={`${x.id}-${i}`}>
              {i ? <Divider /> : null}
              <View style={styles.row}>
                <Tap style={{ flex: 1, minHeight: 56, justifyContent: 'center', gap: 2 }} onPress={() => setOpen(i)} accessibilityRole="button" accessibilityLabel={`${f?.name ?? 'Alimento'}, ${portionText(x)}. Cambiar la medida o quitarlo`}>
                  <Txt variant="bodyStrong" numberOfLines={2}>{f?.name ?? 'Alimento que ya no está'}</Txt>
                  <Txt variant="caption">{portionText(x)} · {thousands(totalsOf([x], lookup).kcal)} cal</Txt>
                  {f ? warn?.(f) : null}
                </Tap>
                <MiniStepper
                  label={f?.name ?? 'Cantidad'}
                  hideLabel
                  value={value}
                  step={x.u ? 0.5 : 10}
                  min={x.u ? 0.25 : 5}
                  max={x.u ? 20 : 2000}
                  onChange={(n) => setFood(i, bumpPortion(x, n > value ? 1 : -1, f))}
                  format={(n) => (x.u ? qText(n) : `${n} g`)}
                />
              </View>
            </View>
          );
        })}
        {foods.length ? <Divider /> : null}
        {foods.length < 15 ? (
          <Tap style={styles.add} pressedStyle={{ backgroundColor: colors.acero }} onPress={onAdd} accessibilityRole="button">
            <Icon name="plus" color={colors.brasa} />
            <Txt variant="bodyStrong" style={{ color: colors.brasa }}>Agregar alimentos</Txt>
          </Tap>
        ) : null}
      </View>
      <Sheet visible={!!cur} onClose={() => setOpen(null)} title={curFood?.name ?? 'Alimento'}>
        {cur && open != null ? (
          <View style={{ gap: spacing[4], paddingBottom: spacing[2] }}>
            {curFood?.measures.length ? (
              <View style={{ gap: spacing[2], paddingHorizontal: spacing[4] }}>
                <Txt variant="bodyStrong">¿Cómo lo mides?</Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
                  {curFood.measures.map((m) => <Chip key={m.u} raised label={`${m.u} (${thousands(m.g)} g)`} selected={cur.u === m.u} onPress={() => setFood(open, inMeasure(cur, m.u, curFood))} />)}
                  <Chip raised label="En gramos" selected={!cur.u} onPress={() => setFood(open, inMeasure(cur, null, curFood))} />
                </View>
              </View>
            ) : null}
            <AmountRow label="Peso exacto" detail="Cocido o crudo, según diga el nombre" unit="g" value={cur.g} step={5} min={1} max={2000} onChange={(g) => setFood(open, { id: cur.id, g })} />
            <Button title="Quitar este alimento" variant="ghost" style={{ marginHorizontal: spacing[4], alignSelf: 'flex-start' }} onPress={() => { setOpen(null); onChange((l) => l.filter((_, j) => j !== open)); }} />
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingLeft: spacing[4], paddingRight: spacing[2], paddingVertical: spacing[2] },
  add: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], minHeight: 56 },
});
