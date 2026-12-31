import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AccessSheet } from '@/components/access-sheet';
import { NutritionFollow } from '@/components/nutrition-follow';
import { PHOTO_MODES, PhotoModeSheet } from '@/components/photo-mode-sheet';
import { Button, Card, Divider, LinkRow, SectionLabel, Txt } from '@/components/ui';
import { ACTIVITIES, ageOf, bogotaDay, dayText, diffDays, goalTitle, isActive, slotName, sortMeals, thousands, type Intake, type NutritionPlan, type StaffAccess } from '@/lib/nutrition';
import { formatNumber } from '@/lib/units';
import { cachedNutrition, rememberNutrition, type MemberNutrition } from '@/nutrition/member';
import { cachedMember } from '@/state/member-cache';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, column, radius, spacing } from '@/theme';

/** La alimentación de un miembro, vista por su entrenador: acceso, datos, plan y cómo va. */
export default function AlimentacionMiembro() {
  const { member } = useLocalSearchParams<{ member: string }>();
  const insets = useSafeAreaInsets();
  const first = cachedMember(member)?.profile?.name?.split(' ')[0] ?? 'esta persona';
  const [d, setD] = useState<MemberNutrition | null>(cachedNutrition(member) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [photos, setPhotos] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await cloud.rpc<MemberNutrition>('member_nutrition', { p_member: member });
      rememberNutrition(member, r);
      setD(r);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [member]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!d) {
    return (
      <View style={{ ...column, padding: spacing[6], gap: spacing[3] }}>
        <Stack.Screen options={{ title: `Alimentación de ${first}` }} />
        <Txt style={{ color: colors.inkMuted }}>{error ?? 'Cargando…'}</Txt>
        {error ? <Button title="Reintentar" onPress={load} /> : null}
      </View>
    );
  }

  const today = bogotaDay();
  const active = isActive(d.access, today);
  const left = d.access.until ? diffDays(today, d.access.until) : null;

  // Con el plan andando y sin vencer pronto, el acceso es un renglón: lo primero es cómo va.
  const calm = active && !!d.consent && !!d.plan && left! > 7;
  const links = [
    active && d.plan ? <LinkRow key="fotos" icon="camera" title="Fotos de las comidas" detail={photoDetail(d.access)} onPress={() => setPhotos(true)} /> : null,
    calm ? <LinkRow key="acceso" icon="calendar" title={`Activa hasta el ${dayText(d.access.until!, today)}`} detail={d.access.note ? `Tu nota: ${d.access.note}` : 'Renovar o quitar'} onPress={() => setSheet(true)} /> : null,
  ].filter((x) => x != null);
  const plan = (
    <>
      {active && (d.consent || d.plan) ? <PlanCard plan={d.plan} first={first} today={today} onOpen={() => router.push({ pathname: '/plan', params: { member } })} /> : null}
      {links.length ? (
        <View style={{ marginHorizontal: spacing[4], marginTop: spacing[2], borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.yunque }}>
          {links.map((l, i) => <View key={l.key}>{i ? <Divider /> : null}{l}</View>)}
        </View>
      ) : null}
    </>
  );

  return (
    <ScrollView
      contentContainerStyle={{ ...column, paddingBottom: insets.bottom + spacing[8] }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.brasa} />}>
      <Stack.Screen options={{ title: `Alimentación de ${first}` }} />
      {calm ? null : (
        <Card style={{ marginHorizontal: spacing[4], marginTop: spacing[2] }}>
          <Txt variant="subtitulo">{active ? `Activa hasta el ${dayText(d.access.until!, today)}` : d.access.until && left! < 0 ? `Venció el ${dayText(d.access.until, today)}` : 'No está activada'}</Txt>
          <Txt style={{ color: colors.inkMuted }}>
            {active ? (left! <= 7 ? `${left === 0 ? 'Vence hoy' : left === 1 ? 'Vence mañana' : `Vence en ${left} días`}. ` : '') + 'Al vencer se le esconde sola.' : `Al activarla, a ${first} le aparece la pestaña Nutrición.`}
          </Txt>
          {d.access.note ? <Txt variant="caption">Tu nota: {d.access.note}</Txt> : null}
          <Button title={active ? 'Renovar o quitar' : 'Activar'} variant={active ? 'secondary' : 'primary'} style={active ? { backgroundColor: colors.acero } : undefined} onPress={() => setSheet(true)} />
        </Card>
      )}

      {active && !d.consent ? (
        <Card style={{ marginHorizontal: spacing[4], marginTop: spacing[3] }}>
          <Txt variant="bodyStrong">{first} todavía no ha enviado sus datos</Txt>
          <Txt style={{ color: colors.inkMuted }}>La app se los pide en la pestaña Nutrición: estatura, objetivo, alergias y horarios.</Txt>
        </Card>
      ) : null}
      {active && d.consent && d.plan ? <NutritionFollow d={d} plan={d.plan} first={first}>{plan}</NutritionFollow> : plan}
      {d.intake ? <IntakeCard intake={d.intake} kg={d.weights?.at(-1)?.kg ?? null} first={first} /> : null}

      <PhotoModeSheet visible={photos} onClose={() => setPhotos(false)} member={member} access={d.access} slots={d.plan ? sortMeals(d.plan.meals).map((m) => m.slot) : []} onDone={(access) => setD({ ...d, access })} />
      <AccessSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        member={member}
        first={first}
        access={d.access}
        onDone={(access: StaffAccess) => {
          setD({ ...d, access });
          load();
        }}
      />
    </ScrollView>
  );
}

function photoDetail(a: StaffAccess) {
  if (a.photo_mode === 'required') return `Se la pides en: ${(a.photo_slots ?? []).map((s) => slotName(s).toLowerCase()).join(', ')}`;
  return PHOTO_MODES.find((m) => m.key === (a.photo_mode ?? 'off'))!.title;
}

function PlanCard({ plan, first, today, onOpen }: { plan: NutritionPlan | null; first: string; today: string; onOpen: () => void }) {
  return (
    <>
      <SectionLabel>Plan</SectionLabel>
      <Card style={{ marginHorizontal: spacing[4] }}>
        {plan ? (
          <>
            <View style={{ gap: 2 }}>
              <Txt variant="bodyStrong">{plan.name}</Txt>
              <Txt>{thousands(plan.kcal)} calorías · {plan.protein_g} g de proteína</Txt>
              <Txt style={{ color: colors.inkMuted }}>{sortMeals(plan.meals).map((m) => slotName(m.slot)).join(', ')}</Txt>
              <Txt variant="caption">Lo hizo {plan.author_name || 'el equipo'} · cambió el {dayText(bogotaDay(Date.parse(plan.updated_at)), today)}</Txt>
            </View>
            <Button title="Editar el plan" icon="edit" style={{ backgroundColor: colors.acero }} onPress={onOpen} />
          </>
        ) : (
          <>
            <Txt>{first} ya envió sus datos y está esperando su plan. La app te sugiere las metas y suma las calorías por ti.</Txt>
            <Button title="Armar el plan" variant="primary" onPress={onOpen} />
          </>
        )}
      </Card>
    </>
  );
}

function IntakeCard({ intake, kg, first }: { intake: Intake; kg: number | null; first: string }) {
  const rows = [
    ['Objetivo', goalTitle(intake.goal)],
    ['Se mueve', ACTIVITIES.find((a) => a.key === intake.activity)?.title],
    ['Alergias', intake.allergies],
    ['Le cae mal', intake.intolerances],
    ['Prefiere', intake.preferences],
    ['Horarios', intake.schedule],
    ['Presupuesto', intake.budget],
    ['Salud', intake.conditions],
  ].filter((r): r is [string, string] => !!r[1]);
  return (
    <>
      <SectionLabel>Datos de {first}</SectionLabel>
      <Card style={{ marginHorizontal: spacing[4] }}>
        <Txt variant="bodyStrong">
          {[intake.sex === 'm' ? 'Hombre' : intake.sex === 'f' ? 'Mujer' : null, intake.birth_year ? `${ageOf(intake.birth_year)} años` : null, intake.height_cm ? `${formatNumber(intake.height_cm, 0)} cm` : null, kg ? `${formatNumber(kg)} kg` : null].filter(Boolean).join(' · ')}
        </Txt>
        {rows.map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', gap: spacing[3] }}>
            <Txt style={{ color: colors.inkMuted, width: 96 }}>{k}</Txt>
            <Txt style={{ flex: 1 }}>{v}</Txt>
          </View>
        ))}
      </Card>
    </>
  );
}
