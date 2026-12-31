import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { View } from 'react-native';

import { TabScreen } from '@/components/screen';
import { Button, Card, Empty, LinkRow, Txt } from '@/components/ui';
import { getIntake } from '@/db/nutrition';
import { thousands } from '@/lib/nutrition';
import { useNutrition } from '@/nutrition/state';
import { useLoad } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

/** Alimentación. Solo aparece si el entrenador la activó, y se esconde sola al vencer. */
export default function Nutricion() {
  const db = useSQLiteContext();
  const { active, plan } = useNutrition();
  const { data } = useLoad(async () => ({ intake: await getIntake(db) }), [db]);

  if (!active) {
    return (
      <TabScreen title="Nutrición">
        <Empty title="Tu plan no está activo" detail="Lo activa tu entrenador. Cuando lo haga, aparece aquí solo." />
      </TabScreen>
    );
  }
  if (!data) return <TabScreen title="Nutrición">{null}</TabScreen>;

  if (!data.intake?.consent_at) {
    return (
      <TabScreen title="Nutrición">
        <Card style={{ marginHorizontal: spacing[4] }}>
          <Txt variant="subtitulo">Cuéntale de ti a tu entrenador</Txt>
          <Txt>Son 5 preguntas, unos 2 minutos. Con eso arma un plan que de verdad puedas seguir.</Txt>
          <Button title="Empezar" variant="primary" onPress={() => router.push('/nutricion/datos')} />
        </Card>
      </TabScreen>
    );
  }

  return (
    <TabScreen title="Nutrición">
      {plan ? (
        <View style={{ marginHorizontal: spacing[4], marginBottom: spacing[3], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
          <LinkRow icon="food" title="Mi plan" detail={`${thousands(plan.kcal)} calorías · ${plan.protein_g} g de proteína`} onPress={() => router.push('/nutricion/plan')} />
        </View>
      ) : (
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[3] }}>
          <Txt variant="subtitulo">Tu entrenador está armando tu plan</Txt>
          <Txt style={{ color: colors.inkMuted }}>Ya tiene tus datos. Cuando lo mande, lo ves aquí.</Txt>
        </Card>
      )}
      <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
        <LinkRow icon="person" title="Mis datos" detail="Estatura, objetivo, alergias y horarios" onPress={() => router.push('/nutricion/datos')} />
      </View>
    </TabScreen>
  );
}
