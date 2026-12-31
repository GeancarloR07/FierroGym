// Fierro — tokens del sistema de diseño (https://claude.ai/artifact/DyP1FDwHoWoD3LEZjHFfA9).
// Única fuente de colores, espacios, radios y tipografía. No escribas hex sueltos en pantallas.
import type { TextStyle } from 'react-native';

export const colors = {
  carbon: '#111110', // fondo
  yunque: '#1C1B19', // superficie elevada
  acero: '#34322E', // líneas finas (decorativo)
  ink: '#F2EEE8', // texto principal
  inkMuted: '#A39E95', // texto secundario
  brasa: '#FF5A1F', // acción principal / serie activa
  onBrasa: '#111110', // texto sobre brasa u oro
  brasaTenue: '#3A1A0E', // sugerencias / serie completada
  oro: '#F4C430', // solo récords
  descanso: '#7FB2E5', // temporizador
  // Semáforo de la alimentación (total del plan frente a la meta). Siempre con texto al lado, nunca solo el color:
  bien: '#8CC084',
  casi: '#DFA35B',
  lejos: '#F0766B',
  // Derivados para estados (no son colores nuevos de marca):
  brasaPress: '#E04A12', // brasa presionado
  oroTenue: '#3A2E0A', // fondo de la tarjeta de récord
} as const;

/** Escala secuencial de un solo tono (brasa) para el mapa de músculos: de nada a mucho. */
export const heat = ['#2A2825', '#5A2611', '#8F3510', '#C9461A', '#FF5A1F'] as const;

export const spacing = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24, 8: 32 } as const;

export const radius = { sm: 2, md: 6, lg: 12 } as const;

/** Altura mínima de cualquier cosa tocable: manos con sudor o tiza. */
export const TOUCH = 48;

/** Desde este ancho (computador) el menú va a la izquierda. */
export const WIDE = 900;
/** Ancho máximo del contenido en pantallas grandes: líneas cortas, fáciles de leer. */
export const MAX_WIDTH = 680;
/** Centra el contenido de una pantalla y no lo deja estirar en el computador. */
export const column = { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' } as const;

export const fonts = {
  display: 'BigShouldersDisplay_800ExtraBold',
  displayBold: 'BigShouldersDisplay_700Bold',
  sans: 'Barlow_500Medium',
  sansSemi: 'Barlow_600SemiBold',
  sansBold: 'Barlow_700Bold',
} as const;

export const type = {
  numeroXl: { fontFamily: fonts.display, fontSize: 72, lineHeight: 72, color: colors.ink, fontVariant: ['tabular-nums'] },
  numero: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, color: colors.ink, fontVariant: ['tabular-nums'] },
  titulo: { fontFamily: fonts.display, fontSize: 32, lineHeight: 34, color: colors.ink, textTransform: 'uppercase', letterSpacing: 0.6 },
  subtitulo: { fontFamily: fonts.displayBold, fontSize: 22, lineHeight: 26, color: colors.ink, textTransform: 'uppercase', letterSpacing: 0.4 },
  body: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 22, color: colors.ink },
  bodyStrong: { fontFamily: fonts.sansSemi, fontSize: 16, lineHeight: 22, color: colors.ink },
  label: { fontFamily: fonts.sansBold, fontSize: 13, lineHeight: 16, color: colors.inkMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  caption: { fontFamily: fonts.sans, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

export const motion = { fast: 150, base: 250 } as const;
