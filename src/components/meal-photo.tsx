import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMealPhoto } from '@/nutrition/photo';
import { colors, radius, spacing } from '@/theme';
import { Icon, IconButton, Tap, Txt } from './ui';

/** Miniatura de la foto de una comida; al tocarla se ve grande con su hora. */
export function MealPhoto({ path, title, detail, size = 56 }: { path: string; title: string; detail: string; size?: number }) {
  const [open, setOpen] = useState(false);
  const { uri } = useMealPhoto(path);
  return (
    <>
      <Tap onPress={() => setOpen(true)} style={[styles.thumb, { width: size, height: size }]} pressedStyle={{ opacity: 0.7 }} accessibilityRole="button" accessibilityLabel={`Ver la foto de ${title.toLowerCase()}. ${detail}`}>
        {uri ? <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" cachePolicy="memory" /> : <Icon name="camera" color={colors.inkMuted} />}
      </Tap>
      <PhotoViewer path={path} title={title} detail={detail} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** La foto en grande. No se guarda en el celular de quien la mira. */
export function PhotoViewer({ path, title, detail, visible, onClose }: { path: string; title: string; detail: string; visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {visible ? <Big path={path} title={title} detail={detail} onClose={onClose} /> : null}
    </Modal>
  );
}

function Big({ path, title, detail, onClose }: { path: string; title: string; detail: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { uri, failed } = useMealPhoto(path);
  return (
    <View style={{ flex: 1, backgroundColor: colors.carbon, paddingTop: insets.top + spacing[2], paddingBottom: insets.bottom + spacing[4], gap: spacing[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: spacing[4], paddingRight: spacing[2] }}>
        <View style={{ flex: 1 }}>
          <Txt variant="subtitulo">{title}</Txt>
          {detail ? <Txt variant="caption">{detail}</Txt> : null}
        </View>
        <IconButton name="close" label="Cerrar la foto" onPress={onClose} />
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {uri ? (
          <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="contain" cachePolicy="memory" accessibilityLabel={`Foto de ${title.toLowerCase()}`} />
        ) : (
          <Txt style={{ color: colors.inkMuted, padding: spacing[6], textAlign: 'center' }}>{failed ? 'La foto todavía no ha llegado. Sube cuando el celular tenga internet.' : 'Cargando…'}</Txt>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.acero, alignItems: 'center', justifyContent: 'center' },
});
