import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { TabScreen } from '@/components/screen';
import { Badge, Button, Card, Divider, Empty, Row, SectionLabel, Txt } from '@/components/ui';
import { nutritionAlerts, type NutritionOverview } from '@/lib/nutrition';
import { useSync } from '@/sync/provider';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, spacing } from '@/theme';

export type MemberSummary = {
  user_id: string;
  name: string;
  role: 'member' | 'trainer' | 'owner';
  joined_at: string;
  last_workout_at: string | null;
  this_week: number;
  last_28: number;
  weekly_goal: number;
  unit: 'kg' | 'lb';
  records_14d: number;
  stalled: string[];
  assigned_routines: number;
};

const DAY = 86400000;
export function daysSince(iso: string | null) {
  return iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DAY) : null;
}

/** Qué le pasa a cada miembro, en palabras. La alerta más importante primero. */
export function alertsOf(m: MemberSummary, food?: NutritionOverview) {
  const out: { label: string; tone: 'brasa' | 'oro' | 'muted' }[] = [];
  const d = daysSince(m.last_workout_at);
  const joined = daysSince(m.joined_at) ?? 0;
  if (d == null && joined >= 3) out.push({ label: 'No ha entrenado', tone: 'brasa' });
  else if (d != null && d >= 7) out.push({ label: `Inactivo ${d} días`, tone: 'brasa' });
  if (m.stalled.length) out.push({ label: m.stalled.length === 1 ? 'Estancado en 1 ejercicio' : `Estancado en ${m.stalled.length}`, tone: 'brasa' });
  if (food) out.push(...nutritionAlerts(food));
  if (m.records_14d > 0) out.push({ label: m.records_14d === 1 ? '1 récord' : `${m.records_14d} récords`, tone: 'oro' });
  if (m.assigned_routines === 0 && m.role === 'member') out.push({ label: 'Sin rutina tuya', tone: 'muted' });
  return out;
}

function needsAttention(m: MemberSummary, food?: NutritionOverview) {
  const d = daysSince(m.last_workout_at);
  return (!!food && nutritionAlerts(food).some((a) => a.tone === 'brasa')) || (d == null && (daysSince(m.joined_at) ?? 0) >= 3) || (d != null && d >= 7) || m.stalled.length > 0;
}

/**
 * El equipo del entrenador: lo primero que ve es quién necesita atención
 * (dejó de ir o se estancó). Cada fila dice qué pasa sin abrirla.
 */
export default function Equipo() {
  const sync = useSync();
  const [list, setList] = useState<MemberSummary[] | null>(null);
  const [food, setFood] = useState<Map<string, NutritionOverview>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [members, nutrition] = await Promise.all([
        cloud.rpc<MemberSummary[]>('gym_overview'),
        // Aparte: si la nube no tiene la migración 0009, el equipo se ve igual.
        cloud.rpc<NutritionOverview[]>('gym_nutrition_overview').catch(() => []),
      ]);
      setList(members);
      setFood(new Map(nutrition.map((o) => [o.user_id, o])));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (sync.isStaff) load();
    }, [sync.isStaff, load]),
  );

  if (!sync.isStaff) {
    return (
      <TabScreen title="Equipo">
        <Empty title="Solo para entrenadores" detail="Únete a tu gimnasio con el código de entrenador para ver a tus miembros." />
      </TabScreen>
    );
  }

  const attention = (list ?? []).filter((m) => needsAttention(m, food.get(m.user_id)));
  const good = (list ?? []).filter((m) => !attention.includes(m) && (m.records_14d > 0 || m.this_week >= m.weekly_goal));
  const rest = (list ?? []).filter((m) => !attention.includes(m) && !good.includes(m));

  return (
    <TabScreen title="Equipo" refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.brasa} />}>
      <Txt variant="caption" style={{ paddingHorizontal: spacing[4] }}>
        {sync.membership?.name}
        {list ? ` · ${list.length} ${list.length === 1 ? 'persona' : 'personas'}` : ''}
      </Txt>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], paddingTop: spacing[3] }}>
        <Button title="Ejercicios y videos" icon="video" onPress={() => router.push('/biblioteca')} style={{ flex: 1 }} />
        <Button title="Invitar" icon="key" onPress={() => router.push('/mi-gym')} style={{ flex: 1 }} />
      </View>
      {error ? (
        <Card tone="brasa" style={{ margin: spacing[4] }}>
          <Txt style={{ color: colors.ink }}>{error.includes('conexión') ? 'Necesitas internet para ver a tus miembros.' : error}</Txt>
          <Button title="Reintentar" onPress={load} />
        </Card>
      ) : null}
      {list && list.length === 0 ? (
        <Empty title="Todavía no hay miembros" detail="Comparte el código de tu gimnasio: cada persona lo escribe al registrarse, o en Perfil → Mi gimnasio.">
          <Button title="Ver el código" variant="primary" onPress={() => router.push('/mi-gym')} />
        </Empty>
      ) : null}

      <Group title="Para estar pendiente" items={attention} food={food} />
      <Group title="Van bien" items={good} food={food} />
      <Group title="Todos los demás" items={rest} food={food} />
    </TabScreen>
  );
}

function Group({ title, items, food }: { title: string; items: MemberSummary[]; food: Map<string, NutritionOverview> }) {
  if (!items.length) return null;
  return (
    <>
      <SectionLabel>
        {title} · {items.length}
      </SectionLabel>
      {items.map((m, i) => {
        const d = daysSince(m.last_workout_at);
        const alerts = alertsOf(m, food.get(m.user_id));
        return (
          <View key={m.user_id}>
            {i > 0 ? <Divider /> : null}
            <Row onPress={() => router.push({ pathname: '/miembro/[id]', params: { id: m.user_id, name: m.name } })} accessibilityLabel={`${m.name}. ${alerts.map((a) => a.label).join(', ')}`}>
              <View style={{ flex: 1, gap: 4 }}>
                <Txt variant="bodyStrong">
                  {m.name}
                  {m.role !== 'member' ? <Txt variant="caption"> · {m.role === 'owner' ? 'dueño' : 'entrenador'}</Txt> : null}
                </Txt>
                <Txt variant="caption">
                  {d == null ? 'Sin entrenos todavía' : d === 0 ? 'Entrenó hoy' : d === 1 ? 'Entrenó ayer' : `Último entreno hace ${d} días`} · {m.this_week} de {m.weekly_goal} esta semana
                </Txt>
                {alerts.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {alerts.map((a) => (
                      <Badge key={a.label} label={a.label} tone={a.tone} />
                    ))}
                  </View>
                ) : null}
              </View>
            </Row>
          </View>
        );
      })}
    </>
  );
}
