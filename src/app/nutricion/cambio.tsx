import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BottomBar } from '@/components/bottom-bar';
import { FoodPicker } from '@/components/food-picker';
import { PortionList } from '@/components/portion-list';
import { Button, IconButton, Txt } from '@/components/ui';
import { getFood } from '@/data/foods';
import { listLogs, logMeal } from '@/db/nutrition';
import { useCatalogVersion } from '@/gym/version';
import { bogotaDay, defaultPortion, slotName, thousands, totalsOf, type NutritionPlan, type PlanFood, type Slot } from '@/lib/nutrition';
import { matchOption, photoFor, snapshot, type MealLog } from '@/lib/nutrition-day';
import { refreshMealReminders } from '@/nutrition/reminders';
import { useNutrition } from '@/nutrition/state';
import { useLoad } from '@/state/settings';
import { colors, column, spacing } from '@/theme';

type Params = { date: string; slot: Slot; option?: string };

/** La persona comió otra cosa: parte de lo del plan y cambia solo lo que fue distinto. */
export default function CambioComida() {
  const { date, slot, option } = useLocalSearchParams<Params>();
  const db = useSQLiteContext();
  const { plan, access } = useNutrition();
  const { data } = useLoad(async () => ({ log: (await listLogs(db, date, date)).find((l) => l.slot === slot) ?? null }), [db, date, slot]);
  if (!data || !plan) return null;
  // Si el entrenador pide foto de esta comida, se ofrece al terminar (también de lo que cambió).
  const photo = photoFor(access, slot, date === bogotaDay()) === 'required' && !data.log?.photo_path;
  return <Form plan={plan} log={data.log} date={date} slot={slot} option={Number(option) || 0} photo={photo} />;
}

function Form({ plan, log, date, slot, option, photo }: { plan: NutritionPlan; log: MealLog | null; date: string; slot: Slot; option: number; photo: boolean }) {
  const db = useSQLiteContext();
  const v = useCatalogVersion();
  const meal = plan.meals.find((m) => m.slot === slot);
  const planned = meal?.options[option]?.foods ?? meal?.options[0]?.foods ?? [];
  const [foods, setFoods] = useState<PlanFood[]>(log?.foods.length ? log.foods : planned);
  const [picking, setPicking] = useState(foods.length === 0);
  const [saving, setSaving] = useState(false);
  const lookup = (id: string) => getFood(id, v);
  const t = totalsOf(foods, lookup);
  const p = totalsOf(planned, lookup);

  if (picking) {
    return (
      <>
        <Stack.Screen options={{ title: 'Agregar alimentos', headerLeft: () => <IconButton name="close" label="Cerrar" onPress={() => (foods.length ? setPicking(false) : router.back())} /> }} />
        <FoodPicker
          max={15 - foods.length}
          onAdd={(ids) => {
            setFoods((l) => [...l, ...ids.flatMap((id) => { const f = lookup(id); return f ? [defaultPortion(f)] : []; })].slice(0, 15));
            setPicking(false);
          }}
        />
      </>
    );
  }

  async function save() {
    setSaving(true);
    const same = matchOption(meal, foods);
    const snap = snapshot(foods, getFood);
    await logMeal(db, { date, slot, status: same != null ? 'ok' : 'swap', option: same, ...snap });
    refreshMealReminders(db);
    router.back();
    if (photo) setTimeout(() => router.push({ pathname: '/nutricion/foto', params: { date, slot, attach: '1' } }), 400); // cuando esta ya se cerró
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: slotName(slot), headerLeft: () => <IconButton name="close" label="Cerrar" onPress={() => router.back()} /> }} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }}>
        <View style={{ gap: spacing[1] }}>
          <Txt variant="titulo">¿Qué comiste?</Txt>
          <Txt style={{ color: colors.inkMuted }}>Quita lo que no comiste y agrega lo que sí. No tiene que ser exacto.</Txt>
        </View>
        <PortionList foods={foods} onChange={setFoods} onAdd={() => setPicking(true)} />
        <Button title="Fue otra cosa: empezar de cero" variant="ghost" style={{ alignSelf: 'flex-start' }} onPress={() => { setFoods([]); setPicking(true); }} />
      </ScrollView>
      <BottomBar>
        <Txt>
          {thousands(t.kcal)} calorías y {thousands(t.protein)} g de proteína.{' '}
          <Txt style={{ color: colors.inkMuted }}>Tu plan: {thousands(p.kcal)} y {thousands(p.protein)} g.</Txt>
        </Txt>
        <Button title={photo ? 'Guardar y tomar foto' : 'Guardar'} variant="primary" disabled={!foods.length} loading={saving} onPress={save} />
      </BottomBar>
    </View>
  );
}
