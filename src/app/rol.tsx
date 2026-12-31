import { router } from 'expo-router';
import { ScrollView } from 'react-native';

import { RoleForm } from '@/components/role-form';
import { Txt } from '@/components/ui';
import { useSync } from '@/sync/provider';
import { colors, column, spacing } from '@/theme';

/** La misma pregunta del registro, siempre a mano desde Perfil. */
export default function Rol() {
  const { membership } = useSync();
  return (
    <ScrollView contentContainerStyle={{ ...column, padding: spacing[4], gap: spacing[4] }} keyboardShouldPersistTaps="handled">
      <Txt variant="titulo">¿Cómo usas Fierro?</Txt>
      {membership ? <Txt style={{ color: colors.inkMuted }}>Estás en {membership.name}.</Txt> : null}
      <RoleForm cta="Guardar" onDone={() => (router.canGoBack() ? router.back() : router.replace('/perfil'))} />
    </ScrollView>
  );
}
