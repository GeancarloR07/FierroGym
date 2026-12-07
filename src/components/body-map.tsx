import { View } from 'react-native';
import Svg, { Circle, Ellipse, Rect } from 'react-native-svg';

import { colors, heat, radius, spacing } from '@/theme';
import { Txt } from './ui';

// Grupo muscular del dataset (target, en español) → zona del dibujo.
const REGION_OF: Record<string, Region> = {
  Pectorales: 'pecho',
  Deltoides: 'hombros',
  Bíceps: 'biceps',
  Tríceps: 'triceps',
  Antebrazos: 'antebrazos',
  Abdominales: 'abdomen',
  Serrato: 'abdomen',
  Dorsales: 'dorsales',
  'Espalda alta': 'espalda',
  Trapecios: 'trapecios',
  'Elevador de la escápula': 'trapecios',
  Lumbares: 'lumbares',
  Glúteos: 'gluteos',
  Abductores: 'gluteos',
  Cuádriceps: 'cuadriceps',
  Isquiotibiales: 'isquios',
  Pantorrillas: 'pantorrillas',
  Aductores: 'aductores',
};

type Region =
  | 'pecho' | 'hombros' | 'biceps' | 'triceps' | 'antebrazos' | 'abdomen' | 'dorsales' | 'espalda'
  | 'trapecios' | 'lumbares' | 'gluteos' | 'cuadriceps' | 'isquios' | 'pantorrillas' | 'aductores';

export const REGION_LABEL: Record<Region, string> = {
  pecho: 'Pecho', hombros: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps', antebrazos: 'Antebrazos',
  abdomen: 'Abdomen', dorsales: 'Dorsales', espalda: 'Espalda alta', trapecios: 'Trapecios', lumbares: 'Lumbares',
  gluteos: 'Glúteos', cuadriceps: 'Cuádriceps', isquios: 'Isquiotibiales', pantorrillas: 'Pantorrillas', aductores: 'Aductores',
};

/** Series por zona a partir de las series por músculo del dataset. */
export function setsByRegion(byTarget: Record<string, number>): Partial<Record<Region, number>> {
  const out: Partial<Record<Region, number>> = {};
  for (const [t, n] of Object.entries(byTarget)) {
    const r = REGION_OF[t];
    if (r) out[r] = (out[r] ?? 0) + n;
  }
  return out;
}

// 0 series = acero; luego una sola escala de brasa, de oscuro a claro (más series = más fuego).
const STEPS = [0, 1, 4, 7, 10];
function fillFor(n: number | undefined): string {
  if (!n) return colors.acero;
  let i = 0;
  while (i < STEPS.length - 1 && n >= STEPS[i + 1]) i++;
  return heat[Math.max(1, i)];
}

type Shape =
  | { r: Region | null; t: 'rect'; x: number; y: number; w: number; h: number; rx: number }
  | { r: Region | null; t: 'ell'; cx: number; cy: number; rx: number; ry: number }
  | { r: Region | null; t: 'circ'; cx: number; cy: number; rr: number };

const rect = (r: Region | null, x: number, y: number, w: number, h: number, rx = 4): Shape => ({ r, t: 'rect', x, y, w, h, rx });
const pair = (r: Region, x: number, y: number, w: number, h: number, rx = 4): Shape[] => [rect(r, x, y, w, h, rx), rect(r, 100 - x - w, y, w, h, rx)];

const COMMON: Shape[] = [
  { r: null, t: 'circ', cx: 50, cy: 13, rr: 10 },
  rect(null, 45, 23, 10, 7, 2),
  { r: null, t: 'circ', cx: 18, cy: 93, rr: 4 },
  { r: null, t: 'circ', cx: 82, cy: 93, rr: 4 },
];

const FRONT: Shape[] = [
  ...COMMON,
  { r: 'hombros', t: 'ell', cx: 30, cy: 36, rx: 8, ry: 7 },
  { r: 'hombros', t: 'ell', cx: 70, cy: 36, rx: 8, ry: 7 },
  ...pair('pecho', 37, 31, 12, 16),
  ...pair('biceps', 19, 45, 9, 20),
  ...pair('antebrazos', 15, 67, 8, 21),
  rect('abdomen', 40, 50, 20, 30),
  rect(null, 37, 82, 26, 10),
  ...pair('cuadriceps', 36, 94, 12, 42, 5),
  { r: 'aductores', t: 'ell', cx: 50, cy: 104, rx: 3, ry: 10 },
  ...pair('pantorrillas', 38, 142, 9, 36, 4),
];

const BACK: Shape[] = [
  ...COMMON,
  rect('trapecios', 39, 26, 22, 12, 5),
  { r: 'hombros', t: 'ell', cx: 30, cy: 37, rx: 8, ry: 7 },
  { r: 'hombros', t: 'ell', cx: 70, cy: 37, rx: 8, ry: 7 },
  rect('espalda', 41, 39, 18, 11, 3),
  ...pair('dorsales', 33, 42, 9, 24),
  ...pair('triceps', 19, 45, 9, 20),
  ...pair('antebrazos', 15, 67, 8, 21),
  rect('lumbares', 42, 64, 16, 15, 3),
  ...pair('gluteos', 37, 81, 12, 15, 6),
  ...pair('isquios', 36, 98, 12, 38, 5),
  ...pair('pantorrillas', 38, 142, 9, 36, 5),
];

function Figure({ shapes, sets, label }: { shapes: Shape[]; sets: Partial<Record<Region, number>>; label: string }) {
  return (
    <View style={{ alignItems: 'center', gap: spacing[1] }}>
      <Svg width={110} height={200} viewBox="0 0 100 182">
        {shapes.map((s, i) => {
          const fill = s.r ? fillFor(sets[s.r]) : colors.yunque;
          if (s.t === 'rect') return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} fill={fill} />;
          if (s.t === 'ell') return <Ellipse key={i} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} fill={fill} />;
          return <Circle key={i} cx={s.cx} cy={s.cy} r={s.rr} fill={fill} />;
        })}
      </Svg>
      <Txt variant="label">{label}</Txt>
    </View>
  );
}

/** Mapa del cuerpo: se “calienta” según las series de la semana. Incluye leyenda y lista (no solo color). */
export function BodyMap({ byTarget }: { byTarget: Record<string, number> }) {
  const sets = setsByRegion(byTarget);
  const ranked = (Object.entries(sets) as [Region, number][]).sort((a, b) => b[1] - a[1]);
  return (
    <View style={{ gap: spacing[3] }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing[6] }}>
        <Figure shapes={FRONT} sets={sets} label="Frente" />
        <Figure shapes={BACK} sets={sets} label="Espalda" />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing[2], flexWrap: 'wrap' }}>
        {[
          ['0', colors.acero],
          ['1–3', heat[1]],
          ['4–6', heat[2]],
          ['7–9', heat[3]],
          ['10+', heat[4]],
        ].map(([l, c]) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 12, height: 12, borderRadius: radius.sm, backgroundColor: c }} />
            <Txt variant="caption">{l}</Txt>
          </View>
        ))}
        <Txt variant="caption">series</Txt>
      </View>
      {ranked.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] }}>
          {ranked.map(([r, n]) => (
            <View key={r} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: colors.carbon, borderRadius: radius.md, paddingHorizontal: spacing[2], paddingVertical: 4 }}>
              <View style={{ width: 8, height: 8, borderRadius: radius.sm, backgroundColor: fillFor(n) }} />
              <Txt variant="caption" style={{ color: colors.ink }}>
                {REGION_LABEL[r]} {n}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
