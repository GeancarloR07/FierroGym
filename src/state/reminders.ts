import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { setSetting } from '@/db/repo';

/** Fecha de la próxima reevaluación: `weeks` semanas después de la última medida o fotos. */
export function nextReevalDate(last: Date, weeks: number): Date {
  const d = new Date(last.getTime() + weeks * 7 * 86400000);
  d.setHours(9, 0, 0, 0);
  return d;
}

/**
 * Programa (o reprograma) el recordatorio de medirse y tomarse fotos.
 * Ley del efecto por defecto: viene activado cada 4 semanas; se cambia en Ajustes.
 */
export async function scheduleReeval(db: SQLiteDatabase, last: Date, weeks: number) {
  if (Platform.OS === 'web') return;
  const prev = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'reeval_notification'");
  if (prev?.value) await Notifications.cancelScheduledNotificationAsync(prev.value).catch(() => {});
  const date = nextReevalDate(last, weeks);
  if (date.getTime() <= Date.now()) return;
  try {
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Toca medirte otra vez',
        body: `Ya pasaron ${weeks} semanas. Peso, medidas y fotos: toma 3 minutos.`,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date },
    });
    await setSetting(db, 'reeval_notification', id);
  } catch {
    // sin permiso de notificaciones: el aviso igual aparece dentro de la app
  }
}

/** Al dejar el celular limpio: quita los recordatorios que quedaron programados. */
export async function cancelAllReminders() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
}
