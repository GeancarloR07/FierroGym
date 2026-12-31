import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Platform, View } from 'react-native';

import { FoodDay } from '@/components/food-day';
import { TabScreen } from '@/components/screen';
import { Button, Card, Divider, Empty, LinkRow, SectionLabel, SwitchRow, Txt } from '@/components/ui';
import { getIntake } from '@/db/nutrition';
import { notify } from '@/lib/ask';
import { mealRemindersOn, setMealReminders } from '@/nutrition/reminders';
import { useNutrition } from '@/nutrition/state';
import { askNotificationPermission } from '@/state/rest-timer';
import { useLoad } from '@/state/settings';
import { colors, radius, spacing } from '@/theme';

/** Alimentación. Solo aparece si el entrenador la activó, y se esconde sola al vencer. */
export default function Nutricion() {
  const db = useSQLiteContext();
  const { active, plan } = useNutrition();
  const { data, reload } = useLoad(async () => ({ intake: await getIntake(db), reminders: await mealRemindersOn(db) }), [db]);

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

  async function remind(on: boolean) {
    if (on && !(await askNotificationPermission())) {
      notify('Las notificaciones están apagadas', 'Préndelas para Fierro en los ajustes del celular y vuelve a intentarlo.');
      return;
    }
    await setMealReminders(db, on);
    await reload();
  }

  const mine = <LinkRow icon="person" title="Mis datos" detail="Estatura, objetivo, alergias y horarios" onPress={() => router.push('/nutricion/datos')} />;
  if (!plan) {
    return (
      <TabScreen title="Nutrición">
        <Card style={{ marginHorizontal: spacing[4], marginBottom: spacing[3] }}>
          <Txt variant="subtitulo">Tu entrenador está armando tu plan</Txt>
          <Txt style={{ color: colors.inkMuted }}>Ya tiene tus datos. Cuando lo mande, lo ves aquí.</Txt>
        </Card>
        <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>{mine}</View>
      </TabScreen>
    );
  }

  return (
    <FoodDay plan={plan}>
      <SectionLabel>Tu plan</SectionLabel>
      <View style={{ marginHorizontal: spacing[4], backgroundColor: colors.yunque, borderRadius: radius.lg, overflow: 'hidden' }}>
        <LinkRow icon="cart" title="Lista de mercado" detail="Lo que necesitas para 7 días" onPress={() => router.push('/nutricion/mercado')} />
        <Divider />
        <LinkRow icon="food" title="Mi plan" detail="Todas las comidas y la nota de tu entrenador" onPress={() => router.push('/nutricion/plan')} />
        <Divider />
        {mine}
        {Platform.OS === 'web' ? null : (
          <>
            <Divider />
            <SwitchRow title="Avisarme a la hora de comer" detail="Un aviso por comida, y ninguno si ya la registraste" value={data.reminders} onChange={remind} />
          </>
        )}
      </View>
    </FoodDay>
  );
}
