import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlanView } from '@/components/plan-view';
import { Empty } from '@/components/ui';
import { useNutrition } from '@/nutrition/state';
import { column, spacing } from '@/theme';

/** Todo el plan, como lo mandó el entrenador. Funciona sin señal. */
export default function MiPlan() {
  const { plan, active } = useNutrition();
  const insets = useSafeAreaInsets();
  if (!plan || !active) return <Empty title="Todavía no hay plan" detail="Cuando tu entrenador lo mande, lo ves aquí." />;
  return (
    <ScrollView contentContainerStyle={{ ...column, paddingBottom: insets.bottom + spacing[8] }}>
      <PlanView plan={plan} />
    </ScrollView>
  );
}
