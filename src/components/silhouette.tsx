import Svg, { Path } from 'react-native-svg';

import type { Pose } from '@/db/progress';

// Siluetas guía para que todas las fotos salgan con la misma postura y encuadre.
// Trazo propio y genérico (cabeza, hombros, brazos separados, piernas), sin rasgos.
const FRONT =
  'M50 6 a9 9 0 1 1 0.01 0 Z M38 26 Q50 22 62 26 L72 30 Q78 33 79 40 L84 74 Q85 80 82 82 L78 82 L73 50 L70 50 L69 92 L66 150 L64 184 L56 184 L53 112 L47 112 L44 184 L36 184 L34 150 L31 92 L30 50 L27 50 L22 82 L18 82 Q15 80 16 74 L21 40 Q22 33 28 30 Z';
const SIDE =
  'M50 6 a9 9 0 1 1 0.01 0 Z M45 26 Q52 23 57 27 Q62 32 61 44 L60 70 Q60 80 58 90 L58 120 L57 150 L57 184 L47 184 L46 150 L44 120 L42 92 Q39 80 40 66 L39 44 Q39 30 45 26 Z M53 38 L56 70 L54 84 L50 84 L49 70 Z';

export function Silhouette({ pose, width, height }: { pose: Pose; width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 100 190" preserveAspectRatio="xMidYMid meet">
      <Path
        d={pose === 'side' ? SIDE : FRONT}
        fill="none"
        stroke="rgba(242,238,232,0.75)"
        strokeWidth={0.8}
        strokeDasharray="3 2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
