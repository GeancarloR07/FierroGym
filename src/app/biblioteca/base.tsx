import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MediaBox } from '@/components/exercise-media';
import { LocalVideo } from '@/components/gym-video';
import { Button, Card, LinkRow, Txt } from '@/components/ui';
import { useNewVideo, VideoButtons } from '@/components/video-picker';
import { baseExercise, baseMedia } from '@/data/exercises';
import { syncBase } from '@/gym/catalog';
import { removeGymFiles, uploadExerciseVideo } from '@/gym/media';
import { useCatalogVersion } from '@/gym/version';
import { ask, notify } from '@/lib/ask';
import { resolveMedia } from '@/lib/media';
import { notifyRemoteChange } from '@/sync/events';
import { useSync } from '@/sync/provider';
import { cloud, friendlyError } from '@/sync/supabase';
import { colors, column, radius, spacing } from '@/theme';

/** Solo el administrador de Fierro: el video de un ejercicio del catálogo base, para TODOS los gimnasios. */
export default function VideoBase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const v = useCatalogVersion();
  const { isAdmin } = useSync();
  const picker = useNewVideo();
  const [busy, setBusy] = useState<string | null>(null);
  const ex = baseExercise(id);
  if (!isAdmin || !ex) return <Txt style={{ padding: spacing[6], color: colors.inkMuted }}>Solo para el administrador de Fierro.</Txt>;
  const row = baseMedia(id, v);
  const shown = resolveMedia({ hidden: false, mine: null, gym: null, base: row, gif: !!ex.media });

  async function run(label: string, patch: () => Promise<Record<string, unknown>>) {
    setBusy(label);
    try {
      const r = await cloud.rpc<{ replaced: string[] }>('admin_set_base_media', { p_exercise_id: id, p_patch: await patch() });
      await removeGymFiles(r.replaced ?? [], 'catalogo');
      await syncBase(db, (since) => cloud.rpc('base_catalog', { p_since: since }));
      notifyRemoteChange();
      router.back();
    } catch (e) {
      const text = friendlyError(e);
      notify('No se pudo guardar', text.includes('conexión') ? 'Necesitas internet para cambiar el catálogo base.' : text);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Catálogo base' }} />
      <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[3], paddingBottom: 140 + insets.bottom }}>
        <Txt variant="titulo">{ex.name}</Txt>
        {picker.uri ? <LocalVideo uri={picker.uri} /> : <MediaBox id={id} media={shown} />}
        <Txt variant="caption" style={{ textAlign: 'center' }}>
          {picker.uri ? 'Así lo verán en todos los gimnasios.' : row?.video_path ? 'Video de Fierro para todos los gimnasios.' : row?.media_off ? 'Sin video en ningún gimnasio.' : 'GIF de demostración: reemplázalo antes de vender.'}
        </Txt>
        <VideoButtons again={!!picker.uri || !!row?.video_path} onPick={picker.pick} />
        {picker.uri ? (
          <Button title="Descartar el video nuevo" icon="undo" variant="ghost" onPress={picker.clear} style={{ alignSelf: 'flex-start' }} />
        ) : (
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden', borderRadius: radius.lg }}>
            {!row?.media_off ? (
              <LinkRow
                icon="hidden"
                title="Dejarlo sin video"
                detail="En todos los gimnasios que no tengan el suyo"
                onPress={() => ask('¿Dejarlo sin video?', `${ex.name} queda sin video en todos los gimnasios que no tengan el suyo.`, 'Dejarlo sin video', () => run('Guardando…', async () => ({ media_off: true })), { destructive: true })}
              />
            ) : null}
            {row ? <LinkRow icon="undo" title="Volver al GIF de demostración" onPress={() => run('Guardando…', async () => ({}))} /> : null}
          </Card>
        )}
      </ScrollView>
      {picker.uri || busy ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing[3] }]}>
          <View style={{ ...column, gap: spacing[2] }}>
            {busy ? <Txt variant="caption" style={{ textAlign: 'center' }}>{busy}</Txt> : null}
            <Button title="Guardar para todos los gimnasios" variant="primary" loading={!!busy} onPress={() => run('Subiendo video…', () => uploadExerciseVideo(null, id, picker.uri!))} />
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
