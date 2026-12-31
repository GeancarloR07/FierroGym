import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MediaBox } from '@/components/exercise-media';
import { LocalVideo } from '@/components/gym-video';
import { Button, Card, LinkRow, Txt } from '@/components/ui';
import { useNewVideo, VideoButtons } from '@/components/video-picker';
import { currentGym, getExercise, gymMediaFor } from '@/data/exercises';
import { removeGymFiles, uploadExerciseVideo } from '@/gym/media';
import { useCatalogVersion } from '@/gym/version';
import { notify } from '@/lib/ask';
import { resolveMedia } from '@/lib/media';
import { cachedMember, rememberMember } from '@/state/member-cache';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, column, radius, spacing } from '@/theme';

/** El video de un ejercicio solo para una persona: ponerlo, dejarla sin video o volver al del gimnasio. */
export default function VideoMiembro() {
  const { member, exercise } = useLocalSearchParams<{ member: string; exercise: string }>();
  const insets = useSafeAreaInsets();
  const v = useCatalogVersion();
  const picker = useNewVideo();
  const [busy, setBusy] = useState<string | null>(null);
  const gym = currentGym();
  const ex = getExercise(exercise, v);
  const detail = cachedMember(member);
  const first = detail?.profile?.name?.split(' ')[0] ?? 'esta persona';

  if (!gym || !ex || !detail) {
    return <Txt style={{ padding: spacing[6], color: colors.inkMuted }}>Abre primero la ficha del miembro.</Txt>;
  }
  const row = detail.media?.find((m) => m.exercise_id === exercise);
  const shown = row ? resolveMedia({ hidden: false, mine: row, gym: null, base: null, gif: false }) : gymMediaFor(exercise, v);

  async function run(label: string, fn: () => Promise<{ replaced: string[] }>, done: string) {
    setBusy(label);
    try {
      const r = await fn();
      await removeGymFiles(r.replaced ?? []);
      // La ficha se vuelve a pedir para que la lista quede al día.
      rememberMember(member, await cloud.rpc('member_detail', { p_member: member }));
      notify(done, `Le llega a ${first} la próxima vez que abra Fierro con internet.`);
      router.back();
    } catch (e) {
      const text = friendlyError(e);
      notify('No se pudo guardar', text.includes('conexión') ? `Necesitas internet para cambiar el video de ${first}.` : text);
    } finally {
      setBusy(null);
    }
  }
  const set = (patch: Record<string, unknown>) => cloud.rpc<{ replaced: string[] }>('trainer_set_member_media', { p_members: [member], p_exercise_id: exercise, p_patch: patch });

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: `Video para ${first}` }} />
      <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[3], paddingBottom: 140 + insets.bottom }}>
        <Txt variant="titulo">{ex.name}</Txt>
        {picker.uri ? <LocalVideo uri={picker.uri} /> : <MediaBox id={exercise} media={shown} empty={row ? `${first} no ve video en este ejercicio.` : undefined} />}
        <Txt variant="caption" style={{ textAlign: 'center' }}>
          {picker.uri ? `Así lo verá ${first}. Nadie más.` : row ? (row.media_off ? '' : `Este video solo lo ve ${first}.`) : `Esto es lo que ${first} ve ahora, igual que todos.`}
        </Txt>
        <VideoButtons again={!!picker.uri || !!row?.video_path} onPick={picker.pick} />
        {picker.uri ? (
          <Button title="Descartar el video nuevo" icon="undo" variant="ghost" onPress={picker.clear} style={{ alignSelf: 'flex-start' }} />
        ) : (
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden', borderRadius: radius.lg }}>
            {!row?.media_off ? (
              <LinkRow icon="hidden" title={`Dejar a ${first} sin video aquí`} onPress={() => run('Guardando…', () => set({ media_off: true }), 'Listo')} />
            ) : null}
            {row ? (
              <LinkRow
                icon="undo"
                title="Volver al del gimnasio"
                onPress={() => run('Guardando…', () => cloud.rpc('trainer_clear_member_media', { p_members: [member], p_exercise_id: exercise }), 'Listo')}
              />
            ) : null}
          </Card>
        )}
      </ScrollView>
      {picker.uri || busy ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
          <View style={{ ...column, gap: spacing[2] }}>
            {busy ? <Txt variant="caption" style={{ textAlign: 'center' }}>{busy}</Txt> : null}
            <Button
              title={`Guardar para ${first}`}
              variant="primary"
              loading={!!busy}
              onPress={() => run('Subiendo video…', async () => set(await uploadExerciseVideo(gym.id, exercise, picker.uri!)), 'Video enviado')}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing[4], paddingTop: spacing[3],
    backgroundColor: colors.carbon, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.acero,
  },
});
