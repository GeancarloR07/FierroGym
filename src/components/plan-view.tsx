import { useState } from 'react';
import { View } from 'react-native';

import { getFood } from '@/data/foods';
import { useCatalogVersion } from '@/gym/version';
import { goalTitle, portionText, slotName, sortMeals, thousands, timeText, totalsOf, type NutritionPlan, type PlanMeal } from '@/lib/nutrition';
import { formatNumber } from '@/lib/units';
import { colors, spacing } from '@/theme';
import { Card, Chip, SectionLabel, Txt } from './ui';

/** El plan completo para leer: metas, cada comida con sus opciones, suplementos y la nota. */
export function PlanView({ plan }: { plan: NutritionPlan }) {
  return (
    <>
      <Card style={{ marginHorizontal: spacing[4], marginTop: spacing[2], gap: spacing[1] }}>
        <Txt variant="caption">{goalTitle(plan.goal)}</Txt>
        <Txt variant="numero">{thousands(plan.kcal)} <Txt style={{ color: colors.inkMuted }}>calorías al día</Txt></Txt>
        <Txt>{plan.protein_g} g de proteína · {plan.carbs_g} g de carbohidratos · {plan.fat_g} g de grasa</Txt>
        <Txt style={{ color: colors.inkMuted }}>
          {[plan.water_ml ? `${formatNumber(plan.water_ml / 1000, 2)} litros de agua` : null, plan.fiber_g ? `${plan.fiber_g} g de fibra` : null].filter(Boolean).join(' · ')}
        </Txt>
        {plan.rest_day ? <Txt style={{ color: colors.inkMuted }}>Los días sin entreno: {thousands(plan.rest_day.kcal)} calorías y {plan.rest_day.protein_g} g de proteína.</Txt> : null}
        <Txt variant="caption">{plan.author_name ? `Lo hizo ${plan.author_name}` : ''}</Txt>
      </Card>
      {plan.notes ? (
        <Card style={{ marginHorizontal: spacing[4], marginTop: spacing[3], gap: spacing[1] }}>
          <Txt variant="label">Nota de tu entrenador</Txt>
          <Txt>{plan.notes}</Txt>
        </Card>
      ) : null}
      <SectionLabel>Comidas</SectionLabel>
      <View style={{ gap: spacing[3], paddingHorizontal: spacing[4] }}>
        {sortMeals(plan.meals).map((m) => <MealCard key={m.slot} meal={m} />)}
      </View>
      {plan.supplements.length ? (
        <>
          <SectionLabel>Suplementos</SectionLabel>
          <Card style={{ marginHorizontal: spacing[4] }}>
            {plan.supplements.map((s) => (
              <View key={s.id}>
                <Txt variant="bodyStrong">{s.name}{s.dose ? ` · ${s.dose}` : ''}</Txt>
                {s.when ? <Txt variant="caption">{s.when}</Txt> : null}
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </>
  );
}

function MealCard({ meal }: { meal: PlanMeal }) {
  const v = useCatalogVersion();
  const [at, setAt] = useState(0);
  const lookup = (id: string) => getFood(id, v);
  const foods = meal.options[Math.min(at, meal.options.length - 1)]?.foods ?? [];
  const t = totalsOf(foods, lookup);
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing[2] }}>
        <Txt variant="subtitulo" style={{ flex: 1 }}>{slotName(meal.slot)}</Txt>
        {meal.time ? <Txt style={{ color: colors.inkMuted }}>{timeText(meal.time)}</Txt> : null}
      </View>
      {meal.options.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: spacing[2] }}>
          {meal.options.map((_, i) => <Chip key={i} raised label={`Opción ${'ABC'[i]}`} selected={i === at} onPress={() => setAt(i)} />)}
        </View>
      ) : null}
      <FoodLines foods={foods} v={v} />
      {meal.note ? <Txt style={{ color: colors.inkMuted }}>{meal.note}</Txt> : null}
      <Txt variant="caption">{thousands(t.kcal)} calorías · {thousands(t.protein)} g de proteína</Txt>
    </Card>
  );
}

/** Alimentos con su porción: qué a la izquierda, cuánto debajo. */
export function FoodLines({ foods, v }: { foods: { id: string; g: number; q?: number; u?: string }[]; v?: number }) {
  return (
    <View style={{ gap: spacing[2] }}>
      {foods.map((x, i) => (
        <View key={`${x.id}-${i}`}>
          <Txt variant="bodyStrong">{getFood(x.id, v)?.name ?? 'Alimento'}</Txt>
          <Txt variant="caption">{portionText(x)}</Txt>
        </View>
      ))}
    </View>
  );
}
