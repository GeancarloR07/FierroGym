import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BottomBar } from '@/components/bottom-bar';
import { Field } from '@/components/field';
import { Button, Chip, IconButton, Txt } from '@/components/ui';
import { FOOD_GROUPS } from '@/data/foods';
import { syncCatalog } from '@/gym/catalog';
import { notify } from '@/lib/ask';
import { parseNumber } from '@/lib/units';
import { setPicked } from '@/state/pick-store';
import { notifyRemoteChange } from '@/sync/events';
import { cloud, friendlyError } from '@/sync/supabase';
import { column, spacing } from '@/theme';

type Key = 'kcal' | 'protein' | 'carbs' | 'fat';
const NUMBERS: { key: Key; label: string }[] = [
  { key: 'kcal', label: 'Calorías' },
  { key: 'protein', label: 'Proteína (g)' },
  { key: 'carbs', label: 'Carbohidratos (g)' },
  { key: 'fat', label: 'Grasa (g)' },
];

/** Alimento propio del gimnasio: sirve para los planes de todos sus miembros. */
export default function AlimentoPropio() {
  const db = useSQLiteContext();
  const [name, setName] = useState('');
  const [grp, setGrp] = useState<string>('Dulces y paquetes');
  const [n, setN] = useState<Record<Key, string>>({ kcal: '', protein: '', carbs: '', fat: '' });
  const [measure, setMeasure] = useState('');
  const [measureG, setMeasureG] = useState('');
  const [busy, setBusy] = useState(false);

  const values = NUMBERS.map((x) => parseNumber(n[x.key]));
  const ready = name.trim().length >= 2 && values.every((v) => v != null && v >= 0);

  async function save() {
    const [kcal, protein, carbs, fat] = values as number[];
    if (kcal > 900 || protein + carbs + fat > 101) {
      notify('Revisa los números', 'Van por cada 100 gramos: la proteína, los carbohidratos y la grasa juntos no pueden pasar de 100, ni las calorías de 900.');
      return;
    }
    setBusy(true);
    try {
      const id = await cloud.rpc<string>('gym_save_food', { p_food_id: null, p_patch: { name: name.trim(), grp, kcal, protein, carbs, fat, measure: measure.trim() || null, measure_g: parseNumber(measureG) } });
      await syncCatalog(db, (since) => cloud.rpc('gym_catalog', { p_since: since }));
      notifyRemoteChange();
      setPicked([id]);
      router.back();
    } catch (e) {
      const text = friendlyError(e);
      notify('No se pudo guardar', text.includes('conexión') ? 'Necesitas internet para esto.' : text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerLeft: () => <IconButton name="close" label="Cerrar" onPress={() => router.back()} /> }} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }}>
        <Field label="Nombre" placeholder="Ej: Pan de la panadería de la esquina" value={name} onChangeText={setName} maxLength={80} />
        <View style={{ gap: spacing[2] }}>
          <Txt variant="bodyStrong">¿Cuánto trae por cada 100 gramos?</Txt>
          <Txt variant="caption">Está en la tabla del empaque.</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[3] }}>
            {NUMBERS.map((x) => (
              <View key={x.key} style={{ flexBasis: '46%', flexGrow: 1 }}>
                <Field label={x.label} keyboardType="decimal-pad" value={n[x.key]} onChangeText={(t) => setN((p) => ({ ...p, [x.key]: t }))} maxLength={6} />
              </View>
            ))}
          </View>
        </View>
        <View style={{ gap: spacing[2] }}>
          <Txt variant="bodyStrong">Medida de la casa (opcional)</Txt>
          <View style={{ flexDirection: 'row', gap: spacing[3] }}>
            <View style={{ flex: 2 }}><Field label="Cómo se sirve" placeholder="Ej: tajada, paquete" value={measure} onChangeText={setMeasure} maxLength={30} autoCapitalize="none" /></View>
            <View style={{ flex: 1 }}><Field label="Gramos" keyboardType="decimal-pad" value={measureG} onChangeText={setMeasureG} maxLength={5} /></View>
          </View>
        </View>
        <View style={{ gap: spacing[2] }}>
          <Txt variant="bodyStrong">Grupo</Txt>
          <Txt variant="caption">Con esto se ordena la lista de mercado.</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
            {FOOD_GROUPS.map((g) => <Chip key={g} label={g} selected={grp === g} onPress={() => setGrp(g)} />)}
          </View>
        </View>
      </ScrollView>
      <BottomBar>
        <Button title="Guardar y agregar" variant="primary" disabled={!ready} loading={busy} onPress={save} />
      </BottomBar>
    </View>
  );
}
