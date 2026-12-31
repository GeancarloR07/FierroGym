import type { ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, column, radius, spacing } from '@/theme';
import { IconButton, Txt } from './ui';

/** Hoja de opciones desde abajo: lo que se usa poco, a un toque y sin llenar la pantalla. */
export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.wrap}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Cerrar opciones" />
        <View style={[styles.card, { paddingBottom: insets.bottom + spacing[3] }]}>
          <View style={styles.head}>
            <Txt variant="subtitulo" style={{ flex: 1 }} numberOfLines={2}>{title}</Txt>
            <IconButton name="close" label="Cerrar" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Cierra la hoja y después hace lo demás: en iOS no se puede abrir algo encima mientras se cierra. */
export function afterClose(fn: () => void) {
  setTimeout(fn, Platform.OS === 'web' ? 0 : 320);
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  card: {
    ...column,
    maxHeight: '85%',
    backgroundColor: colors.yunque,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: spacing[2],
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], paddingLeft: spacing[4], paddingRight: spacing[2], paddingBottom: spacing[1] },
});
