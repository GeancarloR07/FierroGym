import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigStepper } from '@/components/big-stepper';
import { Button, Card, Tap, Txt } from '@/components/ui';
import { addMeasurement, listMeasurements, MEASURES, syncAchievements, type MeasureKey, type Measurement } from '@/db/progress';
import { BODY_UNIT, formatNumber, parseNumber } from '@/lib/units';
import { scheduleReeval } from '@/state/reminders';
import { useSettings } from '@/state/settings';
import { colors, fonts, radius, spacing, TOUCH } from '@/theme';

/**
 * Registrar peso y medidas.
 * - Carga cognitiva: primero el peso; luego 4 medidas básicas; el resto, escondido en “Más medidas”.
 * - Reconocer en vez de recordar: cada campo muestra lo que mediste la vez pasada.
 * - Efecto por defecto: el peso arranca en tu último peso.
 */
export default function Registrar() {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const [last, setLast] = useState<Measurement | null>(null);
  const [weight, setWeight] = useState<number | null>(null);
  const [vals, setVals] = useState<Partial<Record<MeasureKey, string>>>({});
  const [more, setMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const unit = BODY_UNIT; // el peso corporal siempre en kg

  useEffect(() => {
    listMeasurements(db).then((ms) => {
      const l = ms.at(-1) ?? null;
      setLast(l);
      const lw = [...ms].reverse().find((m) => m.weightKg != null)?.weightKg;
      if (lw != null) setWeight(Math.round(lw * 10) / 10);
    });
  }, [db, unit]);

  if (!settings) return null;
  const filled = Object.values(vals).some((v) => parseNumber(v ?? '') != null);

  async function save() {
    setSaving(true);
    const row = Object.fromEntries(MEASURES.map((m) => [m.key, parseNumber(vals[m.key] ?? '')])) as Record<MeasureKey, number | null>;
    await addMeasurement(db, { weightKg: weight, ...row });
    await scheduleReeval(db, new Date(), settings!.reevalWeeks);
    await syncAchievements(db, settings!.weeklyGoal);
    router.back();
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[4], paddingBottom: insets.bottom + 120 }} keyboardShouldPersistTaps="handled">
        <Txt variant="caption">
          Mídete en las mismas condiciones cada vez: en la mañana, en ayunas y antes de entrenar. Así comparas peras con peras.
        </Txt>

        <Card>
          <BigStepper label="Peso corporal" unit={unit} value={weight} step={0.1} startAt={70} onChange={setWeight} />
          {last?.weightKg != null ? (
            <Txt variant="caption" style={{ textAlign: 'center' }}>
              La vez pasada: {formatNumber(last.weightKg)} {unit}
            </Txt>
          ) : null}
        </Card>

        <Card>
          <Txt variant="label">Medidas (cm)</Txt>
          {MEASURES.filter((m) => m.basic || more).map((m) => (
            <MeasureInput
              key={m.key}
              label={m.label}
              unit={m.unit}
              value={vals[m.key] ?? ''}
              last={last?.[m.key] ?? null}
              onChange={(t) => setVals((v) => ({ ...v, [m.key]: t }))}
            />
          ))}
          {!more ? (
            <Tap onPress={() => setMore(true)} style={{ paddingVertical: spacing[2] }} pressedStyle={{ opacity: 0.6 }}>
              <Txt variant="bodyStrong" style={{ color: colors.brasa }}>
                + Más medidas (cadera, cuello, % grasa)
              </Txt>
            </Tap>
          ) : null}
          <Txt variant="caption">Brazo: relajado, en la parte más ancha. Pierna: a mitad del muslo. Cintura: a la altura del ombligo.</Txt>
        </Card>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[2] }]}>
        <Button title="Guardar" variant="primary" icon="check" loading={saving} disabled={weight == null && !filled} onPress={save} />
      </View>
    </View>
  );
}

function MeasureInput({ label, unit, value, last, onChange }: { label: string; unit: string; value: string; last: number | null; onChange: (t: string) => void }) {
  return (
    <View style={styles.measureRow}>
      <Txt variant="bodyStrong" style={{ flex: 1 }}>
        {label}
      </Txt>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder={last != null ? formatNumber(last) : '—'}
        placeholderTextColor={colors.inkMuted}
        style={styles.input}
        accessibilityLabel={`${label} en ${unit}${last != null ? `. La vez pasada ${formatNumber(last)}` : ''}`}
        returnKeyType="next"
      />
      <Txt variant="caption" style={{ width: 22 }}>
        {unit}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  measureRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: TOUCH },
  input: {
    width: 96,
    minHeight: TOUCH - 4,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 24,
    color: colors.ink,
    backgroundColor: colors.carbon,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.inkMuted,
  },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing[4], backgroundColor: colors.carbon },
});

