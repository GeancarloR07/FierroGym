import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BottomBar } from '@/components/bottom-bar';
import { Field } from '@/components/field';
import { Sheet } from '@/components/sheet';
import { Button, Chip, Divider, Icon, Row, Txt } from '@/components/ui';
import type { Supplement } from '@/lib/nutrition';
import { updateDraft, useDraft } from '@/nutrition/draft';
import { colors, column, radius, spacing } from '@/theme';

// Solo creatina y proteína traen cantidad: las demás dependen de la marca y de la persona.
const COMMON: Omit<Supplement, 'id'>[] = [
  { name: 'Creatina', dose: '5 g', when: 'Todos los días, a la hora que quiera' },
  { name: 'Proteína en polvo', dose: '1 cucharón', when: 'Después de entrenar' },
  { name: 'Omega 3', when: 'Con el almuerzo' },
  { name: 'Vitamina D', when: 'Con el desayuno' },
  { name: 'Multivitamínico', when: 'Con el desayuno' },
  { name: 'Magnesio', when: 'Antes de dormir' },
];

/** Suplementos del plan: el miembro los marca cada día. */
export default function SuplementosPlan() {
  const e = useDraft();
  const [edit, setEdit] = useState<Supplement | null>(null);
  if (!e) return <Txt style={{ ...column, padding: spacing[6], color: colors.inkMuted }}>Abre primero el plan.</Txt>;
  const list = e.draft.supplements;
  const save = (s: Supplement) => updateDraft((d) => ({ ...d, supplements: d.supplements.some((x) => x.id === s.id) ? d.supplements.map((x) => (x.id === s.id ? s : x)) : [...d.supplements, s] }));
  const newId = () => `s${Math.max(0, ...list.map((x) => Number(x.id.slice(1)) || 0)) + 1}`;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }}>
        {list.length ? (
          <View style={{ backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
            {list.map((s, i) => (
              <View key={s.id}>
                {i ? <Divider /> : null}
                <Row onPress={() => setEdit(s)} accessibilityRole="button" accessibilityLabel={`Cambiar ${s.name}`}>
                  <View style={{ flex: 1 }}>
                    <Txt variant="bodyStrong">{s.name}{s.dose ? ` · ${s.dose}` : ''}</Txt>
                    {s.when ? <Txt variant="caption">{s.when}</Txt> : null}
                  </View>
                  <Icon name="edit" size={18} color={colors.inkMuted} />
                </Row>
              </View>
            ))}
          </View>
        ) : (
          <Txt style={{ color: colors.inkMuted }}>No hacen falta para que el plan funcione. Si le recomiendas alguno, agrégalo y {e.first || 'la persona'} lo marca cada día.</Txt>
        )}
        {list.length < 15 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
            {COMMON.filter((c) => !list.some((s) => s.name === c.name)).map((c) => <Chip key={c.name} label={`+ ${c.name}`} onPress={() => save({ id: newId(), ...c })} />)}
            <Chip label="+ Otro" onPress={() => setEdit({ id: newId(), name: '' })} />
          </View>
        ) : null}
      </ScrollView>
      <BottomBar>
        <Button title="Listo" variant="primary" onPress={() => router.back()} />
      </BottomBar>
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title={edit?.name || 'Otro suplemento'}>
        {edit ? (
          <View style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2], gap: spacing[3] }}>
            <Field label="Nombre" value={edit.name} onChangeText={(name) => setEdit({ ...edit, name })} maxLength={60} style={{ backgroundColor: colors.acero }} />
            <Field label="Cuánto" placeholder="Ej: 5 g, 1 cápsula" value={edit.dose ?? ''} onChangeText={(dose) => setEdit({ ...edit, dose })} maxLength={40} style={{ backgroundColor: colors.acero }} />
            <Field label="Cuándo" placeholder="Ej: con el desayuno" value={edit.when ?? ''} onChangeText={(when) => setEdit({ ...edit, when })} maxLength={60} style={{ backgroundColor: colors.acero }} />
            <Button title="Guardar" variant="primary" disabled={!edit.name.trim()} onPress={() => { save({ ...edit, name: edit.name.trim() }); setEdit(null); }} />
            {list.some((s) => s.id === edit.id) ? <Button title="Quitar" variant="ghost" onPress={() => { updateDraft((d) => ({ ...d, supplements: d.supplements.filter((s) => s.id !== edit.id) })); setEdit(null); }} /> : null}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
