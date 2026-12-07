import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, View } from 'react-native';

import { Button, Empty, SectionLabel, Tap, Txt } from '@/components/ui';
import { deletePhotoSession, listPhotoSessions, POSES } from '@/db/progress';
import { deletePhotoFiles, photoUri } from '@/lib/photos';
import { useLoad } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';
import { ask } from '@/lib/ask';

export default function Fotos() {
  const db = useSQLiteContext();
  const { data: sessions, reload } = useLoad(() => listPhotoSessions(db), [db]);
  if (!sessions) return null;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: spacing[8] * 2 }}>
      <View style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}>
        <Button title="Tomar fotos" variant="primary" icon="camera" onPress={() => router.push('/cuerpo/camara')} style={{ flex: 1 }} />
        {sessions.length >= 2 ? (
          // Efecto por defecto: compara la primera con la última, sin elegir nada.
          <Button title="Comparar" icon="swap" onPress={() => router.push('/cuerpo/comparar')} style={{ flex: 1 }} />
        ) : null}
      </View>
      <Txt variant="caption" style={{ padding: spacing[4] }}>
        Se guardan solo dentro de Fierro, en tu celular. No van a la galería ni a internet.
      </Txt>

      {sessions.length === 0 ? (
        <Empty title="Sin fotos todavía" detail="Tómate 3 fotos (frente, perfil y espalda). En unas semanas las comparas y ves el cambio que el espejo no te muestra." />
      ) : (
        [...sessions].reverse().map((s) => (
          <View key={s.id}>
            <SectionLabel>{new Date(s.takenAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}</SectionLabel>
            <Tap
              onLongPress={() =>
                ask('¿Borrar estas fotos?', 'Se borran del celular. No se puede deshacer.', 'Borrar', async () => {
                  deletePhotoFiles(await deletePhotoSession(db, s.id));
                  reload();
                }, { destructive: true })
              }
              onPress={() => router.push({ pathname: '/cuerpo/comparar', params: { b: s.id } })}
              style={{ flexDirection: 'row', gap: spacing[2], paddingHorizontal: spacing[4] }}
              pressedStyle={{ opacity: 0.7 }}>
              {POSES.map((p) => (
                <View key={p.key} style={{ flex: 1, aspectRatio: 0.75, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.yunque }}>
                  {s.photos[p.key] ? (
                    <Image source={{ uri: photoUri(s.photos[p.key]!) }} style={{ flex: 1 }} contentFit="cover" accessibilityLabel={`Foto de ${p.label}`} />
                  ) : null}
                </View>
              ))}
            </Tap>
          </View>
        ))
      )}
      {sessions.length ? (
        <Txt variant="caption" style={{ padding: spacing[4] }}>
          Toca unas fotos para compararlas. Mantén presionado para borrarlas.
        </Txt>
      ) : null}
    </ScrollView>
  );
}
