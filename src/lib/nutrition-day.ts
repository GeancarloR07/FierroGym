// El día a día de la alimentación: lo que registra la persona. Reglas puras, con pruebas en scripts/test-logic.ts.
import {
  addDays, bogotaDay, compliance, dayText, diffDays, measureText, mondayOf, slotName, sortMeals, timeText, totalsOf, type Access, type Food, type Goals, type Lookup, type NutritionPlan, type PhotoMode, type PlanFood, type PlanMeal, type Slot,
  type Totals,
} from './nutrition';

/** ok = la cumplió · swap = la cambió · skip = no comió. */
export type LogStatus = 'ok' | 'swap' | 'skip';
export type MealLog = {
  id: string; date: string; slot: Slot; status: LogStatus;
  /** 0 = A, 1 = B, 2 = C. Null: comió algo que no estaba en el plan. */
  option: number | null;
  foods: PlanFood[]; kcal: number | null; protein_g: number | null; photo_path: string | null; taken_at: string | null; note: string | null;
};
export type DayRow = { water_ml: number; supplements: string[] };

/** Igual que en el servidor (gym_nutrition_overview): otra opción del plan vale lo mismo; otra cosa, la mitad. */
export function pointsOf(l: Pick<MealLog, 'status' | 'option'>): number {
  if (l.status === 'skip') return 0;
  return l.status === 'ok' || l.option != null ? 1 : 0.5;
}

/** Con tres de cada cuatro comidas el día cuenta: no se exige que sea perfecto. */
const GOOD = 0.75;
/** La proteína casi nunca cae exacta: con el 90 % cuenta. */
const PROTEIN_OK = 0.9;

export type DayProgress = { total: number; logged: number; kept: number; points: number; kcal: number; protein: number; complete: boolean; good: boolean };
export function dayProgress(meals: PlanMeal[], logs: MealLog[]): DayProgress {
  const mine = logs.filter((l) => meals.some((m) => m.slot === l.slot));
  const points = mine.reduce((s, l) => s + pointsOf(l), 0);
  const eaten = logs.filter((l) => l.status !== 'skip');
  return {
    total: meals.length, logged: mine.length, kept: mine.filter((l) => l.status !== 'skip').length, points,
    kcal: eaten.reduce((s, l) => s + (l.kcal ?? 0), 0), protein: eaten.reduce((s, l) => s + (l.protein_g ?? 0), 0),
    complete: meals.length > 0 && mine.length === meals.length, good: meals.length > 0 && points >= meals.length * GOOD,
  };
}

/** Metas de ese día: si el plan trae otras para los días sin entreno, valen hasta que entrene. */
export function goalsFor(plan: NutritionPlan, trained: boolean): Goals {
  return plan.rest_day && !trained ? plan.rest_day : plan;
}

/** Días seguidos llegando a la proteína. Hoy suma si ya llegó, y si no, no rompe la racha. */
export function proteinStreak(protein: Record<string, number>, goal: number, today: string): number {
  const ok = (d: string) => goal > 0 && (protein[d] ?? 0) >= goal * PROTEIN_OK;
  let d = ok(today) ? today : addDays(today, -1);
  let n = 0;
  while (ok(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export type WeekDay = { date: string; good: boolean; logged: boolean; future: boolean };
/** Lunes a domingo de la semana de `today`. */
export function weekOf(meals: PlanMeal[], logs: MealLog[], today: string): WeekDay[] {
  const mon = mondayOf(today);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(mon, i);
    const p = dayProgress(meals, logs.filter((l) => l.date === date));
    return { date, good: p.good, logged: p.logged > 0, future: date > today };
  });
}

const minutes = (t: string | undefined) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : 0);
/** La comida que va abierta: la última que ya tocaba y no se ha registrado; si no, la que sigue. */
export function currentMeal(meals: PlanMeal[], logs: MealLog[], nowMinutes: number | null): Slot | null {
  const left = sortMeals(meals).filter((m) => !logs.some((l) => l.slot === m.slot));
  if (!left.length) return null;
  const due = nowMinutes == null ? [] : left.filter((m) => minutes(m.time) <= nowMinutes + 45);
  return (due.at(-1) ?? left[0]).slot;
}
/** Minutos desde la medianoche en Colombia. */
export function bogotaMinutes(now: number = Date.now()): number {
  const d = new Date(now - 5 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Lo que se guarda al registrar: los alimentos con lo que aportan, para que un cambio de plan no toque lo ya comido. */
export function snapshot(foods: PlanFood[], lookup: Lookup): { foods: PlanFood[]; kcal: number; protein_g: number } {
  const t: Totals = totalsOf(foods, lookup);
  return { foods: foods.slice(0, 15), kcal: Math.round(t.kcal), protein_g: Math.round(t.protein) };
}
/** El servidor corta los textos a 1.000 letras: si no cabe, van solo los gramos. */
export function foodsJson(foods: PlanFood[]): string {
  const full = JSON.stringify(foods);
  if (full.length <= 950) return full;
  let short = foods.map((f) => ({ id: f.id, g: f.g }));
  while (JSON.stringify(short).length > 950) short = short.slice(0, -1);
  return JSON.stringify(short);
}
/** ¿Lo que comió es igual a alguna opción del plan? Entonces cuenta completo. */
export function matchOption(meal: PlanMeal | undefined, foods: PlanFood[]): number | null {
  const key = (l: PlanFood[]) => l.map((f) => `${f.id}:${f.g}`).sort().join();
  const i = meal?.options.findIndex((o) => key(o.foods) === key(foods)) ?? -1;
  return i >= 0 ? i : null;
}

/** Lo que comió y no estaba en el plan de esa comida (si solo quitó cosas, lo que quedó). */
export function newFoods(meal: PlanMeal | undefined, log: Pick<MealLog, 'foods'>): PlanFood[] {
  const planned = new Set(meal?.options.flatMap((o) => o.foods.map((f) => f.id)));
  const extra = log.foods.filter((f) => !planned.has(f.id));
  return extra.length ? extra : log.foods;
}

const LETTERS = ['A', 'B', 'C'];
/** En una frase, qué pasó con esa comida. `you`: se lo dice a la misma persona. */
export function logText(meal: PlanMeal | undefined, l: Pick<MealLog, 'status' | 'option' | 'foods'>, nameOf: (id: string) => string | undefined, you: boolean): string {
  if (l.status === 'skip') return you ? 'No comiste' : 'No comió';
  if (l.status === 'ok' || l.option != null) return `${you ? 'Cumplida' : 'Cumplió'}${l.option != null && (meal?.options.length ?? 0) > 1 ? ` · opción ${LETTERS[l.option] ?? ''}` : ''}`;
  return `${you ? 'Cambiaste' : 'Cambió'}: ${newFoods(meal, l).map((f) => nameOf(f.id)).filter(Boolean).join(', ') || 'otra cosa'}`;
}

// ───────── Lista de mercado ─────────

// En el plan los alimentos van ya cocinados; en la tienda se compran crudos o secos.
// Cuánto crudo hace falta por cada gramo cocido (rendimientos de cocina usuales).
function rawFactor(f: Food): number {
  const n = f.name.toLowerCase();
  if (/crud|en polvo|en agua|en aceite|en salsa|frit[oa]|apanad/.test(n)) return 1;
  if (f.group === 'Granos' && /cocid/.test(n)) return 0.42;
  if (/^arroz.*cocid/.test(n)) return 0.36;
  if (/^pasta.*cocid/.test(n)) return 0.45;
  if (/^(quinua|cuscús|cebada).*cocid/.test(n)) return 0.38;
  if (/^avena cocida/.test(n)) return 0.17;
  if (f.group === 'Carnes y pollo') return 1.33;
  if (f.group === 'Pescados y mariscos') return 1.25;
  return 1;
}
const COOKED = / (cocid[oa]s?|asad[oa]s?|a la plancha|desmechad[oa]s?|al horno|a la parrilla)(?= |$)/gi;
// Medidas de servir, no de comprar: de estas solo se dice el peso.
const SERVED = /^(taza|vaso|cucharada|cucharadita|puñado|porción|palma|trozo|plato|copa|cucharón|cuadrito|tajada|bola|unidad|tinto|presa|tallo)/;

export type MarketItem = { id: string; name: string; amount: string; grams: number };
export type MarketGroup = { group: string; items: MarketItem[] };

export function weightText(g: number, liquid = false): string {
  const [small, big] = liquid ? ['ml', 'litros'] : ['g', 'kg'];
  if (g >= 1000) return `${String(Math.round(g / 100) / 10).replace('.', ',')} ${big}`;
  const r = g >= 200 ? Math.ceil(g / 50) * 50 : Math.ceil(g / 10) * 10;
  return r >= 1000 ? `1 ${liquid ? 'litro' : big}` : `${r} ${small}`;
}

/** Lo que hay que comprar para `days` días. Con `vary`, las opciones se reparten (A lunes, B martes…); sin él, siempre la A. */
export function marketList(meals: PlanMeal[], lookup: Lookup, groups: string[], opts: { vary: boolean; days?: number }): MarketGroup[] {
  const total = new Map<string, number>();
  for (let d = 0; d < (opts.days ?? 7); d++) {
    for (const m of meals) {
      const options = m.options.filter((o) => o.foods.length);
      if (!options.length) continue;
      for (const x of options[opts.vary ? d % options.length : 0].foods) total.set(x.id, (total.get(x.id) ?? 0) + x.g);
    }
  }
  const out = new Map<string, MarketItem[]>();
  for (const [id, cooked] of total) {
    const f = lookup(id);
    if (!f) continue;
    const factor = rawFactor(f);
    const grams = cooked * factor;
    const m = f.measures[0];
    const liquid = m?.u === 'vaso' && /^(leche|kumis|jugo|agua|bebida|gaseosa)/i.test(f.name);
    const count = m && factor === 1 && !SERVED.test(m.u) ? Math.ceil(cooked / m.g - 0.05) : 0;
    const name = f.name.replace(COOKED, '');
    const amount = count ? `${measureText(count, m.u)} · ${weightText(grams)}` : `${weightText(grams, liquid)}${factor > 1 ? ' en crudo' : factor < 1 ? ' en seco' : ''}`;
    out.set(f.group, [...(out.get(f.group) ?? []), { id, name, amount, grams }]);
  }
  const rank = (g: string) => (groups.indexOf(g) + 1 || 99);
  return [...out].sort((a, b) => rank(a[0]) - rank(b[0])).map(([group, items]) => ({ group, items: items.sort((a, b) => b.grams - a.grams) }));
}

/** La lista en texto, para mandarla por WhatsApp. */
export function marketText(list: MarketGroup[], done: Set<string>): string {
  return list
    .map((g) => ({ ...g, items: g.items.filter((i) => !done.has(i.id)) }))
    .filter((g) => g.items.length)
    .map((g) => `*${g.group}*\n${g.items.map((i) => `• ${i.name}: ${i.amount}`).join('\n')}`)
    .join('\n\n');
}

// ───────── Recordatorios ─────────

const CALL: Record<Slot, string> = {
  desayuno: 'Hora del desayuno', media_manana: 'Tu media mañana', almuerzo: 'Hora del almuerzo', algo: 'Hora del algo',
  pre: 'Come algo antes de entrenar', post: 'Come después de entrenar', cena: 'Hora de la cena',
};
export type MealReminder = { at: number; title: string; body: string };
/**
 * Avisos de los próximos días. Son pocos a propósito: si la persona deja de abrir la app, dejan de llegar.
 * No avisa lo que ya registró ni después de que se vence el plan.
 */
export function mealReminders(plan: Pick<NutritionPlan, 'meals'>, logs: Pick<MealLog, 'date' | 'slot'>[], until: string, lookup: Lookup, now: number, today: string, days = 5): MealReminder[] {
  const out: MealReminder[] = [];
  for (let d = 0; d < days; d++) {
    const date = addDays(today, d);
    if (date > until) break;
    for (const m of plan.meals) {
      if (!m.time || logs.some((l) => l.date === date && l.slot === m.slot)) continue;
      const at = Date.parse(`${date}T${m.time}:00-05:00`);
      if (at <= now) continue;
      const foods = m.options[0]?.foods.map((f) => lookup(f.id)?.name).filter(Boolean).slice(0, 4).join(', ');
      out.push({ at, title: CALL[m.slot] ?? slotName(m.slot), body: foods || 'Registra tu comida en Fierro.' });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 40); // iOS guarda máximo 64 en total
}

// ───────── Cómo le fue en la semana ─────────

export const FEELINGS = ['Muy difícil', 'Difícil', 'Normal', 'Bien', 'Muy bien'] as const;
/** La semana por la que se pregunta: el domingo (o hasta el martes, si se le pasó). Null = hoy no se pregunta. */
export function checkinWeek(today: string, planSince: string): string | null {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  if (dow > 2) return null;
  const week = mondayOf(addDays(today, -2));
  return planSince <= addDays(week, 4) ? week : null; // con menos de tres días de plan no hay mucho que contar
}

// ───────── Fotos ─────────

/** ¿Qué se le ofrece en esta comida? La foto es del momento: solo hoy. */
export function photoFor(access: Pick<Access, 'photo_mode' | 'photo_slots'>, slot: Slot, isToday: boolean): PhotoMode {
  if (!isToday || !access.photo_mode || access.photo_mode === 'off') return 'off';
  if (access.photo_mode === 'required') return (access.photo_slots ?? []).includes(slot) ? 'required' : 'optional';
  return 'optional';
}

const clock = (at: string) => {
  const m = bogotaMinutes(Date.parse(at));
  return timeText(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
};
/** "Tomada a las 12:40 p. m." y, si tardó en llegar, cuándo llegó. La hora de llegada la pone el servidor. */
export function photoTimes(takenAt: string | null, receivedAt: string | null): string {
  if (!takenAt) return '';
  const day = bogotaDay(Date.parse(takenAt));
  let text = `Tomada a las ${clock(takenAt)}`;
  if (receivedAt && Date.parse(receivedAt) - Date.parse(takenAt) > 3 * 3600_000) {
    const got = bogotaDay(Date.parse(receivedAt));
    text += ` · llegó ${got === day ? 'a las' : `el ${dayText(got, day)} a las`} ${clock(receivedAt)}`;
  }
  return text;
}

// ───────── Lo que ve el entrenador ─────────

type RemoteLog = Omit<MealLog, 'foods' | 'slot'> & { slot: string; foods: string | null };
export function readLogs<T extends RemoteLog>(rows: T[] | undefined): (Omit<T, 'foods' | 'slot'> & { slot: Slot; foods: PlanFood[] })[] {
  return (rows ?? []).map((r) => {
    let foods: PlanFood[] = [];
    try {
      const x = JSON.parse(r.foods ?? '[]');
      if (Array.isArray(x)) foods = x;
    } catch {
      // una fila rara no daña la pantalla
    }
    return { ...r, slot: r.slot as Slot, foods };
  });
}

export type FollowUp = { pct7: number | null; pct28: number | null; water: number | null; supplements: number | null; days21: number; points21: number; start: string; days: number };
/** Cumplimiento de los últimos 7 y 28 días completos (hoy no cuenta: todavía le faltan comidas). */
export function followUp(plan: Pick<NutritionPlan, 'meals' | 'supplements' | 'created_at'>, since: string, logs: MealLog[], days: { date: string; water_ml: number | null; supplements: string | null }[], today: string): FollowUp {
  const created = bogotaDay(Date.parse(plan.created_at));
  const start = since > created ? since : created;
  const total = Math.max(0, diffDays(start, today));
  const points = (n: number) => {
    const from = addDays(today, -Math.min(n, total));
    return logs.filter((l) => l.date >= from && l.date < today).reduce((s, l) => s + pointsOf(l), 0);
  };
  const pct = (n: number) => compliance(points(n), plan.meals.length, Math.min(n, total));
  const week = days.filter((d) => d.date >= addDays(today, -Math.min(7, total)) && d.date < today);
  const n7 = Math.min(7, total);
  const taken = week.reduce((s, d) => s + readList(d.supplements).filter((id) => plan.supplements.some((x) => x.id === id)).length, 0);
  return {
    pct7: pct(7), pct28: pct(28), days21: Math.min(21, total), points21: points(21), start, days: total,
    water: n7 ? Math.round(week.reduce((s, d) => s + (d.water_ml ?? 0), 0) / n7) : null,
    supplements: n7 && plan.supplements.length ? Math.min(100, Math.round((taken / (n7 * plan.supplements.length)) * 100)) : null,
  };
}

export type CoachDay<L extends MealLog = MealLog> = { date: string; kept: number; total: number; rows: { slot: Slot; meal: PlanMeal | undefined; log: L | null }[] };
/** Día por día, de hoy hacia atrás. Lo que no registró también se ve, menos lo de hoy que todavía no toca. */
export function coachDays<L extends MealLog>(meals: PlanMeal[], logs: L[], start: string, today: string, n: number): CoachDay<L>[] {
  const out: CoachDay<L>[] = [];
  for (let i = 0; i < n; i++) {
    const date = addDays(today, -i);
    if (date < start) break;
    const mine = logs.filter((l) => l.date === date);
    const rows: CoachDay<L>['rows'] = sortMeals(meals).map((meal) => ({ slot: meal.slot, meal, log: mine.find((l) => l.slot === meal.slot) ?? null }));
    // Comidas que ya no están en el plan, pero ese día sí.
    for (const l of mine) if (!meals.some((m) => m.slot === l.slot)) rows.push({ slot: l.slot, meal: undefined, log: l });
    out.push({ date, kept: mine.filter((l) => l.status !== 'skip').length, total: rows.length, rows: date === today ? rows.filter((r) => r.log) : rows });
  }
  return out;
}

const readList = (s: string | null): string[] => {
  try {
    const x = JSON.parse(s ?? '[]');
    return Array.isArray(x) ? x : [];
  } catch {
    return [];
  }
};
