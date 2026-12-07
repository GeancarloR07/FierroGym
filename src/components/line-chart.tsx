import { useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { colors, fonts, spacing } from '@/theme';
import { Txt } from './ui';

export type Point = { t: number; y: number };

/**
 * Gráfica de línea simple y legible:
 * - Línea de 2 px en brasa, marcadores de 8 px, rejilla discreta.
 * - Si hay `avg`, una segunda línea en tinta apagada y leyenda (nunca solo color).
 * - Toca o arrastra para ver el valor exacto de un punto (encima de la gráfica).
 */
export function LineChart({
  data,
  avg,
  height = 180,
  formatY,
  seriesLabel,
  avgLabel,
}: {
  data: Point[];
  avg?: number[];
  height?: number;
  formatY: (v: number) => string;
  seriesLabel: string;
  avgLabel?: string;
}) {
  const [width, setWidth] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const padL = 44;
  const padR = 12;
  const padT = 12;
  const padB = 24;

  const geo = useMemo(() => {
    if (!width || data.length === 0) return null;
    const ys = [...data.map((d) => d.y), ...(avg ?? [])];
    let lo = Math.min(...ys);
    let hi = Math.max(...ys);
    if (hi - lo < 1e-6) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.12;
    lo -= pad;
    hi += pad;
    const t0 = data[0].t;
    const t1 = data.at(-1)!.t;
    const w = width - padL - padR;
    const h = height - padT - padB;
    const x = (t: number) => padL + (t1 === t0 ? w / 2 : ((t - t0) / (t1 - t0)) * w);
    const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * h;
    const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(data[i].t).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
    return { x, y, path, ticks };
  }, [width, data, avg, height]);

  function pick(px: number) {
    if (!geo || data.length === 0) return;
    let best = 0;
    let dist = Infinity;
    data.forEach((d, i) => {
      const dd = Math.abs(geo.x(d.t) - px);
      if (dd < dist) {
        dist = dd;
        best = i;
      }
    });
    setSel(best);
  }

  const shown = sel ?? data.length - 1;
  const fmtDate = (t: number) => new Date(t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

  return (
    <View style={{ gap: spacing[2] }}>
      {data.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing[2] }}>
          <Txt variant="subtitulo">{formatY(data[shown].y)}</Txt>
          <Txt variant="caption">
            {fmtDate(data[shown].t)}
            {avg ? ` · ${avgLabel ?? 'promedio'} ${formatY(avg[shown])}` : ''}
          </Txt>
        </View>
      ) : null}
      <View
        style={{ height }}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}
        accessibilityLabel={`${seriesLabel}: ${data.map((d) => `${fmtDate(d.t)} ${formatY(d.y)}`).join(', ')}`}>
        {geo ? (
          <Svg width={width} height={height}>
            {geo.ticks.map((v, i) => (
              <Line key={i} x1={padL} x2={width - padR} y1={geo.y(v)} y2={geo.y(v)} stroke={colors.acero} strokeWidth={1} />
            ))}
            {geo.ticks.map((v, i) => (
              <SvgText key={`t${i}`} x={padL - 6} y={geo.y(v) + 4} fill={colors.inkMuted} fontSize={11} fontFamily={fonts.sans} textAnchor="end">
                {formatY(v)}
              </SvgText>
            ))}
            <SvgText x={padL} y={height - 6} fill={colors.inkMuted} fontSize={11} fontFamily={fonts.sans}>
              {fmtDate(data[0].t)}
            </SvgText>
            {data.length > 1 ? (
              <SvgText x={width - padR} y={height - 6} fill={colors.inkMuted} fontSize={11} fontFamily={fonts.sans} textAnchor="end">
                {fmtDate(data.at(-1)!.t)}
              </SvgText>
            ) : null}
            {sel != null ? (
              <Line x1={geo.x(data[sel].t)} x2={geo.x(data[sel].t)} y1={padT} y2={height - padB} stroke={colors.inkMuted} strokeWidth={1} />
            ) : null}
            {avg && data.length > 1 ? (
              <Path d={geo.path(avg)} stroke={colors.inkMuted} strokeWidth={2} fill="none" strokeDasharray="6 4" strokeLinecap="round" />
            ) : null}
            {data.length > 1 ? (
              <Path d={geo.path(data.map((d) => d.y))} stroke={colors.brasa} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            ) : null}
            {data.length <= 40
              ? data.map((d, i) => (
                  <Circle
                    key={i}
                    cx={geo.x(d.t)}
                    cy={geo.y(d.y)}
                    r={i === shown ? 5 : 4}
                    fill={i === shown ? colors.brasa : colors.carbon}
                    stroke={colors.brasa}
                    strokeWidth={2}
                  />
                ))
              : null}
          </Svg>
        ) : null}
      </View>
      {avg ? (
        <View style={{ flexDirection: 'row', gap: spacing[4] }}>
          <Legend color={colors.brasa} label={seriesLabel} />
          <Legend color={colors.inkMuted} label={avgLabel ?? 'Promedio'} dashed />
        </View>
      ) : null}
    </View>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[1] }}>
      <Svg width={18} height={6}>
        <Line x1={1} x2={17} y1={3} y2={3} stroke={color} strokeWidth={2} strokeDasharray={dashed ? '4 3' : undefined} strokeLinecap="round" />
      </Svg>
      <Txt variant="caption">{label}</Txt>
    </View>
  );
}

/** Mini tendencia para listas: solo la línea, sin ejes. */
export function Sparkline({ values, width = 64, height = 24 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <View style={{ width, height }} />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const d = values
    .map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * (width - 4) + 2).toFixed(1)},${(height - 2 - ((v - lo) / span) * (height - 4)).toFixed(1)}`)
    .join(' ');
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={colors.brasa} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
