import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { BottomBar } from '@/components/bottom-bar';
import { Field } from '@/components/field';
import { MiniStepper } from '@/components/mini-stepper';
import { PlanTotals } from '@/components/plan-totals';
import { PortionList } from '@/components/portion-list';
import { Button, Chip, Txt } from '@/components/ui';
import { getFood } from '@/data/foods';
import { useCatalogVersion } from '@/gym/version';
import { ask } from '@/lib/ask';
import { dayTotals, mayBeAllergen, slotName, SLOTS, thousands, timeText, totalsOf, type PlanFood, type Slot } from '@/lib/nutrition';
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
  const meal = e?.draft.meals.find((m) => m.slot === slot);
  if (!e || !meal) return <Txt style={{ ...column, padding: spacing[6], color: colors.inkMuted }}>Abre primero el plan.</Txt>;

  const lookup = (id: string) => getFood(id, v);
  const at = Math.min(picked, meal.options.length - 1);
  const foods = meal.options[at].foods;
  const t = totalsOf(foods, lookup);
  const a = totalsOf(meal.options[0].foods, lookup);
  const diff = at > 0 && foods.length && meal.options[0].foods.length ? Math.round(t.kcal - a.kcal) : 0;

  const setFoods = (fn: (f: PlanFood[]) => PlanFood[]) => updateMeal(slot, (m) => ({ ...m, options: m.options.map((o, i) => (i === at ? { foods: fn(o.foods) } : o)) }));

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

        <PortionList
          foods={foods}
          onChange={setFoods}
          onAdd={() => router.push({ pathname: '/plan/alimentos', params: { slot, option: String(at) } })}
          warn={(f) => (mayBeAllergen(e.allergies, f) ? <Txt variant="caption" style={{ color: colors.lejos }}>Ojo con la alergia de {e.first}: {e.allergies}</Txt> : null)}
        />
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
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingLeft: spacing[4], paddingRight: spacing[2], paddingVertical: spacing[2] },
});
