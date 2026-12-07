import { View } from 'react-native';

import { useSettings } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';
import { IconButton, Txt } from './ui';

/**
 * Consejo en contexto, una sola vez (paradoja del usuario activo: nadie lee manuales,
 * así que se explica justo donde hace falta y se cierra para siempre con la X).
 */
export function Tip({ id, children }: { id: string; children: string }) {
  const { settings, update } = useSettings();
  if (!settings || settings.tipsSeen.includes(id)) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing[2],
        backgroundColor: colors.yunque,
        borderRadius: radius.md,
        paddingLeft: spacing[3],
        paddingVertical: spacing[1],
        marginHorizontal: spacing[4],
        marginVertical: spacing[2],
      }}>
      <Txt variant="caption" style={{ flex: 1, color: colors.ink }}>
        {children}
      </Txt>
      <IconButton
        name="close"
        size={16}
        color={colors.inkMuted}
        label="Entendido, no mostrar más"
        onPress={() => update('tips_seen', JSON.stringify([...settings.tipsSeen, id]))}
      />
    </View>
  );
}
