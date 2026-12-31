import { Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Chip, Divider, Empty, Icon, IconButton, Row, SectionLabel, Txt } from '@/components/ui';
import { FOOD_GROUPS, getFood } from '@/data/foods';
import { useCatalogVersion } from '@/gym/version';
import { marketList, marketText } from '@/lib/nutrition-day';
import { useNutrition } from '@/nutrition/state';
import { useLoad } from '@/state/settings';
import { getLocal, setLocal } from '@/sync/engine';
import { colors, column, radius, spacing } from '@/theme';

type Saved = { vary: boolean; done: string[] };
const KEY = 'market_list';

/** Lo que hay que comprar para 7 días de plan. Se tacha en la tienda, sin señal. */
export default function Mercado() {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const v = useCatalogVersion();
  const { plan, active } = useNutrition();
  const { data, reload } = useLoad(async () => (JSON.parse((await getLocal(db, KEY)) ?? 'null') as Saved | null) ?? { vary: true, done: [] }, [db]);
  if (!plan || !active) return <Empty title="Todavía no hay plan" detail="Cuando tu entrenador lo mande, aquí sale tu lista." />;
  if (!data) return null;

  const hasOptions = plan.meals.some((m) => m.options.length > 1);
  const list = marketList(plan.meals, (id) => getFood(id, v), FOOD_GROUPS, { vary: data.vary });
  const done = new Set(data.done);
  const all = list.flatMap((g) => g.items);
  const got = all.filter((i) => done.has(i.id)).length;
  const save = async (s: Saved) => {
    await setLocal(db, KEY, JSON.stringify(s));
    await reload();
  };
  const toggle = (id: string) => save({ ...data, done: done.has(id) ? data.done.filter((x) => x !== id) : [...data.done, id] });

  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: insets.bottom + spacing[8] }}>
      <Stack.Screen
        options={{ headerRight: Platform.OS === 'web' ? undefined : () => <IconButton name="share" label="Mandar la lista" onPress={() => Share.share({ message: `Mercado para 7 días\n\n${marketText(list, done)}` }).catch(() => {})} /> }}
      />
      {hasOptions ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>
          <Chip label="Variando las opciones" selected={data.vary} onPress={() => save({ ...data, vary: true })} />
          <Chip label="Solo la opción A" selected={!data.vary} onPress={() => save({ ...data, vary: false })} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[4], paddingTop: spacing[3], minHeight: 48 }}>
        <Txt style={{ flex: 1, color: colors.inkMuted }}>{got ? `Llevas ${got} de ${all.length}` : `${all.length} cosas para 7 días, para una persona`}</Txt>
        {got ? <Button title="Empezar otra vez" variant="ghost" onPress={() => save({ ...data, done: [] })} /> : null}
      </View>
      {list.map((g) => (
        <View key={g.group}>
          <SectionLabel style={{ paddingTop: spacing[4] }}>{g.group}</SectionLabel>
          <View style={styles.group}>
            {g.items.map((i, n) => {
              const on = done.has(i.id);
              return (
                <View key={i.id}>
                  {n ? <Divider /> : null}
                  <Row onPress={() => toggle(i.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${i.name}, ${i.amount}`} style={{ minHeight: 56 }}>
                    <View style={[styles.box, on && { backgroundColor: colors.ink, borderColor: colors.ink }]}>{on ? <Icon name="check" size={16} color={colors.carbon} /> : null}</View>
                    <View style={{ flex: 1 }}>
                      <Txt variant="bodyStrong" style={on ? styles.off : undefined}>{i.name}</Txt>
                      <Txt variant="caption">{i.amount}</Txt>
                    </View>
                  </Row>
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' },
  box: { width: 26, height: 26, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.inkMuted, alignItems: 'center', justifyContent: 'center' },
  off: { color: colors.inkMuted, textDecorationLine: 'line-through' },
});
