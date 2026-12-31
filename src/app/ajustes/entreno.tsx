import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { Chip, LinkRow, Option, SectionLabel, SwitchRow, Txt } from '@/components/ui';
import { EXPERIENCE_LABEL, formatClock, recommendedRest, type Experience } from '@/lib/rest';
import type { Unit } from '@/lib/units';
import type { WarmupMode } from '@/lib/warmup';
import { getHiddenMedia } from '@/db/repo';
import { useLoad, useSettings } from '@/state/settings';
import { column, spacing } from '@/theme';

const WARMUP_OPTIONS: { mode: WarmupMode; title: string; detail: string }[] = [
  { mode: 'auto', title: 'Sugerirlas', detail: 'La app propone hasta 2, según el peso de hoy' },
  { mode: 'manual', title: 'Solo cuando yo las agregue', detail: 'En las opciones (⋯) del ejercicio' },
  { mode: 'off', title: 'Nunca', detail: 'No aparecen en el entreno' },
];

export default function AjustesEntreno() {
  const { settings, update } = useSettings();
  const db = useSQLiteContext();
  const { data: hidden } = useLoad(() => getHiddenMedia(db), [db]);
  if (!settings) return null;
  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: spacing[8] * 2 }}>
      <SectionLabel style={{ paddingTop: spacing[2] }}>¿Cuántos días a la semana?</SectionLabel>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4], flexWrap: 'wrap' }}>
        {[2, 3, 4, 5, 6].map((n) => (
          <Chip key={n} label={`${n} días`} selected={settings.weeklyGoal === n} onPress={() => update('weekly_goal', String(n))} />
        ))}
      </View>
      <Note>Cada semana que cumplas suma a tu racha.</Note>

      <SectionLabel>¿En qué pesas?</SectionLabel>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        {(['kg', 'lb'] as Unit[]).map((u) => (
          <View key={u} style={{ flex: 1 }}>
            <Option title={u === 'kg' ? 'Kilos' : 'Libras'} selected={settings.unit === u} onPress={() => update('unit', u)} />
          </View>
        ))}
      </View>
      <Note>Solo para las pesas. Tu peso corporal siempre va en kilos.</Note>

      <SectionLabel>¿Cuánto llevas entrenando?</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        {(Object.keys(EXPERIENCE_LABEL) as Experience[]).map((k) => (
          <Option
            key={k}
            title={EXPERIENCE_LABEL[k].title}
            detail={`Descansos de ${formatClock(recommendedRest('comp', k))} en los pesados y ${formatClock(recommendedRest('iso', k))} en los demás`}
            selected={settings.experience === k}
            onPress={() => update('experience', k)}
          />
        ))}
      </View>

      <SectionLabel>Series de aproximación</SectionLabel>
      <View style={{ paddingHorizontal: spacing[4], gap: spacing[2] }}>
        {WARMUP_OPTIONS.map((o) => (
          <Option key={o.mode} title={o.title} detail={o.detail} selected={settings.warmupMode === o.mode} onPress={() => update('warmup_mode', o.mode)} />
        ))}
      </View>
      <Note>Son más livianas, para llegar listo al peso de trabajo. No cuentan para tus récords. Si tu entrenador fijó otra cosa en un ejercicio, eso manda.</Note>

      <SectionLabel>Más</SectionLabel>
      <SwitchRow
        title="Anotar cuántas te quedaban"
        detail="En cada serie, las repeticiones que habrías podido hacer de más (0 = no salía ni una)"
        value={settings.trackRir}
        onChange={(v) => update('track_rir', v ? '1' : '0')}
      />
      <LinkRow title="Videos ocultos" detail={hidden?.length ? `${hidden.length} ${hidden.length === 1 ? 'ejercicio' : 'ejercicios'}` : 'Ninguno'} onPress={() => router.push('/ajustes/videos')} />
    </ScrollView>
  );
}

function Note({ children }: { children: string }) {
  return <Txt variant="caption" style={{ paddingHorizontal: spacing[4], paddingTop: spacing[2] }}>{children}</Txt>;
}
