import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Divider, Icon, SectionLabel, Txt } from '@/components/ui';
import { getExercise } from '@/data/exercises';
import { dayText } from '@/lib/nutrition';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, spacing } from '@/theme';

type Event = { at: string; action: string; actor: string; target: string | null; detail: Record<string, unknown> };

const ROLE: Record<string, string> = { member: 'miembro', trainer: 'entrenador', owner: 'dueño' };

/** Cada evento en una frase que se entiende sin saber nada técnico. */
function sentence(e: Event): { text: string; icon: 'group' | 'key' | 'shield' | 'edit' | 'video' | 'hidden' | 'note' | 'info' | 'food' } {
  const d = e.detail ?? {};
  const ex = typeof d.exercise_id === 'string' ? (d.name as string) || getExercise(d.exercise_id)?.name || 'un ejercicio' : '';
  switch (e.action) {
    case 'gym_created':
      return { text: `${e.actor} creó el gimnasio`, icon: 'group' };
    case 'joined':
      return { text: `${e.target ?? e.actor} entró como ${ROLE[String(d.role)] ?? 'miembro'}`, icon: 'group' };
    case 'left':
      return { text: `${e.actor} salió del gimnasio`, icon: 'group' };
    case 'removed':
      return { text: `${e.actor} sacó a ${e.target} del gimnasio`, icon: 'group' };
    case 'role_changed':
      return { text: `${e.actor} volvió ${ROLE[String(d.role)] ?? ''} a ${e.target}`, icon: 'shield' };
    case 'owner_changed':
      return { text: `${e.actor} le pasó el gimnasio a ${e.target}`, icon: 'shield' };
    case 'code_changed':
      return { text: `${e.actor} cambió el código de ${d.which === 'trainer' ? 'entrenadores' : 'miembros'}`, icon: 'key' };
    case 'member_viewed':
      return { text: `${e.actor} vio la ficha de ${e.target}`, icon: 'info' };
    case 'routine_assigned':
      return { text: `${e.actor} le mandó la rutina "${d.name ?? ''}" a ${e.target}`, icon: 'note' };
    case 'routine_removed':
      return { text: `${e.actor} le quitó una rutina a ${e.target}`, icon: 'note' };
    case 'exercise_saved':
      return {
        text: d.new ? `${e.actor} creó el ejercicio ${ex}` : d.video ? `${e.actor} cambió el video de ${ex}` : d.off ? `${e.actor} dejó sin video ${ex}` : d.hidden ? `${e.actor} ocultó ${ex}` : `${e.actor} editó ${ex}`,
        icon: d.video ? 'video' : d.hidden ? 'hidden' : 'edit',
      };
    case 'exercise_reset':
      return { text: `${e.actor} dejó ${ex || 'un ejercicio'} como venía`, icon: 'edit' };
    case 'member_video': {
      const who = e.target ?? `${d.count} miembros`;
      return { text: d.off ? `${e.actor} dejó sin video ${ex} para ${who}` : `${e.actor} puso un video de ${ex} para ${who}`, icon: 'video' };
    }
    case 'member_video_removed':
      return { text: `${e.actor} quitó el video propio de ${ex} a ${e.target ?? `${d.count} miembros`}`, icon: 'video' };
    case 'nutrition_access':
      return { text: d.enabled ? `${e.actor} le activó la alimentación a ${e.target} hasta el ${dayText(String(d.until))}` : `${e.actor} le quitó la alimentación a ${e.target}`, icon: 'food' };
    case 'nutrition_photos':
      return { text: `${e.actor} cambió las fotos de comidas de ${e.target}`, icon: 'food' };
    case 'nutrition_plan':
      return { text: `${e.actor} guardó el plan de alimentación de ${e.target}`, icon: 'food' };
    case 'nutrition_template':
      return { text: `${e.actor} guardó la plantilla "${d.name ?? ''}"`, icon: 'food' };
    case 'nutrition_template_removed':
      return { text: `${e.actor} borró una plantilla de alimentación`, icon: 'food' };
    case 'nutrition_viewed':
      return { text: `${e.actor} vio la alimentación de ${e.target}`, icon: 'info' };
    case 'food_saved':
      return { text: `${e.actor} guardó el alimento ${d.name || ''}`.trim(), icon: 'food' };
    case 'demo_media':
      return { text: `${e.actor} ${d.on ? 'prendió' : 'apagó'} los GIF de demostración`, icon: 'video' };
    case 'account_deleted':
      return { text: 'Alguien del gimnasio borró su cuenta', icon: 'group' };
    default:
      return { text: `${e.actor}: ${e.action}`, icon: 'info' };
  }
}

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });

/** Solo el dueño: quién entró, salió, vio fichas, mandó rutinas o cambió la biblioteca. */
export default function Actividad() {
  const insets = useSafeAreaInsets();
  const [events, setEvents] = useState<Event[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEvents(await cloud.rpc<Event[]>('gym_activity', { p_limit: 100 }));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Agrupado por día (ley de región común).
  const days: { day: string; items: Event[] }[] = [];
  for (const e of events ?? []) {
    const day = dayOf(e.at);
    if (days[days.length - 1]?.day !== day) days.push({ day, items: [] });
    days[days.length - 1].items.push(e);
  }

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: insets.bottom + spacing[8] }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.brasa} />}>
      <Txt variant="caption" style={{ padding: spacing[4] }}>
        Queda registrado quién vio la ficha de cada miembro, quién mandó rutinas y quién cambió la biblioteca. Solo tú lo ves.
      </Txt>
      {error ? <Txt style={{ paddingHorizontal: spacing[4], color: colors.brasa }}>{error}</Txt> : null}
      {events && events.length === 0 ? <Txt style={{ paddingHorizontal: spacing[4], color: colors.inkMuted }}>Todavía no hay actividad.</Txt> : null}
      {days.map((g) => (
        <View key={g.day}>
          <SectionLabel>{g.day}</SectionLabel>
          {g.items.map((e, i) => {
            const s = sentence(e);
            return (
              <View key={`${e.at}-${i}`}>
                {i > 0 ? <Divider /> : null}
                <View style={{ flexDirection: 'row', gap: spacing[3], paddingHorizontal: spacing[4], paddingVertical: spacing[3], alignItems: 'center' }}>
                  <Icon name={s.icon} color={colors.inkMuted} />
                  <Txt style={{ flex: 1 }}>{s.text}</Txt>
                  <Txt variant="caption">{timeOf(e.at)}</Txt>
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}
