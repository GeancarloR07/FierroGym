import { Alert, Platform } from 'react-native';

/**
 * Confirmación de dos botones que funciona en celular (aviso nativo) y en web
 * (en web, Alert.alert de React Native no muestra nada).
 */
export function ask(
  title: string,
  message: string | undefined,
  confirmText: string,
  onConfirm: () => void,
  opts: { destructive?: boolean; cancelText?: string } = {},
) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(message ? `${title}\n\n${message}` : title)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: opts.cancelText ?? 'Cancelar', style: 'cancel' },
    { text: confirmText, style: opts.destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}

/** Aviso de un solo botón (también en web). */
export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') {
    globalThis.alert?.(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}
