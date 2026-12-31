import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { AmountRow } from '@/components/amount-row';
import { BottomBar } from '@/components/bottom-bar';
import { Field } from '@/components/field';
import { Button, Card, Chip, Divider, SectionLabel, SwitchRow, Txt } from '@/components/ui';
import { changeGoal, GOALS, goalWarnings, restingKcal, suggestFiber, suggestFor, suggestRest, suggestWater, thousands, type Goal, type Goals } from '@/lib/nutrition';
import { formatNumber } from '@/lib/units';
import { updateDraft, useDraft } from '@/nutrition/draft';
import { colors, column, radius, spacing } from '@/theme';

const same = (a: Goals, b: Goals | null) => !!b && a.kcal === b.kcal && a.protein_g === b.protein_g && a.carbs_g === b.carbs_g && a.fat_g === b.fat_g;
const only = (g: Goals): Goals => ({ kcal: g.kcal, protein_g: g.protein_g, carbs_g: g.carbs_g, fat_g: g.fat_g });

/** Metas del día: la app las calcula con los datos de la persona y el entrenador las cambia si quiere. */
export default function MetasPlan() {
  const e = useDraft();
  if (!e) return <Txt style={{ ...column, padding: spacing[6], color: colors.inkMuted }}>Abre primero el plan.</Txt>;
  const { draft: d, body, first } = e;
  const s = suggestFor(body, d.goal);
  const kg = body?.kg ?? null;
  const resting = body?.kg && body.cm && body.age && body.sex ? restingKcal({ kg: body.kg, cm: body.cm, age: body.age, sex: body.sex }) : null;
  const w = goalWarnings(d, { kg, resting });
  const rest = d.rest_day ? goalWarnings(d.rest_day, { kg, resting }) : null;

  function pickGoal(goal: Goal) {
    // Si iban con lo sugerido, siguen con lo sugerido para el objetivo nuevo.
    const next = same(d, s) ? suggestFor(body, goal) : null;
    updateDraft(next ? { goal, ...only(next), fiber_g: suggestFiber(next.kcal) } : { goal });
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ ...column, paddingBottom: spacing[8] }}>
        <SectionLabel>{e.member ? `¿Qué quiere lograr ${first}?` : '¿Para qué es?'}</SectionLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], paddingHorizontal: spacing[4] }}>
          {GOALS.map((g) => <Chip key={g.key} label={g.title} selected={d.goal === g.key} onPress={() => pickGoal(g.key)} />)}
        </View>

        {e.member ? (
          <Card style={{ margin: spacing[4], marginBottom: 0 }}>
            {s ? (
              <>
                <Txt variant="bodyStrong">La app sugiere {thousands(s.kcal)} calorías</Txt>
                <Txt style={{ color: colors.inkMuted }}>
                  {s.protein_g} g de proteína, {s.carbs_g} g de carbohidratos y {s.fat_g} g de grasa. En reposo {first} gasta {thousands(s.resting)} calorías, y en un día normal {thousands(s.spend)}.
                </Txt>
                {same(d, s) ? <Txt variant="caption">Son las que tiene puestas.</Txt> : <Button title="Usar estas metas" style={{ backgroundColor: colors.acero }} onPress={() => updateDraft({ ...only(s), fiber_g: suggestFiber(s.kcal), water_ml: suggestWater(kg) })} />}
              </>
            ) : (
              <Txt style={{ color: colors.inkMuted }}>Cuando {first} envíe sus datos, la app te sugiere las metas. Mientras tanto, ponlas tú.</Txt>
            )}
          </Card>
        ) : null}

        <SectionLabel>{d.rest_day ? 'Día de entreno' : 'Todos los días'}</SectionLabel>
        <GoalRows g={d} kg={kg} onChange={(g) => updateDraft(g)} />
        <Warnings items={w.warnings} />

        <SectionLabel>Además</SectionLabel>
        <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
          <AmountRow label="Agua" unit="litros" decimals value={(d.water_ml ?? 0) / 1000} step={0.25} max={8} onChange={(v) => updateDraft({ water_ml: Math.round(v * 1000) || null })} />
          <Divider />
          <AmountRow label="Fibra" unit="g" value={d.fiber_g ?? 0} step={5} max={80} onChange={(v) => updateDraft({ fiber_g: v || null })} />
          <Divider />
          <SwitchRow title="Otras metas sin entreno" detail="Para los días que no va al gimnasio" value={!!d.rest_day} onChange={(on) => updateDraft({ rest_day: on ? suggestRest(only(d)) : null })} />
        </View>

        {d.rest_day ? (
          <>
            <SectionLabel>Día sin entreno</SectionLabel>
            <GoalRows g={d.rest_day} kg={kg} onChange={(g) => updateDraft({ rest_day: g })} />
            <Warnings items={rest!.warnings} />
          </>
        ) : null}

        {w.needsReason || rest?.needsReason ? (
          <View style={{ padding: spacing[4] }}>
            <Field label="¿Por qué menos de 1.200 calorías?" hint="Solo lo ve el equipo del gimnasio" placeholder="Ej: lo pidió su médico" value={d.low_reason} onChangeText={(low_reason) => updateDraft({ low_reason })} maxLength={300} multiline />
          </View>
        ) : null}
      </ScrollView>
      <BottomBar>
        <Button title="Listo" variant="primary" onPress={() => router.back()} />
      </BottomBar>
    </View>
  );
}

function GoalRows({ g, kg, onChange }: { g: Goals; kg: number | null; onChange: (g: Goals) => void }) {
  const set = (k: keyof Goals) => (v: number) => onChange(changeGoal(only(g), k, v));
  const per = (n: number) => (kg ? `${formatNumber(n / kg)} g por kilo de peso` : undefined);
  return (
    <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
      <AmountRow label="Calorías" unit="al día" value={g.kcal} step={50} min={500} max={8000} onChange={set('kcal')} />
      <Divider />
      <AmountRow label="Proteína" detail={per(g.protein_g)} unit="g" value={g.protein_g} step={5} max={500} onChange={set('protein_g')} />
      <Divider />
      <AmountRow label="Grasa" detail={per(g.fat_g)} unit="g" value={g.fat_g} step={5} max={400} onChange={set('fat_g')} />
      <Divider />
      <AmountRow label="Carbohidratos" detail="Se cuadran solos con lo que queda" unit="g" value={g.carbs_g} step={5} max={1200} onChange={set('carbs_g')} />
    </View>
  );
}

function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <Card tone="brasa" style={{ marginHorizontal: spacing[4], marginTop: spacing[2], gap: spacing[1] }}>
      {items.map((x) => <Txt key={x}>{x}</Txt>)}
    </Card>
  );
}
