import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { useSettings } from '@/state/settings';
import { useSync } from '@/sync/provider';

/** Lo primero es la cuenta y luego la bienvenida; las pestañas solo salen cuando ya está todo. */
export function TabsGate({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const { enabled, ready, session } = useSync();
  if (!settings || !ready) return null;
  // Sin sesión, a la pantalla de inicio (la sesión queda guardada).
  if (enabled && !session) return <Redirect href="/bienvenida" />;
  if (!settings.onboarded) return <Redirect href="/onboarding" />;
  return children;
}
