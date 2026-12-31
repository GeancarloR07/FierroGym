import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { FoodPicker } from '@/components/food-picker';
import { Button, IconButton, Txt } from '@/components/ui';
import { getFood } from '@/data/foods';
import { defaultPortion, type Slot } from '@/lib/nutrition';
import { updateMeal, useDraft } from '@/nutrition/draft';
import { takePicked } from '@/state/pick-store';
import { colors, spacing } from '@/theme';

/** Agregar alimentos a una opción de una comida del plan. */
export default function AlimentosPlan() {
  const { slot, option } = useLocalSearchParams<{ slot: Slot; option: string }>();
  const e = useDraft();
  const at = Number(option) || 0;
  const have = e?.draft.meals.find((m) => m.slot === slot)?.options[at]?.foods ?? [];
  // Al volver de crear uno propio, queda escogido.
  const [created, setCreated] = useState<string[]>([]);
  useFocusEffect(
    useCallback(() => {
      const ids = takePicked();
      if (ids?.length) setCreated((c) => [...c, ...ids]);
    }, []),
  );

  function add(ids: string[]) {
    updateMeal(slot, (m) => ({
      ...m,
      options: m.options.map((o, i) => (i === at ? { foods: [...o.foods, ...ids.flatMap((id) => { const f = getFood(id); return f ? [defaultPortion(f)] : []; })].slice(0, 15) } : o)),
    }));
    router.back();
  }

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <IconButton name="close" label="Cerrar" onPress={() => router.back()} /> }} />
      <FoodPicker
        key={created.join()}
        initial={created}
        max={15 - have.length}
        allergies={e?.allergies}
        banner={
          e?.allergies || e?.avoid ? (
            <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2] }} numberOfLines={3}>
              {e.allergies ? <Txt variant="caption" style={{ color: colors.lejos }}>Alergias de {e.first}: {e.allergies}. </Txt> : null}
              {e.avoid}
            </Txt>
          ) : null
        }
        empty={<Button title="Crear un alimento propio" icon="plus" onPress={() => router.push('/plan/alimento')} />}
        onAdd={add}
      />
    </>
  );
}
