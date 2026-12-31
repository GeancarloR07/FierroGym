import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BigStepper } from '@/components/big-stepper';
import { BottomBar } from '@/components/bottom-bar';
import { Field } from '@/components/field';
import { Button, Card, Chip, Txt } from '@/components/ui';
import { saveCheckin } from '@/db/nutrition';
import { addMeasurement, listMeasurements } from '@/db/progress';
import { FEELINGS } from '@/lib/nutrition-day';
import { BODY_UNIT, formatNumber } from '@/lib/units';
import { useLoad } from '@/state/settings';
import { useSync } from '@/sync/provider';
import { colors, column, spacing } from '@/theme';

/** Una vez por semana: cómo le fue y cuánto pesa. Veinte segundos; con eso el entrenador ajusta. */
export default function SemanaComidas() {
  const { week } = useLocalSearchParams<{ week: string }>();
  const db = useSQLiteContext();
  const { syncNow } = useSync();
  const { data } = useLoad(async () => ({ last: [...(await listMeasurements(db))].reverse().find((m) => m.weightKg != null)?.weightKg ?? null }), [db]);
  const [feeling, setFeeling] = useState<number | null>(null);
  const [weight, setWeight] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  if (!data) return null;
  const last = data.last;

  async function send() {
    setSaving(true);
    await saveCheckin(db, { week, weight_kg: weight, feeling, note: note.trim() || null });
    // El peso queda también en Cuerpo: se escribe una sola vez.
    if (weight != null) await addMeasurement(db, { weightKg: weight, waist_cm: null, chest_cm: null, arm_cm: null, thigh_cm: null, hip_cm: null, neck_cm: null, body_fat: null });
    syncNow();
    router.back();
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }}>
        <View style={{ gap: spacing[2] }}>
          <Txt variant="titulo">¿Cómo te fue con las comidas?</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
            {FEELINGS.map((f, i) => <Chip key={f} label={f} selected={feeling === i + 1} onPress={() => setFeeling(i + 1)} />)}
          </View>
        </View>
        <Card>
          <BigStepper label="Tu peso hoy" unit={BODY_UNIT} step={0.1} value={weight} startAt={last != null ? Math.round(last * 10) / 10 : 70} onChange={setWeight} />
          <Txt variant="caption" style={{ textAlign: 'center' }}>{last != null ? `La vez pasada: ${formatNumber(last)} kg. ` : ''}Mejor en ayunas. Si no puedes pesarte, déjalo vacío.</Txt>
        </Card>
        <Field label="¿Algo que tu entrenador deba saber?" hint="Si quieres" placeholder="Ej: me dio mucha hambre por la noche" value={note} onChangeText={setNote} multiline maxLength={500} />
      </ScrollView>
      <BottomBar>
        <Button title="Enviar" variant="primary" disabled={feeling == null} loading={saving} onPress={send} />
        {feeling == null ? <Txt variant="caption" style={{ textAlign: 'center', color: colors.inkMuted }}>Elige cómo te fue para enviarlo</Txt> : null}
      </BottomBar>
    </View>
  );
}
