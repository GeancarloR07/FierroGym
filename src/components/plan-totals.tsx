import { View } from 'react-native';

import { fitOf, thousands, type Fit, type Goals, type Totals } from '@/lib/nutrition';
import { colors, spacing } from '@/theme';
import { Txt } from './ui';

const COLOR: Record<Fit, string> = { bien: colors.bien, casi: colors.casi, lejos: colors.lejos };

/** Lo que suman las comidas frente a la meta del día. El color ayuda, pero lo que falta o sobra va escrito. */
export function PlanTotals({ totals, goals }: { totals: Totals; goals: Goals }) {
  const cells = [
    { name: 'Calorías', v: totals.kcal, goal: goals.kcal, unit: '' },
    { name: 'Proteína', v: totals.protein, goal: goals.protein_g, unit: ' g' },
    { name: 'Carbohidr.', v: totals.carbs, goal: goals.carbs_g, unit: ' g' },
    { name: 'Grasa', v: totals.fat, goal: goals.fat_g, unit: ' g' },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: spacing[2] }}>
      {cells.map((c) => {
        const fit = fitOf(c.v, c.goal);
        const off = Math.round(c.v) - Math.round(c.goal);
        const says = fit === 'bien' ? 'Bien' : `${off < 0 ? 'Faltan' : 'Sobran'} ${thousands(Math.abs(off))}`;
        return (
          <View key={c.name} style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${c.name}: ${thousands(c.v)} de ${thousands(c.goal)}${c.unit}. ${says}`}>
            <Txt variant="caption" numberOfLines={1}>{c.name}</Txt>
            <Txt variant="subtitulo" style={{ fontVariant: ['tabular-nums'], textTransform: 'none' }} numberOfLines={1}>{thousands(c.v)}{c.unit}</Txt>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.acero, overflow: 'hidden' }}>
              <View style={{ height: 4, width: `${Math.min(100, Math.round((c.v / Math.max(1, c.goal)) * 100))}%`, backgroundColor: COLOR[fit] }} />
            </View>
            <Txt variant="caption" numberOfLines={1} style={{ color: fit === 'bien' ? colors.inkMuted : COLOR[fit] }}>{says}</Txt>
          </View>
        );
      })}
    </View>
  );
}
