import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { colors, fonts, radius, spacing, TOUCH } from '@/theme';
import { Txt } from './ui';

/** Campo de texto con su nombre encima. */
export function Field({ label, hint, multiline, style, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ gap: spacing[1] }}>
      <Txt variant="bodyStrong">{label}</Txt>
      {hint ? <Txt variant="caption">{hint}</Txt> : null}
      <TextInput
        {...props}
        multiline={multiline}
        accessibilityLabel={label}
        placeholderTextColor={colors.inkMuted}
        style={[styles.input, multiline && { minHeight: 88, textAlignVertical: 'top', paddingTop: spacing[3] }, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: TOUCH,
    color: colors.ink,
    backgroundColor: colors.yunque,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    fontFamily: fonts.sans,
    fontSize: 16,
  },
});
