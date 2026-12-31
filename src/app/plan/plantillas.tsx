import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { afterClose, Sheet } from '@/components/sheet';
import { Button, Divider, Empty, IconButton, LinkRow, Row, Txt } from '@/components/ui';
import { ask, notify } from '@/lib/ask';
import { draftFrom, goalTitle, slotName, sortMeals, thousands, type NutritionPlan } from '@/lib/nutrition';
import { updateDraft, useDraft } from '@/nutrition/draft';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, column, radius, spacing } from '@/theme';

/** Plantillas del gimnasio. Con `use`, tocar una la pone en el plan que se está armando. */
export default function Plantillas() {
  const { use } = useLocalSearchParams<{ use?: string }>();
  const e = useDraft();
  const [list, setList] = useState<NutritionPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<NutritionPlan | null>(null);

  const load = useCallback(async () => {
    try {
      setList(await cloud.rpc<NutritionPlan[]>('gym_nutrition_templates'));
      setError(null);
    } catch (x) {
      setError(friendlyError(x));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function apply(t: NutritionPlan) {
    const go = () => {
      // Quedan el nombre y la nota de la persona. El motivo de ir por debajo de 1.200 se escribe para cada quien.
      const { id: _id, name: _name, notes, low_reason: _why, ...rest } = draftFrom(t);
      updateDraft((d) => ({ ...d, ...rest, low_reason: '', notes: d.notes || notes }));
      router.back();
    };
    if (e?.draft.meals.some((m) => m.options.some((o) => o.foods.length))) ask(`¿Usar “${t.name}”?`, 'Reemplaza las comidas, las metas y los suplementos que ya pusiste.', 'Usarla', go);
    else go();
  }

  async function remove(t: NutritionPlan) {
    try {
      await cloud.rpc('trainer_delete_nutrition_template', { p_id: t.id });
      setList((l) => l?.filter((x) => x.id !== t.id) ?? null);
    } catch (x) {
      notify('No se pudo borrar', friendlyError(x));
    }
  }

  if (!list) {
    return (
      <View style={{ ...column, padding: spacing[6], gap: spacing[3] }}>
        <Txt style={{ color: colors.inkMuted }}>{error ?? 'Cargando…'}</Txt>
        {error ? <Button title="Reintentar" onPress={load} /> : null}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ ...column, paddingVertical: spacing[4], gap: spacing[4] }}>
      {list.length ? (
        <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
          {list.map((t, i) => (
            <View key={t.id}>
              {i ? <Divider /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: spacing[1] }}>
                <Row style={{ flex: 1 }} accessibilityRole="button" onPress={() => (use ? apply(t) : router.push({ pathname: '/plan', params: { template: t.id } }))}>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">{t.name}</Txt>
                    <Txt variant="caption">{goalTitle(t.goal)} · {thousands(t.kcal)} calorías · {t.protein_g} g de proteína</Txt>
                    <Txt variant="caption" numberOfLines={1}>{sortMeals(t.meals).map((m) => slotName(m.slot)).join(', ')}</Txt>
                  </View>
                </Row>
                <IconButton name="more" label={`Más opciones de ${t.name}`} onPress={() => setMenu(t)} />
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Empty title="Todavía no hay plantillas" detail="Arma un plan una vez y guárdalo como plantilla: para la siguiente persona solo lo ajustas." />
      )}
      {use ? null : <Button title="Nueva plantilla" icon="plus" style={{ marginHorizontal: spacing[4] }} onPress={() => router.push({ pathname: '/plan', params: { template: 'nueva' } })} />}
      <Sheet visible={!!menu} onClose={() => setMenu(null)} title={menu?.name ?? ''}>
        {menu ? (
          <>
            {use ? null : <LinkRow icon="edit" title="Editar" onPress={() => { const id = menu.id; setMenu(null); afterClose(() => router.push({ pathname: '/plan', params: { template: id } })); }} />}
            <LinkRow icon="trash" title="Borrar" detail="Los planes ya enviados no cambian" onPress={() => { const t = menu; setMenu(null); afterClose(() => ask(`¿Borrar “${t.name}”?`, 'Los planes ya enviados no cambian.', 'Borrar', () => remove(t), { destructive: true })); }} />
          </>
        ) : null}
      </Sheet>
    </ScrollView>
  );
}
