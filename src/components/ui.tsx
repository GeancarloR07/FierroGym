import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';

import { mediaFor, thumbFor } from '@/data/exercises';
import { useMediaUri } from '@/gym/media';
import { useCatalogVersion } from '@/gym/version';
import { colors, radius, spacing, TOUCH, type, type TypeVariant } from '@/theme';

// ───────── Toque con respuesta ─────────
// Ley: todo lo que se toca responde AL PRESIONAR (no al soltar): vibración leve + cambio visible.
// Así el usuario sabe que el toque entró aunque la acción tarde un momento.

export function tapHaptic() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

type TapProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle> | ((s: PressableStateCallbackType) => StyleProp<ViewStyle>);
  /** Cómo se ve mientras está presionado. Por defecto: se encoge un poco y se aclara. */
  pressedStyle?: StyleProp<ViewStyle>;
  haptic?: boolean;
  children?: ReactNode;
};

export function Tap({ style, pressedStyle, haptic = true, onPressIn, children, disabled, ...rest }: TapProps) {
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        if (haptic && !disabled) tapHaptic();
        onPressIn?.(e);
      }}
      android_ripple={rest.android_ripple ?? { color: 'rgba(242,238,232,0.12)', borderless: false }}
      style={(state) => [
        typeof style === 'function' ? style(state) : style,
        state.pressed && !disabled && (pressedStyle ?? styles.pressed),
      ]}>
      {children}
    </Pressable>
  );
}

// ───────── Texto ─────────
export function Txt({ variant = 'body', style, ...props }: TextProps & { variant?: TypeVariant }) {
  return <Text style={[type[variant], style]} {...props} />;
}

// ───────── Íconos: SF Symbols en iOS, Material Symbols en Android ─────────
const ICONS = {
  plus: { ios: 'plus', android: 'add', web: 'add' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  more: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  up: { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' },
  down: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  right: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  timer: { ios: 'timer', android: 'timer', web: 'timer' },
  play: { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' },
  disc: { ios: 'circle.circle', android: 'adjust', web: 'adjust' },
  note: { ios: 'note.text', android: 'sticky_note_2', web: 'sticky_note_2' },
  link: { ios: 'link', android: 'link', web: 'link' },
  trophy: { ios: 'trophy.fill', android: 'emoji_events', web: 'emoji_events' },
  arrowUp: { ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' },
  camera: { ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' },
  ruler: { ios: 'ruler', android: 'straighten', web: 'straighten' },
  scale: { ios: 'scalemass', android: 'monitor_weight', web: 'monitor_weight' },
  chart: { ios: 'chart.line.uptrend.xyaxis', android: 'show_chart', web: 'show_chart' },
  bell: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  swap: { ios: 'arrow.left.arrow.right', android: 'compare_arrows', web: 'compare_arrows' },
  flip: { ios: 'arrow.triangle.2.circlepath.camera', android: 'flip_camera_android', web: 'flip_camera_android' },
  flame: { ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' },
  dumbbell: { ios: 'dumbbell.fill', android: 'fitness_center', web: 'fitness_center' },
  medal: { ios: 'medal.fill', android: 'military_tech', web: 'military_tech' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  sunrise: { ios: 'sunrise.fill', android: 'wb_twilight', web: 'wb_twilight' },
  moon: { ios: 'moon.fill', android: 'dark_mode', web: 'dark_mode' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  download: { ios: 'square.and.arrow.down', android: 'download', web: 'download' },
  upload: { ios: 'square.and.arrow.up.on.square', android: 'upload', web: 'upload' },
  lock: { ios: 'lock.fill', android: 'lock', web: 'lock' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  video: { ios: 'video.fill', android: 'videocam', web: 'videocam' },
  gallery: { ios: 'photo.on.rectangle', android: 'video_library', web: 'video_library' },
  hidden: { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' },
  key: { ios: 'key.fill', android: 'key', web: 'key' },
  history: { ios: 'clock.arrow.circlepath', android: 'history', web: 'history' },
  shield: { ios: 'checkmark.shield.fill', android: 'verified_user', web: 'verified_user' },
  group: { ios: 'person.3.fill', android: 'groups', web: 'groups' },
  record: { ios: 'record.circle', android: 'radio_button_checked', web: 'radio_button_checked' },
  stop: { ios: 'stop.fill', android: 'stop', web: 'stop' },
  person: { ios: 'person.fill', android: 'person', web: 'person' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  cloud: { ios: 'icloud', android: 'cloud', web: 'cloud' },
  pause: { ios: 'pause.fill', android: 'pause', web: 'pause' },
  left: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  list: { ios: 'list.bullet', android: 'format_list_bulleted', web: 'format_list_bulleted' },
  expand: { ios: 'arrow.up.left.and.arrow.down.right', android: 'open_in_full', web: 'open_in_full' },
  undo: { ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  water: { ios: 'drop.fill', android: 'water_drop', web: 'water_drop' },
  pill: { ios: 'pills.fill', android: 'medication', web: 'medication' },
  cart: { ios: 'cart.fill', android: 'shopping_cart', web: 'shopping_cart' },
} as const satisfies Record<string, Extract<SymbolViewProps['name'], object>>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <SymbolView name={ICONS[name]} size={size} tintColor={color} />;
}

// ───────── Botones ─────────
type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export function Button({
  title,
  onPress,
  variant = 'secondary',
  icon,
  disabled,
  loading,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const fg = variant === 'primary' ? colors.onBrasa : variant === 'ghost' ? colors.brasa : colors.ink;
  const pressedBg = variant === 'primary' ? colors.brasaPress : variant === 'secondary' ? colors.acero : colors.yunque;
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.button,
        variant === 'primary' && { backgroundColor: colors.brasa },
        variant === 'secondary' && { backgroundColor: colors.yunque },
        variant === 'ghost' && { backgroundColor: 'transparent', paddingHorizontal: spacing[2] },
        { opacity: disabled ? 0.4 : 1 },
        style,
      ]}
      pressedStyle={{ backgroundColor: pressedBg, transform: [{ scale: 0.96 }] }}>
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} color={fg} size={18} /> : null}
          <Txt variant="bodyStrong" style={{ color: fg }}>
            {title}
          </Txt>
        </>
      )}
    </Tap>
  );
}

export function IconButton({
  name,
  onPress,
  label,
  color = colors.ink,
  size = 22,
  filled,
  style,
}: {
  name: IconName;
  onPress?: () => void;
  label: string;
  color?: string;
  size?: number;
  filled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      android_ripple={{ color: 'rgba(242,238,232,0.16)', borderless: true }}
      style={[styles.iconButton, filled && { backgroundColor: colors.yunque }, style]}
      pressedStyle={{ backgroundColor: colors.acero, transform: [{ scale: 0.92 }] }}>
      <Icon name={name} color={color} size={size} />
    </Tap>
  );
}

// ───────── Selector de opciones (chips) ─────────
/** `raised`: cuando va dentro de una tarjeta u hoja (si no, se confunde con el fondo). */
export function Chip({ label, selected, raised, onPress }: { label: string; selected?: boolean; raised?: boolean; onPress?: () => void }) {
  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.chip, raised && { backgroundColor: colors.acero }, selected && { backgroundColor: colors.ink }]}
      pressedStyle={{ backgroundColor: selected ? colors.inkMuted : colors.acero, transform: [{ scale: 0.95 }] }}>
      <Txt variant="bodyStrong" style={{ color: selected ? colors.carbon : colors.ink, fontSize: 14 }}>
        {label}
      </Txt>
    </Tap>
  );
}

// ───────── Opción grande (onboarding, ajustes) ─────────
export function Option({
  title,
  detail,
  selected,
  onPress,
}: {
  title: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Tap
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.option, selected && { borderColor: colors.brasa }]}
      pressedStyle={{ backgroundColor: colors.acero, transform: [{ scale: 0.98 }] }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        {detail ? <Txt variant="caption">{detail}</Txt> : null}
      </View>
      {selected ? <Icon name="check" color={colors.brasa} /> : null}
    </Tap>
  );
}

// ───────── Fila de lista: se resalta el fondo (las filas no se encogen) ─────────
export function Row({ children, onPress, style, ...rest }: Omit<PressableProps, 'style'> & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  // Sin acción, la fila es solo un contenedor: así no “apaga” los botones que lleva adentro.
  if (!onPress && !rest.onLongPress) return <View style={[styles.row, style]}>{children}</View>;
  return (
    <Tap
      onPress={onPress}
      style={[styles.row, style]}
      pressedStyle={{ backgroundColor: colors.yunque }}
      {...rest}>
      {children}
    </Tap>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function SectionLabel({ children, style, right }: { children: ReactNode; style?: StyleProp<ViewStyle>; right?: ReactNode }) {
  return (
    <View style={[{ paddingHorizontal: spacing[4], paddingTop: spacing[6], paddingBottom: spacing[2], flexDirection: 'row', alignItems: 'center' }, style]}>
      <Txt variant="label" style={{ flex: 1 }}>
        {children}
      </Txt>
      {right}
    </View>
  );
}

/** Región común: una superficie que agrupa lo que va junto. */
export function Card({ children, style, tone = 'yunque' }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: 'yunque' | 'brasa' | 'oro' }) {
  const bg = tone === 'brasa' ? colors.brasaTenue : tone === 'oro' ? colors.oroTenue : colors.yunque;
  return <View style={[{ backgroundColor: bg, borderRadius: radius.lg, padding: spacing[4], gap: spacing[3] }, style]}>{children}</View>;
}

/** Fila que lleva a otra pantalla: ícono, nombre, resumen de lo que hay elegido y flecha. */
export function LinkRow({ icon, title, detail, onPress }: { icon?: IconName; title: string; detail?: string; onPress: () => void }) {
  return (
    <Row onPress={onPress} accessibilityRole="button" accessibilityLabel={detail ? `${title}. ${detail}` : title}>
      {icon ? <Icon name={icon} color={colors.inkMuted} size={22} /> : null}
      <View style={{ flex: 1 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        {detail ? <Txt variant="caption" numberOfLines={2}>{detail}</Txt> : null}
      </View>
      <Icon name="right" color={colors.inkMuted} />
    </Row>
  );
}

/** Fila con interruptor. */
export function SwitchRow({ title, detail, value, onChange }: { title: string; detail?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row>
      <View style={{ flex: 1 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        {detail ? <Txt variant="caption">{detail}</Txt> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.brasa, false: colors.acero }} accessibilityLabel={title} {...(Platform.OS === 'web' ? { activeThumbColor: colors.ink } : null)} />
    </Row>
  );
}

export function ExerciseThumb({ id, size = 48 }: { id: string; size?: number }) {
  // Portada del video que le toca a la persona; si no hay, la miniatura de prueba (si el gimnasio la deja).
  const v = useCatalogVersion();
  const poster = useMediaUri(mediaFor(id, v).video?.poster ?? null).uri;
  const src = poster ? { uri: poster } : thumbFor(id, v);
  return (
    <View
      style={{ width: size, height: size, borderRadius: radius.md, overflow: 'hidden', backgroundColor: src ? colors.ink : colors.acero, alignItems: 'center', justifyContent: 'center' }}>
      {src ? (
        <Image source={src} style={{ width: size, height: size }} contentFit="cover" recyclingKey={id} transition={0} />
      ) : (
        <Icon name="dumbbell" color={colors.inkMuted} size={Math.round(size * 0.45)} />
      )}
    </View>
  );
}

export function Badge({ label, tone = 'muted' }: { label: string; tone?: 'muted' | 'brasa' | 'oro' }) {
  const bg = tone === 'brasa' ? colors.brasa : tone === 'oro' ? colors.oro : colors.acero;
  const fg = tone === 'muted' ? colors.ink : colors.onBrasa;
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Txt variant="label" style={{ color: fg, fontSize: 11 }}>
        {label}
      </Txt>
    </View>
  );
}

export function Empty({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <View style={{ padding: spacing[6], gap: spacing[2], alignItems: 'flex-start' }}>
      <Txt variant="subtitulo">{title}</Txt>
      {detail ? <Txt style={{ color: colors.inkMuted }}>{detail}</Txt> : null}
      {children ? <View style={{ marginTop: spacing[4], alignSelf: 'stretch', gap: spacing[2] }}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
  button: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    paddingHorizontal: spacing[4],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[2],
    overflow: 'hidden',
  },
  iconButton: {
    width: TOUCH - 4,
    height: TOUCH - 4,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: spacing[3],
    borderRadius: radius.md,
    backgroundColor: colors.yunque,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  option: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[4],
    borderRadius: radius.md,
    backgroundColor: colors.yunque,
    borderWidth: 1.5,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[2],
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.acero, marginLeft: spacing[4] },
});
