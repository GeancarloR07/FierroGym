import { FlashList } from '@shopify/flash-list';
import { memo, useCallback, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { FOOD_GROUPS, searchFoods } from '@/data/foods';
import { useCatalogVersion } from '@/gym/version';
import { defaultPortion, mayBeAllergen, portionText, thousands, type Food } from '@/lib/nutrition';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';
import { BottomBar } from './bottom-bar';
import { Button, Chip, Icon, IconButton, Tap, Txt } from './ui';

/** Busca y escoge alimentos, con lo que trae una porción de cada uno. */
export function FoodPicker({ onAdd, max, allergies, banner, empty, initial }: {
  onAdd: (ids: string[]) => void;
  max: number;
  /** Marca los que podrían tener algo de esto. */
  allergies?: string | null;
  banner?: ReactNode;
  /** Qué ofrecer si no aparece. */
  empty?: ReactNode;
  initial?: string[];
}) {
  const [q, setQ] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(initial ?? []);
  const deferredQ = useDeferredValue(q);
  const v = useCatalogVersion();
  const results = useMemo(() => searchFoods(deferredQ, group, v), [deferredQ, group, v]);
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const toggle = useCallback((id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id])), [max]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.carbon }}>
      <View style={styles.search}>
        <Icon name="search" color={colors.inkMuted} size={18} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Busca: huevo, arroz, pollo…"
          placeholderTextColor={colors.inkMuted}
          style={styles.input}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Buscar alimento"
        />
        {q ? <IconButton name="close" label="Borrar búsqueda" size={16} color={colors.inkMuted} onPress={() => setQ('')} /> : null}
      </View>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[2], paddingHorizontal: spacing[4], paddingBottom: spacing[2] }}>
          <Chip label="Todos" selected={group === null} onPress={() => setGroup(null)} />
          {FOOD_GROUPS.map((g) => <Chip key={g} label={g} selected={group === g} onPress={() => setGroup(group === g ? null : g)} />)}
        </ScrollView>
      </View>
      {banner}
      <FlashList
        data={results}
        extraData={pickedSet}
        keyExtractor={(f) => f.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        renderItem={({ item }) => <FoodRow food={item} selected={pickedSet.has(item.id)} warn={mayBeAllergen(allergies, item)} onToggle={toggle} />}
        ListEmptyComponent={
          <View style={{ padding: spacing[4], gap: spacing[3] }}>
            <Txt style={{ color: colors.inkMuted }}>No encontramos “{q}”. Prueba con otro nombre.</Txt>
          </View>
        }
        ListFooterComponent={empty ? <View style={{ padding: spacing[4] }}>{empty}</View> : null}
      />
      {picked.length ? (
        <BottomBar>
          <Button title={`Agregar ${picked.length} ${picked.length === 1 ? 'alimento' : 'alimentos'}`} variant="primary" onPress={() => onAdd(picked)} />
        </BottomBar>
      ) : null}
    </View>
  );
}

const FoodRow = memo(function FoodRow({ food, selected, warn, onToggle }: { food: Food; selected: boolean; warn: boolean; onToggle: (id: string) => void }) {
  const p = defaultPortion(food);
  const k = p.g / 100;
  return (
    <Tap
      onPress={() => onToggle(food.id)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      style={[styles.row, selected && { backgroundColor: colors.brasaTenue }]}
      pressedStyle={{ backgroundColor: selected ? colors.brasaTenue : colors.yunque }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong" numberOfLines={2}>{food.name}</Txt>
        <Txt variant="caption" numberOfLines={1}>{portionText(p)}</Txt>
        {warn ? <Txt variant="caption" style={{ color: colors.lejos }}>Ojo: revisa su alergia</Txt> : null}
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Txt variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{thousands(food.kcal * k)} cal</Txt>
        <Txt variant="caption">{thousands(food.protein * k)} g proteína</Txt>
      </View>
      <View style={[styles.check, selected && { backgroundColor: colors.brasa, borderColor: colors.brasa }]}>
        {selected ? <Icon name="check" size={16} color={colors.onBrasa} /> : null}
      </View>
    </Tap>
  );
});

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row', alignItems: 'center', gap: spacing[2], margin: spacing[4], marginTop: spacing[2], paddingHorizontal: spacing[3],
    minHeight: TOUCH, borderRadius: radius.md, backgroundColor: colors.yunque,
  },
  input: { flex: 1, minWidth: 0, color: colors.ink, fontFamily: fonts.sans, fontSize: 16, paddingVertical: spacing[2] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingHorizontal: spacing[4], paddingVertical: spacing[2], minHeight: 64 },
  check: { width: 26, height: 26, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.inkMuted, alignItems: 'center', justifyContent: 'center' },
});
