import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import type { Achievement } from '@/lib/motivation';
import { colors, radius, spacing } from '@/theme';
import { Icon, Txt } from './ui';

/** Medalla de un logro: oro si está desbloqueado, apagada con su avance si no. */
export function AchievementBadge({
  a,
  unlockedAt,
  progress,
  animate,
  delay = 0,
}: {
  a: Achievement;
  unlockedAt?: string | null;
  progress?: number;
  animate?: boolean;
  delay?: number;
}) {
  const on = !!unlockedAt;
  const body = (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3], paddingVertical: spacing[2] }}
      accessibilityLabel={`${a.title}. ${a.detail}. ${on ? 'Desbloqueado' : `Bloqueado, ${Math.round((progress ?? 0) * 100)} %`}`}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: radius.lg,
          backgroundColor: on ? colors.oro : colors.yunque,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Icon name={on ? a.icon : 'lock'} size={22} color={on ? colors.onBrasa : colors.inkMuted} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong" style={{ color: on ? colors.ink : colors.inkMuted }}>
          {a.title}
        </Txt>
        <Txt variant="caption">
          {a.detail}
          {on ? ` · ${new Date(unlockedAt!).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}` : ''}
        </Txt>
        {!on && progress != null && progress > 0 ? (
          <View style={{ height: 4, backgroundColor: colors.acero, borderRadius: radius.sm, overflow: 'hidden', marginTop: 4 }}>
            <View style={{ height: 4, width: `${progress * 100}%`, backgroundColor: colors.inkMuted }} />
          </View>
        ) : null}
      </View>
    </View>
  );
  if (!animate) return body;
  return <Animated.View entering={ZoomIn.delay(delay).springify().damping(14)}>{body}</Animated.View>;
}
