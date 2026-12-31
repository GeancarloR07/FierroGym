import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AmountRow } from '@/components/amount-row';
import { BottomBar } from '@/components/bottom-bar';
import { Field } from '@/components/field';
import { MiniStepper } from '@/components/mini-stepper';
import { PlanTotals } from '@/components/plan-totals';
import { Sheet } from '@/components/sheet';
import { Button, Chip, Divider, Icon, Tap, Txt } from '@/components/ui';
import { getFood } from '@/data/foods';
import { useCatalogVersion } from '@/gym/version';
import { ask } from '@/lib/ask';
import { bumpPortion, dayTotals, inMeasure, mayBeAllergen, portionText, qText, slotName, SLOTS, thousands, timeText, totalsOf, type PlanFood, type Slot } from '@/lib/nutrition';
import { updateDraft, updateMeal, useDraft } from '@/nutrition/draft';
import { colors, column, radius, spacing } from '@/theme';

const LETTERS = ['A', 'B', 'C'];
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Una comida del plan, con hasta tres opciones que dan parecido (A, B y C). */
export default function ComidaPlan() {
  const { slot } = useLocalSearchParams<{ slot: Slot }>();
  const e = useDraft();
  const v = useCatalogVersion();
  const [picked, setAt] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const meal = e?.draft.meals.find((m) => m.slot === slot);
  if (!e || !meal) return <Txt style={{ ...column, padding: spacing[6], color: colors.inkMuted }}>Abre primero el plan.</Txt>;

  const lookup = (id: string) => getFood(id, v);
  const at = Math.min(picked, meal.options.length - 1);
  const foods = meal.options[at].foods;
  const t = totalsOf(foods, lookup);
  const a = totalsOf(meal.options[0].foods, lookup);
  const diff = at > 0 && foods.length && meal.options[0].foods.length ? Math.round(t.kcal - a.kcal) : 0;

  const setFoods = (fn: (f: PlanFood[]) => PlanFood[]) => updateMeal(slot, (m) => ({ ...m, options: m.options.map((o, i) => (i === at ? { foods: fn(o.foods) } : o)) }));
  const setFood = (i: number, x: PlanFood) => setFoods((l) => l.map((y, j) => (j === i ? x : y)));
  const cur = open == null ? undefined : foods[open];
  const curFood = cur && lookup(cur.id);

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: slotName(slot) }} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
          {meal.options.map((_, i) => <Chip key={i} label={`Opción ${LETTERS[i]}`} selected={i === at} onPress={() => setAt(i)} />)}
          {meal.options.length < 3 && meal.options[0].foods.length ? (
            <Chip
              label="+ Otra opción"
              onPress={() => {
                updateMeal(slot, (m) => ({ ...m, options: [...m.options, { foods: [] }] }));
                setAt(meal.options.length);
              }}
            />
          ) : null}
        </View>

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
                    {f && mayBeAllergen(e.allergies, f) ? <Txt variant="caption" style={{ color: colors.lejos }}>Ojo con la alergia de {e.first}: {e.allergies}</Txt> : null}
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
          <Tap style={styles.add} pressedStyle={{ backgroundColor: colors.acero }} onPress={() => router.push({ pathname: '/plan/alimentos', params: { slot, option: String(at) } })} accessibilityRole="button">
            <Icon name="plus" color={colors.brasa} />
            <Txt variant="bodyStrong" style={{ color: colors.brasa }}>Agregar alimentos</Txt>
          </Tap>
        </View>
        {foods.length ? (
          <Txt style={{ color: colors.inkMuted }}>
            Esta comida: {thousands(t.kcal)} calorías y {thousands(t.protein)} g de proteína.
            {Math.abs(diff) > Math.max(60, a.kcal * 0.2) ? <Txt style={{ color: colors.casi }}> Tiene {thousands(Math.abs(diff))} calorías {diff > 0 ? 'más' : 'menos'} que la opción A: ajústala para que den parecido.</Txt> : null}
          </Txt>
        ) : at > 0 ? (
          <Button title="Copiar la opción A y cambiarla" variant="ghost" style={{ alignSelf: 'flex-start' }} onPress={() => setFoods(() => meal.options[0].foods)} />
        ) : null}

        <View style={[styles.card, styles.row, { minHeight: 64 }]}>
          <Txt variant="bodyStrong" style={{ flex: 1 }}>¿A qué hora?</Txt>
          <MiniStepper label="Hora" hideLabel value={toMin(meal.time ?? SLOTS.find((s) => s.key === slot)!.time)} min={0} max={1425} step={15} onChange={(n) => updateMeal(slot, (m) => ({ ...m, time: toTime(n) }))} format={(n) => timeText(toTime(n))} />
        </View>
        <Field label="Nota (opcional)" placeholder="Ej: la ensalada, sin límite" value={meal.note ?? ''} onChangeText={(note) => updateMeal(slot, (m) => ({ ...m, note }))} maxLength={200} />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
          {at > 0 ? (
            <Button
              title={`Quitar la opción ${LETTERS[at]}`}
              variant="ghost"
              onPress={() => {
                updateMeal(slot, (m) => ({ ...m, options: m.options.filter((_, i) => i !== at) }));
                setAt(0);
              }}
            />
          ) : null}
          <Button
            title="Quitar esta comida"
            variant="ghost"
            onPress={() => {
              const go = () => {
                router.back();
                updateDraft((d) => ({ ...d, meals: d.meals.filter((m) => m.slot !== slot) }));
              };
              if (meal.options.some((o) => o.foods.length)) ask(`¿Quitar ${slotName(slot).toLowerCase()}?`, 'Se quitan también sus alimentos.', 'Quitar', go, { destructive: true });
              else go();
            }}
          />
        </View>
      </ScrollView>
      <BottomBar>
        {/* El día con la opción que se está armando, no siempre con la A. */}
        <PlanTotals totals={dayTotals(e.draft.meals.map((m) => (m.slot === slot ? { ...m, options: [m.options[at]] } : m)), lookup)} goals={e.draft} />
        <Button title="Listo" variant="primary" onPress={() => router.back()} />
      </BottomBar>

      <Sheet visible={!!cur} onClose={() => setOpen(null)} title={curFood?.name ?? 'Alimento'}>
        {cur && open != null ? (
          <View style={{ gap: spacing[4], paddingBottom: spacing[2] }}>
            {curFood?.measures.length ? (
              <View style={{ gap: spacing[2], paddingHorizontal: spacing[4] }}>
                <Txt variant="bodyStrong">¿Cómo se lo dices?</Txt>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
                  {curFood.measures.map((m) => <Chip key={m.u} raised label={`${m.u} (${thousands(m.g)} g)`} selected={cur.u === m.u} onPress={() => setFood(open, inMeasure(cur, m.u, curFood))} />)}
                  <Chip raised label="En gramos" selected={!cur.u} onPress={() => setFood(open, inMeasure(cur, null, curFood))} />
                </View>
              </View>
            ) : null}
            <AmountRow label="Peso exacto" detail="Cocido o crudo, según diga el nombre" unit="g" value={cur.g} step={5} min={1} max={2000} onChange={(g) => setFood(open, { id: cur.id, g })} />
            <Button title="Quitar este alimento" variant="ghost" style={{ marginHorizontal: spacing[4], alignSelf: 'flex-start' }} onPress={() => { setOpen(null); setFoods((l) => l.filter((_, j) => j !== open)); }} />
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingLeft: spacing[4], paddingRight: spacing[2], paddingVertical: spacing[2] },
  add: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], minHeight: 56 },
});
