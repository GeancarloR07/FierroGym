import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/theme';
import { Icon, Txt } from './ui';

export type RecordHit = { key: number; exercise: string; detail: string };

/**
 * El pico del entreno (regla del pico y el final): cuando rompes un récord, aparece en oro,
 * con un resorte suave. Es el único lugar donde la app usa oro. Se va sola en 3 s.
 */
export function RecordToast({ hit, onDone }: { hit: RecordHit | null; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!hit) return;
    const t = setTimeout(onDone, 3200);
    return () => clearTimeout(t);
  }, [hit, onDone]);
  if (!hit) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { top: insets.top + 56 }]}>
      <Animated.View key={hit.key} entering={ZoomIn.springify().damping(14)} exiting={FadeOut.duration(200)} style={styles.toast}
        accessibilityLiveRegion="assertive" accessibilityLabel={`Nuevo récord en ${hit.exercise}: ${hit.detail}`}>
        <Icon name="trophy" color={colors.onBrasa} size={26} />
        <View style={{ flex: 1 }}>
          <Txt variant="titulo" style={{ color: colors.onBrasa }}>
            Récord
          </Txt>
          <Txt variant="bodyStrong" style={{ color: colors.onBrasa }} numberOfLines={1}>
            {hit.exercise} · {hit.detail}
          </Txt>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing[4], right: spacing[4], zIndex: 10 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    backgroundColor: colors.oro,
    borderRadius: radius.lg,
    padding: spacing[4],
  },
});
