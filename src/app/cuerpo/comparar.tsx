import { useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BeforeAfter } from '@/components/before-after';
import { Chip, SectionLabel, Txt } from '@/components/ui';
import { listPhotoSessions, POSES, type Pose } from '@/db/progress';
import { photoUri } from '@/lib/photos';
import { useLoad } from '@/state/settings';
import { spacing } from '@/theme';

const fmt = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: '2-digit' });

export default function Comparar() {
  const params = useLocalSearchParams<{ a?: string; b?: string }>();
  const db = useSQLiteContext();
  const { data: sessions } = useLoad(() => listPhotoSessions(db), [db]);
  const [pose, setPose] = useState<Pose>('front');
  const [a, setA] = useState<string | null>(params.a ?? null);
  const [b, setB] = useState<string | null>(params.b ?? null);
  if (!sessions || sessions.length === 0) return null;

  // Por defecto: la primera contra la última.
  const A = sessions.find((s) => s.id === a) ?? sessions[0];
  const B = sessions.find((s) => s.id === b) ?? sessions.at(-1)!;
  const days = Math.round((new Date(B.takenAt).getTime() - new Date(A.takenAt).getTime()) / 86400000);

  return (
    <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[3], paddingBottom: spacing[8] * 2 }}>
      <View style={{ flexDirection: 'row', gap: spacing[2] }}>
        {POSES.map((p) => (
          <Chip key={p.key} label={p.label} selected={pose === p.key} onPress={() => setPose(p.key)} />
        ))}
      </View>
      {A.photos[pose] && B.photos[pose] ? (
        <BeforeAfter before={photoUri(A.photos[pose]!)} after={photoUri(B.photos[pose]!)} beforeLabel={fmt(A.takenAt)} afterLabel={fmt(B.takenAt)} />
      ) : (
        <Txt>Falta la foto de {POSES.find((p) => p.key === pose)?.label.toLowerCase()} en una de las dos fechas.</Txt>
      )}
      <Txt variant="caption">{days > 0 ? `${days} días de diferencia. ` : ''}Arrastra la línea para comparar.</Txt>

      <SectionLabel style={{ paddingHorizontal: 0 }}>Antes</SectionLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[2] }}>
        {sessions.map((s) => (
          <Chip key={s.id} label={fmt(s.takenAt)} selected={s.id === A.id} onPress={() => setA(s.id)} />
        ))}
      </ScrollView>
      <SectionLabel style={{ paddingHorizontal: 0 }}>Después</SectionLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing[2] }}>
        {sessions.map((s) => (
          <Chip key={s.id} label={fmt(s.takenAt)} selected={s.id === B.id} onPress={() => setB(s.id)} />
        ))}
      </ScrollView>
    </ScrollView>
  );
}
