import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BigStepper } from '@/components/big-stepper';
import { Field } from '@/components/field';
import { Button, Chip, Icon, Option, Tap, Txt } from '@/components/ui';
import { getIntake, revokeConsent, saveIntake } from '@/db/nutrition';
import { addMeasurement, listMeasurements } from '@/db/progress';
import { ACTIVITIES, ageOf, GOALS, type Activity, type Goal, type Intake, type Sex } from '@/lib/nutrition';
import { ask } from '@/lib/ask';
import { useLoad } from '@/state/settings';
import { colors, column, radius, spacing, TOUCH } from '@/theme';

const STEPS = ['Lo básico', '¿Qué tanto te mueves en el día?', '¿Qué quieres lograr?', '¿Qué no puedes o no te gusta comer?', 'Para que el plan te sirva'] as const;
const BUDGETS = ['Ajustado', 'Normal', 'Sin problema'];

/** Datos iniciales de alimentación: una pregunta por pantalla y, al final, una sola casilla de autorización. */
export default function DatosNutricion() {
  const db = useSQLiteContext();
  const { data } = useLoad(async () => ({ intake: await getIntake(db), weight: (await listMeasurements(db)).filter((m) => m.weightKg != null).at(-1)?.weightKg ?? null }), [db]);
  if (!data) return null;
  return <Form intake={data.intake} weight={data.weight} />;
}

function Form({ intake, weight }: { intake: Intake | null; weight: number | null }) {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [height, setHeight] = useState<number | null>(intake?.height_cm ?? null);
  const [age, setAge] = useState<number | null>(ageOf(intake?.birth_year));
  const [kg, setKg] = useState<number | null>(weight);
  const [sex, setSex] = useState<Sex | null>(intake?.sex ?? null);
  const [activity, setActivity] = useState<Activity | null>(intake?.activity ?? null);
  const [goal, setGoal] = useState<Goal | null>(intake?.goal ?? null);
  const [texts, setTexts] = useState({
    allergies: intake?.allergies ?? '', intolerances: intake?.intolerances ?? '', preferences: intake?.preferences ?? '',
    schedule: intake?.schedule ?? '', conditions: intake?.conditions ?? '',
  });
  const [budget, setBudget] = useState<string | null>(intake?.budget ?? null);
  const [accept, setAccept] = useState(!!intake?.consent_at);
  const [saving, setSaving] = useState(false);
  const text = (k: keyof typeof texts) => ({ value: texts[k], onChangeText: (t: string) => setTexts((p) => ({ ...p, [k]: t })), maxLength: 300 });

  const ready = [height != null && age != null && kg != null && sex != null, !!activity, !!goal, true, accept][step];

  async function save() {
    setSaving(true);
    const clean = (s: string) => s.trim() || null;
    await saveIntake(db, {
      height_cm: height, birth_year: age == null ? null : new Date().getFullYear() - age, sex, activity, goal, budget,
      allergies: clean(texts.allergies), intolerances: clean(texts.intolerances), preferences: clean(texts.preferences),
      schedule: clean(texts.schedule), conditions: clean(texts.conditions),
    });
    // El peso va a Medidas, como siempre: así no se pregunta dos veces.
    if (kg != null && kg !== weight) {
      await addMeasurement(db, { weightKg: kg, waist_cm: null, chest_cm: null, arm_cm: null, thigh_cm: null, hip_cm: null, neck_cm: null, body_fat: null });
    }
    router.back();
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Mis datos' }} />
      <ScrollView
        key={step}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4], paddingBottom: 160 + insets.bottom }}>
        <View style={{ gap: spacing[1] }}>
          <Txt variant="label">Pregunta {step + 1} de {STEPS.length}</Txt>
          <Txt variant="titulo">{STEPS[step]}</Txt>
        </View>

        {step === 0 ? (
          <>
            <BigStepper label="Estatura" unit="cm" step={1} min={100} decimals={false} value={height} startAt={165} onChange={setHeight} />
            <BigStepper label="Edad" unit="años" step={1} min={10} decimals={false} value={age} startAt={25} onChange={setAge} />
            <BigStepper label="Peso" unit="kg" step={0.5} min={30} value={kg} startAt={65} onChange={setKg} />
            <View style={{ gap: spacing[2] }}>
              <Txt variant="caption">Hombre o mujer cambia cuántas calorías gasta el cuerpo.</Txt>
              <View style={{ flexDirection: 'row', gap: spacing[2] }}>
                <View style={{ flex: 1 }}><Option title="Hombre" selected={sex === 'm'} onPress={() => setSex('m')} /></View>
                <View style={{ flex: 1 }}><Option title="Mujer" selected={sex === 'f'} onPress={() => setSex('f')} /></View>
              </View>
            </View>
          </>
        ) : step === 1 ? (
          <View style={{ gap: spacing[2] }}>
            <Txt variant="caption">Sin contar el gimnasio.</Txt>
            {ACTIVITIES.map((a) => <Option key={a.key} title={a.title} detail={a.detail} selected={activity === a.key} onPress={() => setActivity(a.key)} />)}
          </View>
        ) : step === 2 ? (
          <View style={{ gap: spacing[2] }}>
            {GOALS.map((g) => <Option key={g.key} title={g.title} detail={g.detail} selected={goal === g.key} onPress={() => setGoal(g.key)} />)}
          </View>
        ) : step === 3 ? (
          <>
            <Txt variant="caption">Si no tienes nada de esto, sigue.</Txt>
            <Field label="Alergias" placeholder="Ej: maní, mariscos" {...text('allergies')} />
            <Field label="Lo que te cae mal" placeholder="Ej: la leche me infla" {...text('intolerances')} />
            <Field label="Lo que no comes o prefieres" placeholder="Ej: soy vegetariana, no me gusta el pescado" {...text('preferences')} />
          </>
        ) : (
          <>
            <Field label="Tus horarios" placeholder="Ej: entro a las 7, almuerzo a las 12:30, entreno a las 6" multiline {...text('schedule')} />
            <View style={{ gap: spacing[2] }}>
              <Txt variant="bodyStrong">Presupuesto para mercar</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
                {BUDGETS.map((b) => <Chip key={b} label={b} selected={budget === b} onPress={() => setBudget(budget === b ? null : b)} />)}
              </View>
            </View>
            <Field label="Enfermedades o medicinas (si quieres)" placeholder="Ej: tiroides, diabetes" {...text('conditions')} />
            <Tap onPress={() => setAccept(!accept)} accessibilityRole="checkbox" accessibilityState={{ checked: accept }} style={styles.accept} pressedStyle={{ backgroundColor: colors.acero }}>
              <View style={[styles.box, accept && { backgroundColor: colors.ink, borderColor: colors.ink }]}>{accept ? <Icon name="check" size={16} color={colors.carbon} /> : null}</View>
              <Txt style={{ flex: 1 }}>Acepto que mi entrenador vea lo que registro en alimentación, incluidas las fotos de mis comidas.</Txt>
            </Tap>
            {intake?.consent_at ? (
              <Button
                title="Dejar de compartir con mi entrenador"
                variant="ghost"
                style={{ alignSelf: 'flex-start' }}
                onPress={() =>
                  ask('¿Dejar de compartir?', 'Tu entrenador deja de ver tus datos, tus comidas y tus fotos. Lo que registraste sigue siendo tuyo.', 'Dejar de compartir', async () => {
                    await revokeConsent(db);
                    router.back();
                  }, { destructive: true })
                }
              />
            ) : null}
          </>
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
        <View style={{ ...column, flexDirection: 'row', gap: spacing[2] }}>
          {step > 0 ? <Button title="Atrás" onPress={() => setStep(step - 1)} /> : null}
          <Button
            title={step < STEPS.length - 1 ? 'Seguir' : intake?.consent_at ? 'Guardar' : 'Enviar a mi entrenador'}
            variant="primary"
            disabled={!ready}
            loading={saving}
            onPress={() => (step < STEPS.length - 1 ? setStep(step + 1) : save())}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  accept: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], padding: spacing[4], borderRadius: radius.lg, backgroundColor: colors.yunque, minHeight: TOUCH },
  box: { width: 26, height: 26, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.inkMuted, alignItems: 'center', justifyContent: 'center' },
  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing[4], paddingTop: spacing[3],
    backgroundColor: colors.carbon, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.acero,
  },
});
