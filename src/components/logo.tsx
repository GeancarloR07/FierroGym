import Svg, { Rect } from 'react-native-svg';

import { colors } from '@/theme';

/** Símbolo de Fierro: una F hecha con una barra cargada (barra, dos discos y collarín). */
export function LogoMark({ size = 40, mono }: { size?: number; mono?: string }) {
  return (
    <Svg width={size} height={size} viewBox="18 14 64 72" accessibilityLabel="Fierro">
      <Rect x={28} y={18} width={12} height={64} rx={3} fill={mono ?? colors.ink} />
      <Rect x={42} y={18} width={34} height={14} rx={3} fill={mono ?? colors.brasa} />
      <Rect x={42} y={36} width={24} height={12} rx={3} fill={mono ?? colors.brasa} />
      <Rect x={42} y={52} width={8} height={7} rx={2} fill={mono ?? colors.oro} />
    </Svg>
  );
}
