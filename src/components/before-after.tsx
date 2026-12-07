import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { colors, radius } from '@/theme';
import { Txt } from './ui';

/**
 * Antes / después con deslizador: arrastra la línea para revelar una u otra foto.
 * El arrastre corre en el hilo de UI (Reanimated): no se traba.
 */
export function BeforeAfter({ before, after, beforeLabel, afterLabel }: { before: string; after: string; beforeLabel: string; afterLabel: string }) {
  const [w, setW] = useState(0);
  const x = useSharedValue(0.5);

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      if (w > 0) x.set(Math.min(1, Math.max(0, e.x / w)));
    })
    .onUpdate((e) => {
      if (w > 0) x.set(Math.min(1, Math.max(0, e.x / w)));
    });

  const clip = useAnimatedStyle(() => ({ width: x.get() * w }));
  const handle = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * w - 1 }] }));

  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.frame}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        accessibilityLabel={`Comparación: ${beforeLabel} a la izquierda, ${afterLabel} a la derecha. Arrastra para cambiar.`}>
        <Image source={{ uri: after }} style={StyleSheet.absoluteFill} contentFit="cover" />
        <Animated.View style={[styles.clip, clip]}>
          <Image source={{ uri: before }} style={{ width: w, height: '100%' }} contentFit="cover" />
        </Animated.View>
        <Animated.View style={[styles.handle, handle]} pointerEvents="none">
          <View style={styles.knob} />
        </Animated.View>
        <View style={[styles.tag, { left: 8 }]} pointerEvents="none">
          <Txt variant="label" style={{ color: colors.ink }}>{beforeLabel}</Txt>
        </View>
        <View style={[styles.tag, { right: 8 }]} pointerEvents="none">
          <Txt variant="label" style={{ color: colors.ink }}>{afterLabel}</Txt>
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 0.75, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.yunque },
  clip: { position: 'absolute', top: 0, left: 0, bottom: 0, overflow: 'hidden' },
  handle: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 2, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  knob: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.ink, borderWidth: 3, borderColor: colors.brasa },
  tag: { position: 'absolute', bottom: 8, backgroundColor: 'rgba(17,17,16,0.7)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm },
});
