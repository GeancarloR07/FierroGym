import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';

import { getFood } from '@/data/foods';
import { listLogs } from '@/db/nutrition';
import { addDays, bogotaDay } from '@/lib/nutrition';
import { mealReminders } from '@/lib/nutrition-day';
import { getLocal, setLocal } from '@/sync/engine';
import { getNutrition } from './state';

// Avisos a la hora de cada comida. Son del celular (no de la nube) y solo si la persona los prende.
const ON = 'meal_reminders';
const SAVED = 'meal_notifications';

export const mealRemindersOn = async (db: SQLiteDatabase) => (await getLocal(db, ON)) === '1';

export async function setMealReminders(db: SQLiteDatabase, on: boolean) {
  await setLocal(db, ON, on ? '1' : null);
  await refreshMealReminders(db);
}

let chain: Promise<void> = Promise.resolve();
/** Deja programados solo los que hacen falta. Se llama al registrar una comida, al sincronizar y al abrir Nutrición. */
export function refreshMealReminders(db: SQLiteDatabase): Promise<void> {
  // Uno a la vez: si dos llamadas se cruzaran, quedarían avisos repetidos.
  chain = chain.then(() => run(db)).catch(() => {});
  return chain;
}

async function run(db: SQLiteDatabase) {
  if (Platform.OS === 'web') return;
  const saved = JSON.parse((await getLocal(db, SAVED)) ?? '{"sig":"[]","ids":[]}') as { sig: string; ids: string[] };
  const { active, plan, access } = getNutrition();
  const today = bogotaDay();
  const list =
    active && plan && access.until && (await mealRemindersOn(db)) && (await Notifications.getPermissionsAsync()).granted
      ? mealReminders(plan, await listLogs(db, today, addDays(today, 1)), access.until, getFood, Date.now(), today)
      : [];
  const sig = JSON.stringify(list);
  if (sig === saved.sig) return;
  for (const id of saved.ids) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  const ids: string[] = [];
  for (const r of list) {
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: { title: r.title, body: r.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: 'comidas' },
      }),
    );
  }
  await setLocal(db, SAVED, JSON.stringify({ sig, ids }));
}
