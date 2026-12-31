import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BottomBar } from '@/components/bottom-bar';
import { Field } from '@/components/field';
import { PlanTotals } from '@/components/plan-totals';
import { afterClose, Sheet } from '@/components/sheet';
import { Button, Card, Divider, Icon, IconButton, LinkRow, Row, SectionLabel, Txt } from '@/components/ui';
import { getFood } from '@/data/foods';
import { ask, notify } from '@/lib/ask';
import {
  ageOf, allergenWarnings, dayTotals, draftFrom, emptyMeal, goalTitle, goalWarnings, newDraft, planName, readyDraft, restingKcal, SLOTS, slotName, sortMeals, suggestFor, thousands,
  timeText, totalsOf, unevenOptions, type BodyData, type NutritionPlan, type PlanMeal,
} from '@/lib/nutrition';
import { formatNumber } from '@/lib/units';
import { useCatalogVersion } from '@/gym/version';
import { closeDraft, isDirty, openDraft, resetDraft, updateDraft, useDraft, type Editing } from '@/nutrition/draft';
import { cachedNutrition, rememberNutrition, type MemberNutrition } from '@/nutrition/member';
import { cachedMember } from '@/state/member-cache';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, column, radius, spacing } from '@/theme';

/**
 * El plan de alimentación de una persona (`member`) o una plantilla del gimnasio (`template`: su id o "nueva").
 * Se arma por partes y nada se manda hasta tocar el botón naranja.
 */
export default function PlanEditor() {
  const { member, template } = useLocalSearchParams<{ member?: string; template?: string }>();
  const db = useSQLiteContext();
  const key = member ?? `plantilla:${template ?? 'nueva'}`;
  const e = useDraft();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      if (member) {
        const n = cachedNutrition(member) ?? (await cloud.rpc<MemberNutrition>('member_nutrition', { p_member: member }));
        rememberNutrition(member, n);
        const i = n.intake;
        const body: BodyData = { kg: n.weights?.at(-1)?.kg ?? null, cm: i?.height_cm ?? null, age: ageOf(i?.birth_year), sex: i?.sex ?? null, activity: i?.activity ?? null };
        await openDraft(db, {
          key, member, first: cachedMember(member)?.profile?.name?.split(' ')[0] ?? 'esta persona', body, isNew: !n.plan,
          draft: n.plan ? draftFrom(n.plan) : newDraft(body, i?.goal ?? 'mantener'),
          allergies: i?.allergies ?? null,
          avoid: [i?.intolerances && `Le cae mal: ${i.intolerances}`, i?.preferences && `Prefiere: ${i.preferences}`].filter(Boolean).join('. ') || null,
        });
      } else {
        const t = template && template !== 'nueva' ? (await cloud.rpc<NutritionPlan[]>('gym_nutrition_templates')).find((x) => x.id === template) : undefined;
        await openDraft(db, { key, member: null, first: '', body: null, isNew: !t, draft: t ? draftFrom(t) : newDraft(null, 'bajar'), allergies: null, avoid: null });
      }
    } catch (x) {
      setError(friendlyError(x));
    }
  }, [db, key, member, template]);
  useEffect(() => {
    load();
  }, [load]);

  if (e?.key !== key) {
    return (
      <View style={{ ...column, padding: spacing[6], gap: spacing[3] }}>
        <Txt style={{ color: colors.inkMuted }}>{error ?? 'Cargando…'}</Txt>
        {error ? <Button title="Reintentar" onPress={load} /> : null}
      </View>
    );
  }
  return <Editor e={e} />;
}

function Editor({ e }: { e: Editing }) {
  const db = useSQLiteContext();
  const v = useCatalogVersion();
  const { draft: d, member, first } = e;
  const [saving, setSaving] = useState(false);
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState(false);
  const lookup = (id: string) => getFood(id, v);
  const totals = dayTotals(d.meals, lookup);
  const filled = d.meals.some((m) => m.options.some((o) => o.foods.length));
  const dirty = isDirty(e);
  const suggested = suggestFor(e.body, d.goal);
  const allergens = allergenWarnings(d.meals, e.allergies, lookup);
  const free = SLOTS.filter((s) => !d.meals.some((m) => m.slot === s.key));

  async function send() {
    setSaving(true);
    try {
      await cloud.rpc('trainer_save_nutrition_plan', { p_member: member, p_plan: readyDraft(d) });
      await closeDraft(db);
      router.back();
      if (member) notify('Plan enviado', `Le llega a ${first} la próxima vez que abra Fierro con internet.`);
    } catch (x) {
      const text = friendlyError(x);
      notify('No se pudo enviar', text.includes('conexión') ? 'Necesitas internet para mandarlo. Lo que armaste queda guardado aquí.' : text);
    } finally {
      setSaving(false);
    }
  }

  function check() {
    const w = [d, ...(d.rest_day ? [d.rest_day] : [])].map((g) => goalWarnings(g, { kg: e.body?.kg, resting: suggested?.resting ?? restingOf(e.body) }));
    if (w.some((x) => x.needsReason) && d.low_reason.trim().length < 5) {
      notify('Falta el motivo', 'Son menos de 1.200 calorías. Escribe por qué en “Metas del día”.');
      return;
    }
    const all = [...allergens.map((a) => `${slotName(a.slot)} trae ${a.names.join(' y ')}, y ${first} tiene alergia a: ${e.allergies}.`), ...new Set(w.flatMap((x) => x.warnings))];
    if (all.length) ask('Revisa antes de enviar', `${all.join('\n')}\n\n¿Seguro que va así?`, 'Sí, enviar', send, { cancelText: 'Volver a revisar' });
    else send();
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: member ? `Plan de ${first}` : e.isNew ? 'Nueva plantilla' : 'Plantilla',
          headerRight: () => <IconButton name="more" label="Más opciones del plan" onPress={() => setMenu(true)} />,
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ ...column, paddingBottom: spacing[8] }}>
        {e.restored && dirty ? (
          <Card style={{ marginHorizontal: spacing[4], marginTop: spacing[2] }} tone="brasa">
            <Txt>Aquí sigue lo que estabas armando. Todavía no se lo has {member ? 'enviado' : 'guardado'}.</Txt>
            <Button title="Descartar mis cambios" variant="ghost" style={{ alignSelf: 'flex-start' }} onPress={() => ask('¿Descartar tus cambios?', 'Vuelve a como estaba.', 'Descartar', () => resetDraft(db), { destructive: true })} />
          </Card>
        ) : null}

        {member ? null : (
          <View style={{ padding: spacing[4], paddingBottom: 0 }}>
            <Field label="Nombre de la plantilla" placeholder="Ej: Bajar grasa 1.800" value={d.name} onChangeText={(name) => updateDraft({ name })} maxLength={80} />
          </View>
        )}

        <SectionLabel>Metas del día</SectionLabel>
        <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
          <Row onPress={() => router.push('/plan/metas')} accessibilityRole="button" accessibilityLabel={`Metas del día: ${thousands(d.kcal)} calorías. Cambiar`} style={{ paddingVertical: spacing[3] }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="caption">{goalTitle(d.goal)}</Txt>
              <Txt variant="numero">{thousands(d.kcal)} <Txt style={{ color: colors.inkMuted }}>calorías</Txt></Txt>
              <Txt style={{ color: colors.inkMuted }}>{d.protein_g} g de proteína · {d.carbs_g} g de carbohidratos · {d.fat_g} g de grasa</Txt>
              <Txt variant="caption">
                {[d.water_ml ? `Agua: ${formatNumber(d.water_ml / 1000, 2)} litros` : null, d.rest_day ? `Sin entreno: ${thousands(d.rest_day.kcal)} calorías` : null].filter(Boolean).join(' · ')}
              </Txt>
            </View>
            <Icon name="right" color={colors.inkMuted} />
          </Row>
        </View>
        {e.isNew && suggested && !dirty ? (
          <Txt variant="caption" style={{ marginHorizontal: spacing[4], marginTop: spacing[2] }}>Sugeridas por la app con los datos de {first}. Cámbialas si quieres.</Txt>
        ) : suggested && Math.abs(suggested.kcal - d.kcal) > suggested.kcal * 0.1 ? (
          <Txt variant="caption" style={{ marginHorizontal: spacing[4], marginTop: spacing[2], color: colors.casi }}>Con los datos de {first} la app sugiere {thousands(suggested.kcal)} calorías.</Txt>
        ) : null}

        <SectionLabel>Comidas</SectionLabel>
        <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
          {sortMeals(d.meals).map((m, i) => (
            <View key={m.slot}>
              {i ? <Divider /> : null}
              <MealRow meal={m} v={v} allergen={allergens.some((a) => a.slot === m.slot)} />
            </View>
          ))}
          {free.length ? (
            <>
              {d.meals.length ? <Divider /> : null}
              <Row onPress={() => setAdding(true)} accessibilityRole="button">
                <Icon name="plus" color={colors.brasa} />
                <Txt variant="bodyStrong" style={{ color: colors.brasa }}>Agregar comida</Txt>
              </Row>
            </>
          ) : null}
        </View>
        {e.isNew && !filled ? <Button title="Empezar con una plantilla" icon="list" variant="ghost" style={{ marginHorizontal: spacing[4], marginTop: spacing[2], alignSelf: 'flex-start' }} onPress={() => router.push({ pathname: '/plan/plantillas', params: { use: '1' } })} /> : null}

        <SectionLabel>Lo demás</SectionLabel>
        <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
          <LinkRow icon="pill" title="Suplementos" detail={d.supplements.map((s) => s.name).join(', ') || 'Ninguno'} onPress={() => router.push('/plan/suplementos')} />
        </View>
        <View style={{ padding: spacing[4] }}>
          <Field label={member ? `Nota para ${first}` : 'Nota para el miembro'} placeholder="Ej: un domingo al mes come libre. Si te da hambre, más ensalada." multiline value={d.notes} onChangeText={(notes) => updateDraft({ notes })} maxLength={2000} />
        </View>
      </ScrollView>

      <BottomBar>
        {filled ? <PlanTotals totals={totals} goals={d} /> : null}
        <Button
          title={member ? (e.isNew ? `Enviar a ${first}` : 'Enviar cambios') : 'Guardar plantilla'}
          variant="primary"
          loading={saving}
          disabled={!filled || (!e.isNew && !dirty) || (!member && !d.name.trim())}
          onPress={check}
        />
      </BottomBar>

      <Sheet visible={adding} onClose={() => setAdding(false)} title="¿Cuál comida?">
        {free.map((s) => (
          <LinkRow
            key={s.key}
            title={s.name}
            detail={timeText(s.time)}
            onPress={() => {
              updateDraft((x) => ({ ...x, meals: [...x.meals, emptyMeal(s.key)] }));
              setAdding(false);
              afterClose(() => router.push({ pathname: '/plan/comida', params: { slot: s.key } }));
            }}
          />
        ))}
      </Sheet>
      <Sheet visible={menu} onClose={() => setMenu(false)} title={member ? `Plan de ${first}` : 'Plantilla'}>
        <LinkRow icon="list" title="Usar una plantilla" detail="Reemplaza las comidas y las metas de este plan" onPress={() => { setMenu(false); afterClose(() => router.push({ pathname: '/plan/plantillas', params: { use: '1' } })); }} />
        {member && filled ? <LinkRow icon="download" title="Guardar como plantilla" detail="Para usarlo con otras personas del gimnasio" onPress={() => { setMenu(false); afterClose(() => setNaming(true)); }} /> : null}
      </Sheet>
      <Sheet visible={naming} onClose={() => setNaming(false)} title="Guardar como plantilla">
        {naming ? <SaveTemplate e={e} onClose={() => setNaming(false)} /> : null}
      </Sheet>
    </View>
  );
}

const restingOf = (b: BodyData | null) => (b?.kg && b.cm && b.age && b.sex ? restingKcal({ kg: b.kg, cm: b.cm, age: b.age, sex: b.sex }) : null);

function MealRow({ meal, v, allergen }: { meal: PlanMeal; v: number; allergen: boolean }) {
  const lookup = (id: string) => getFood(id, v);
  const a = meal.options.find((o) => o.foods.length);
  const uneven = unevenOptions(meal, lookup);
  const extra = meal.options.filter((o) => o.foods.length).length - 1;
  const names = a?.foods.map((f) => lookup(f.id)?.name ?? 'Alimento').join(', ');
  return (
    <Row onPress={() => router.push({ pathname: '/plan/comida', params: { slot: meal.slot } })} accessibilityRole="button" accessibilityLabel={`${slotName(meal.slot)}. ${names ?? 'Sin alimentos'}`}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">{slotName(meal.slot)}{meal.time ? <Txt style={{ color: colors.inkMuted }}> · {timeText(meal.time)}</Txt> : null}</Txt>
        <Txt variant="caption" numberOfLines={2} style={a ? undefined : { color: colors.brasa }}>{names ?? 'Agrégale alimentos'}</Txt>
        {allergen ? <Txt variant="caption" style={{ color: colors.lejos }}>Ojo: trae algo de su alergia</Txt> : null}
        {extra > 0 ? <Txt variant="caption" style={uneven.length ? { color: colors.casi } : undefined}>{extra === 1 ? 'Con otra opción' : `Con ${extra} opciones más`}{uneven.length ? ', pero no dan parecido' : ''}</Txt> : null}
      </View>
      {a ? <Txt style={{ color: colors.inkMuted, fontVariant: ['tabular-nums'] }}>{thousands(totalsOf(a.foods, lookup).kcal)} cal</Txt> : null}
      <Icon name="right" color={colors.inkMuted} />
    </Row>
  );
}

function SaveTemplate({ e, onClose }: { e: Editing; onClose: () => void }) {
  const [name, setName] = useState(planName(e.draft));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const { id: _id, ...plan } = readyDraft(e.draft);
      await cloud.rpc('trainer_save_nutrition_plan', { p_member: null, p_plan: { ...plan, name: name.trim(), notes: '' } });
      onClose();
      afterClose(() => notify('Plantilla guardada', 'La encuentras en ⋯ → Usar una plantilla.'));
    } catch (x) {
      const text = friendlyError(x);
      notify('No se pudo guardar', text.includes('conexión') ? 'Necesitas internet para esto.' : text);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ paddingHorizontal: spacing[4], paddingBottom: spacing[2], gap: spacing[4] }}>
      <Field label="Nombre" hint={`Se guardan las metas, las comidas y los suplementos. La nota para ${e.first} no.`} value={name} onChangeText={setName} maxLength={80} style={{ backgroundColor: colors.acero }} />
      <Button title="Guardar plantilla" variant="primary" disabled={!name.trim()} loading={busy} onPress={save} />
    </View>
  );
}
