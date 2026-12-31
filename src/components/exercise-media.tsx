import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, View } from 'react-native';

import { currentGym, getExercise, gifUrl, MEDIA_ATTRIBUTION, mediaFor, thumbFor } from '@/data/exercises';
import { hideMedia } from '@/gym/catalog';
import { useCatalogVersion } from '@/gym/version';
import type { ResolvedMedia } from '@/lib/media';
import { colors, radius, spacing } from '@/theme';
import { GifMedia, GymVideo } from './gym-video';
import { Button, Icon, LinkRow, Txt } from './ui';

/** El video de un ejercicio para esta persona: el que le toque según `lib/media.ts`. */
export function ExerciseMedia({ id }: { id: string }) {
  const db = useSQLiteContext();
  const v = useCatalogVersion();
  const media = mediaFor(id, v);
  if (media.source === 'oculto') {
    return (
      <NoMedia icon="hidden" text="Ocultaste este video.">
        <Button title="Mostrar" style={{ backgroundColor: colors.acero }} onPress={() => hideMedia(db, id, false)} />
      </NoMedia>
    );
  }
  const caption =
    media.source === 'persona' ? 'Tu entrenador lo puso para ti'
      : media.source === 'gimnasio' ? `Grabado en ${currentGym()?.name ?? 'tu gimnasio'}`
        : media.source === 'gif' ? MEDIA_ATTRIBUTION : null;
  return (
    <View style={{ gap: spacing[1] }}>
      <MediaBox id={id} media={media} />
      {caption ? <Txt variant="caption" style={{ textAlign: 'center' }}>{caption}</Txt> : null}
    </View>
  );
}

/** Opción de ⋯: ocultar o volver a mostrar el video, solo para esta persona. */
export function HideVideoRow({ id, onDone }: { id: string; onDone: () => void }) {
  const db = useSQLiteContext();
  const v = useCatalogVersion();
  const { source } = mediaFor(id, v);
  if (source === 'nada') return null;
  const hidden = source === 'oculto';
  return (
    <LinkRow
      icon={hidden ? 'video' : 'hidden'}
      title={hidden ? 'Mostrar el video' : 'Ocultar el video'}
      detail={hidden ? undefined : 'Solo para ti. Lo recuperas cuando quieras'}
      onPress={() => {
        onDone();
        hideMedia(db, id, !hidden);
      }}
    />
  );
}

/** Pinta un video ya resuelto (también lo usan los editores para mostrar lo que hay). */
export function MediaBox({ id, media, empty = 'Este ejercicio todavía no tiene video.' }: { id: string; media: ResolvedMedia; empty?: string }) {
  const v = useCatalogVersion();
  const ex = getExercise(id, v);
  if (media.video) return <GymVideo video={media.video} label={`Video de ${ex?.name ?? 'el ejercicio'}`} />;
  if (media.source === 'gif' && ex) return <GifMedia uri={gifUrl(ex)} placeholder={thumbFor(id, v)} label={`Demostración de ${ex.name}`} />;
  return <NoMedia icon="dumbbell" text={empty} />;
}

export function NoMedia({ icon, text, children }: { icon: 'dumbbell' | 'hidden' | 'video'; text: string; children?: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={36} color={colors.inkMuted} />
      <Txt variant="caption" style={{ textAlign: 'center' }}>{text}</Txt>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    width: '100%',
    maxWidth: 380,
    alignSelf: 'center',
    minHeight: 160,
    padding: spacing[4],
    borderRadius: radius.lg,
    backgroundColor: colors.yunque,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
  },
});
