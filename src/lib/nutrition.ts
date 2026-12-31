// Alimentación: reglas puras (sin React ni base de datos), con pruebas en scripts/test-logic.ts.

export type Slot = 'desayuno' | 'media_manana' | 'almuerzo' | 'algo' | 'pre' | 'post' | 'cena';
/** En el orden del día. */
export const SLOTS: { key: Slot; name: string; time: string }[] = [
  { key: 'desayuno', name: 'Desayuno', time: '07:00' },
  { key: 'media_manana', name: 'Media mañana', time: '10:00' },
  { key: 'almuerzo', name: 'Almuerzo', time: '12:30' },
  { key: 'algo', name: 'Algo', time: '16:00' },
  { key: 'pre', name: 'Antes de entrenar', time: '17:00' },
  { key: 'post', name: 'Después de entrenar', time: '18:30' },
  { key: 'cena', name: 'Cena', time: '20:00' },
];
export const slotName = (s: string) => SLOTS.find((x) => x.key === s)?.name ?? 'Comida';

export type Goal = 'bajar' | 'recomponer' | 'subir' | 'mantener';
export const GOALS: { key: Goal; title: string; detail: string }[] = [
  { key: 'bajar', title: 'Bajar grasa', detail: 'Pesar menos sin perder fuerza' },
  { key: 'recomponer', title: 'Bajar grasa y ganar músculo', detail: 'Más lento, sin cambiar mucho de peso' },
  { key: 'subir', title: 'Ganar músculo', detail: 'Subir de peso poco a poco' },
  { key: 'mantener', title: 'Mantenerme', detail: 'Comer mejor y seguir en mi peso' },
];
export const goalTitle = (g: string | null | undefined) => GOALS.find((x) => x.key === g)?.title ?? '';

export type Activity = 'poca' | 'ligera' | 'media' | 'alta';
export const ACTIVITIES: { key: Activity; title: string; detail: string; factor: number }[] = [
  { key: 'poca', title: 'Casi todo el día sentado', detail: 'Oficina, estudio, conducir', factor: 1.35 },
  { key: 'ligera', title: 'De pie o caminando a ratos', detail: 'Ventas, clases, oficios de la casa', factor: 1.5 },
  { key: 'media', title: 'Me muevo bastante', detail: 'Camino mucho o trabajo de pie todo el día', factor: 1.65 },
  { key: 'alta', title: 'Trabajo físico pesado', detail: 'Construcción, carga, campo', factor: 1.85 },
];

export type Sex = 'm' | 'f';
export type PhotoMode = 'off' | 'optional' | 'required';

/** Lo que decide el entrenador. `active` lo calcula el servidor; sin señal se mira la fecha. */
export type Access = { active: boolean; until?: string | null; photo_mode?: PhotoMode; photo_slots?: Slot[] };
export type StaffAccess = Access & { enabled?: boolean; note?: string | null; updated_at?: string };

export type Intake = {
  height_cm: number | null;
  birth_year: number | null;
  sex: Sex | null;
  activity: Activity | null;
  goal: Goal | null;
  allergies: string | null;
  intolerances: string | null;
  preferences: string | null;
  schedule: string | null;
  budget: string | null;
  conditions: string | null;
  consent_at: string | null;
};

export type Goals = { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
/** g: gramos. q y u: la medida casera como se ve ("1 taza"). */
export type PlanFood = { id: string; g: number; q?: number; u?: string };
export type PlanMeal = { slot: Slot; time?: string; note?: string; options: { foods: PlanFood[] }[] };
export type Supplement = { id: string; name: string; dose?: string; when?: string };
export type NutritionPlan = Goals & {
  id: string;
  name: string;
  goal: Goal;
  fiber_g: number | null;
  water_ml: number | null;
  /** Por qué va por debajo de 1.200 kcal. Solo lo recibe el equipo. */
  low_reason?: string | null;
  rest_day: Goals | null;
  meals: PlanMeal[];
  supplements: Supplement[];
  notes: string | null;
  author_name: string;
  created_at: string;
  updated_at: string;
};

// ───────── Fechas: siempre las de Bogotá, igual que el servidor (Colombia no cambia de hora) ─────────

const DAY = 86400000;
/** AAAA-MM-DD de hoy en Colombia. */
export function bogotaDay(now: number = Date.now()): string {
  return new Date(now - 5 * 3600_000).toISOString().slice(0, 10);
}
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}
export function diffDays(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); // 31 de enero + 1 mes = 28 de febrero
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/** "15 de enero" (con el año solo si no es el de hoy). */
export function dayText(day: string, today: string = bogotaDay()): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d} de ${MONTHS[m - 1]}${y !== Number(today.slice(0, 4)) ? ` de ${y}` : ''}`;
}
export function weekdayText(day: string): string {
  return WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
}
/** Lunes de la semana de ese día. */
export function mondayOf(day: string): string {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** ¿Se ve el módulo hoy? Vence solo, también sin señal. */
export function isActive(a: Access | null | undefined, today: string = bogotaDay()): boolean {
  return !!a?.active && !!a.until && a.until >= today;
}

export const ageOf = (birthYear: number | null | undefined, now = new Date()) => (birthYear ? now.getFullYear() - birthYear : null);

// ───────── Alertas del entrenador ─────────

export type NutritionOverview = {
  user_id: string;
  until: string;
  active: boolean;
  consent: boolean;
  has_plan: boolean;
  goal: Goal | null;
  meals: number;
  days7: number;
  days21: number;
  points7: number | null;
  points21: number | null;
  weights: { at: string; kg: number }[];
};

/** Porcentaje de comidas cumplidas (0 a 100). Null si todavía no hay días para contar. */
export function compliance(points: number | null, meals: number, days: number): number | null {
  if (points == null || meals <= 0 || days <= 0) return null;
  return Math.min(100, Math.round((points / (meals * days)) * 100));
}

export type WeightTrend = { from: number; to: number; delta: number; days: number };
/** Cómo se ha movido el peso en el último mes. Promedia los primeros y los últimos días: un peso suelto engaña. */
export function weightTrend(weights: { at: string; kg: number }[], today: string = bogotaDay()): WeightTrend | null {
  const from = addDays(today, -30);
  const w = weights.map((x) => ({ day: bogotaDay(Date.parse(x.at)), kg: x.kg })).filter((x) => x.day >= from).sort((a, b) => a.day.localeCompare(b.day));
  if (w.length < 2) return null;
  const first = w[0].day;
  const last = w[w.length - 1].day;
  const days = diffDays(first, last);
  if (days < 14 || diffDays(last, today) > 10) return null;
  const mean = (l: typeof w) => l.reduce((s, x) => s + x.kg, 0) / l.length;
  const a = mean(w.filter((x) => diffDays(first, x.day) <= 3));
  const b = mean(w.filter((x) => diffDays(x.day, last) <= 3));
  return { from: a, to: b, delta: b - a, days };
}

/**
 * "No cuadra": marca casi todo cumplido tres semanas y el peso dice otra cosa. La báscula es lo más difícil de engañar.
 * Tampoco acusa: puede ser que las porciones o las metas estén mal puestas.
 */
export function mismatch(o: Pick<NutritionOverview, 'goal' | 'meals' | 'days21' | 'points21' | 'weights'>, today: string = bogotaDay()): string | null {
  const pct = compliance(o.points21, o.meals, o.days21);
  if (pct == null || o.days21 < 21 || pct < 85) return null;
  const t = weightTrend(o.weights, today);
  if (!t) return null;
  const perWeek = t.delta / (t.days / 7);
  const weeks = `hace ${Math.round(t.days / 7)} semanas`;
  if (o.goal === 'bajar' && perWeek > -0.1) return perWeek > 0.1 ? `el peso sube ${weeks}` : `el peso no baja ${weeks}`;
  if (o.goal === 'subir' && perWeek < 0.05) return perWeek < -0.1 ? `el peso baja ${weeks}` : `el peso no sube ${weeks}`;
  if (o.goal === 'mantener' && Math.abs(perWeek) > 0.3) return `el peso ${perWeek > 0 ? 'sube' : 'baja'} ${weeks}`;
  return null;
}

/** Lo que el entrenador debería saber hoy, lo más urgente primero. */
export function nutritionAlerts(o: NutritionOverview, today: string = bogotaDay()): { label: string; tone: 'brasa' | 'muted' }[] {
  const out: { label: string; tone: 'brasa' | 'muted' }[] = [];
  const left = diffDays(today, o.until);
  if (left < 0) return [{ label: 'Alimentación vencida', tone: 'muted' }];
  if (left <= 3) out.push({ label: left === 0 ? 'Alimentación vence hoy' : left === 1 ? 'Alimentación vence mañana' : `Alimentación vence en ${left} días`, tone: 'brasa' });
  if (!o.consent) out.push({ label: 'Faltan sus datos de alimentación', tone: 'muted' });
  else if (!o.has_plan) out.push({ label: 'Falta su plan de alimentación', tone: 'brasa' });
  const pct = compliance(o.points7, o.meals, o.days7);
  const odd = mismatch(o, today);
  if (odd) out.push({ label: `Cumple casi todo, pero ${odd}`, tone: 'brasa' });
  if (pct != null && o.days7 >= 3 && pct < 60) out.push({ label: `Cumplió ${pct} % de las comidas`, tone: 'brasa' });
  return out;
}

// ───────── Calculadora (ayuda al entrenador; no obliga) ─────────

/** Calorías que gasta el cuerpo en reposo (Mifflin-St Jeor). */
export function restingKcal(x: { kg: number; cm: number; age: number; sex: Sex }): number {
  return Math.round(10 * x.kg + 6.25 * x.cm - 5 * x.age + (x.sex === 'm' ? 5 : -161));
}

const ADJUST: Record<Goal, number> = { bajar: -0.17, recomponer: -0.05, mantener: 0, subir: 0.1 };
const PROTEIN: Record<Goal, number> = { bajar: 2, recomponer: 2, mantener: 1.6, subir: 1.8 };
const to = (n: number, step: number) => Math.round(n / step) * step;
export const kcalOf = (g: Pick<Goals, 'protein_g' | 'carbs_g' | 'fat_g'>) => 4 * g.protein_g + 4 * g.carbs_g + 9 * g.fat_g;

/** Metas sugeridas. Los factores de actividad ya cuentan unas 3 o 4 sesiones de pesas por semana. */
export function suggestGoals(x: { kg: number; cm: number; age: number; sex: Sex; activity: Activity; goal: Goal }): Goals & { resting: number; spend: number } {
  const resting = restingKcal(x);
  const spend = Math.round(resting * (ACTIVITIES.find((a) => a.key === x.activity)?.factor ?? 1.5));
  // Nunca se sugiere por debajo de lo que gasta en reposo ni de 1.200.
  const kcal = to(Math.max(spend * (1 + ADJUST[x.goal]), resting, 1200), 50);
  const protein_g = to(Math.min(PROTEIN[x.goal] * x.kg, (0.35 * kcal) / 4), 5);
  const fat_g = to(Math.max(0.6 * x.kg, (0.27 * kcal) / 9), 5);
  const carbs_g = Math.max(0, to((kcal - 4 * protein_g - 9 * fat_g) / 4, 5));
  return { kcal, protein_g, carbs_g, fat_g, resting, spend };
}

/** Lo que hay que confirmar antes de guardar. `needsReason`: por debajo de 1.200 el servidor exige el motivo. */
export function goalWarnings(g: Goals, body: { kg?: number | null; resting?: number | null }): { needsReason: boolean; warnings: string[] } {
  const w: string[] = [];
  if (body.resting && g.kcal < body.resting) w.push(`Son menos calorías de las que gasta su cuerpo en reposo (${thousands(body.resting)}).`);
  if (body.kg && g.protein_g > 3 * body.kg) w.push('Es demasiada proteína: más de 3 g por kilo de peso.');
  if (body.kg && g.fat_g < 0.5 * body.kg) w.push('Es muy poca grasa: menos de 0,5 g por kilo de peso.');
  const sum = kcalOf(g);
  if (Math.abs(sum - g.kcal) > g.kcal * 0.1) w.push(`Proteína, carbohidratos y grasa suman ${thousands(sum)} calorías, no ${thousands(g.kcal)}.`);
  return { needsReason: g.kcal < 1200, warnings: w };
}

/** 1800 → "1.800" (como se escribe en Colombia). */
export function thousands(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

// ───────── Alimentos, medidas y totales ─────────

/** Valores por 100 g. */
export type Food = { id: string; name: string; group: string; kcal: number; protein: number; carbs: number; fat: number; fiber: number; measures: { u: string; g: number }[]; defaultQ: number; own?: boolean; hidden?: boolean };
export type Totals = { kcal: number; protein: number; carbs: number; fat: number; fiber: number };
export type Lookup = (id: string) => Food | undefined;
const ZERO: Totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };

export function totalsOf(foods: PlanFood[], lookup: Lookup): Totals {
  return foods.reduce((t, x) => {
    const f = lookup(x.id);
    if (!f) return t;
    const k = x.g / 100;
    return { kcal: t.kcal + f.kcal * k, protein: t.protein + f.protein * k, carbs: t.carbs + f.carbs * k, fat: t.fat + f.fat * k, fiber: t.fiber + f.fiber * k };
  }, ZERO);
}

/** El día con la opción A de cada comida (las demás opciones deberían dar parecido). */
export function dayTotals(meals: PlanMeal[], lookup: Lookup): Totals {
  return totalsOf(meals.flatMap((m) => m.options[0]?.foods ?? []), lookup);
}

/** Opciones B o C que se alejan mucho de la A: el miembro no debería notar diferencia al cambiarlas. */
export function unevenOptions(meal: PlanMeal, lookup: Lookup): number[] {
  const kcal = meal.options.map((o) => totalsOf(o.foods, lookup).kcal);
  return kcal.map((k, i) => (i > 0 && k > 0 && kcal[0] > 0 && Math.abs(k - kcal[0]) > Math.max(60, kcal[0] * 0.2) ? i : -1)).filter((i) => i >= 0);
}

export type Fit = 'bien' | 'casi' | 'lejos';
/** Qué tan cerca está el total de la meta: hasta 7 % bien, hasta 15 % casi. */
export function fitOf(value: number, goal: number): Fit {
  if (goal <= 0) return 'bien';
  const off = Math.abs(value - goal) / goal;
  return off <= 0.07 ? 'bien' : off <= 0.15 ? 'casi' : 'lejos';
}

const FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };
function plural(u: string): string {
  const [first, ...rest] = u.split(' ');
  const p = /[aeiouáéí]$/.test(first) ? `${first}s` : /ón$/.test(first) ? first.replace(/ón$/, 'ones') : /z$/.test(first) ? first.replace(/z$/, 'ces') : `${first}es`;
  // "arepa mediana" → "arepas medianas"; "palma de la mano" → "palmas de la mano".
  return [p, ...(rest.length === 1 ? [`${rest[0]}s`] : rest)].join(' ');
}
/** 1.5 → "1½". */
export function qText(q: number): string {
  const whole = Math.floor(q);
  const frac = FRACTIONS[String(Math.round((q - whole) * 100) / 100)];
  return frac ? `${whole || ''}${frac}` : String(Math.round(q * 100) / 100).replace('.', ',');
}
/** "1 taza", "½ taza", "2 huevos", "1½ cucharadas". */
export function measureText(q: number, u: string): string {
  return `${qText(q)} ${q > 1 ? plural(u) : u}`;
}
/** Cómo se lee una porción: la medida casera primero y los gramos después. */
export function portionText(x: PlanFood): string {
  const g = `${thousands(x.g)} g`;
  return x.u && x.q ? `${measureText(x.q, x.u)} · ${g}` : g;
}

/** La porción con la que entra un alimento: su medida casera de siempre. */
export function defaultPortion(f: Food): PlanFood {
  const m = f.measures[0];
  return m ? { id: f.id, g: Math.round(m.g * f.defaultQ), q: f.defaultQ, u: m.u } : { id: f.id, g: 100 };
}
/** Más o menos cantidad: de a media medida (o de a un cuarto si es poco); en gramos, de a 10. */
export function bumpPortion(x: PlanFood, dir: 1 | -1, f: Food | undefined): PlanFood {
  const m = x.u ? f?.measures.find((y) => y.u === x.u) : undefined;
  if (m && x.q) {
    const step = x.q < 0.5 || (x.q === 0.5 && dir < 0) ? 0.25 : 0.5;
    const q = Math.max(0.25, Math.min(20, x.q + dir * step));
    return { ...x, q, g: Math.round(m.g * q) };
  }
  return { ...x, g: Math.max(5, Math.min(2000, x.g <= 10 && dir < 0 ? 5 : Math.round((x.g + dir * 10) / 10) * 10)) };
}

/** Cambia de medida sin cambiar cuánta comida es (redondeado a cuartos). `null` = en gramos. */
export function inMeasure(x: PlanFood, u: string | null, f: Food | undefined): PlanFood {
  const m = u ? f?.measures.find((y) => y.u === u) : undefined;
  if (!m) return { id: x.id, g: x.g };
  const q = Math.max(0.25, Math.round((x.g / m.g) * 4) / 4);
  return { id: x.id, g: Math.round(m.g * q), q, u: m.u };
}

// ───────── Armar el plan ─────────

/** Un plan mientras se arma: igual al que se manda, sin lo que pone el servidor. */
export type Draft = Omit<NutritionPlan, 'id' | 'author_name' | 'created_at' | 'updated_at' | 'low_reason' | 'notes'> & { id?: string; low_reason: string; notes: string };

/** Cambia una meta y cuadra el resto: los carbohidratos se quedan con lo que sobra. */
export function changeGoal(g: Goals, key: keyof Goals, value: number): Goals {
  const n = { ...g, [key]: Math.max(0, Math.round(value)) };
  if (key === 'carbs_g') return { ...n, kcal: kcalOf(n) };
  return { ...n, carbs_g: Math.max(0, Math.round((n.kcal - 4 * n.protein_g - 9 * n.fat_g) / 4)) };
}

export const suggestWater = (kg: number | null) => Math.min(4000, to(35 * (kg ?? 70), 250));
export const suggestFiber = (kcal: number) => to((14 * kcal) / 1000, 5);
/** Día sin entreno: un 10 % menos, todo en carbohidratos. */
export const suggestRest = (g: Goals): Goals => changeGoal(g, 'kcal', to(g.kcal * 0.9, 50));

export type BodyData = { kg: number | null; cm: number | null; age: number | null; sex: Sex | null; activity: Activity | null };
export function suggestFor(b: BodyData | null, goal: Goal) {
  if (!b?.kg || !b.cm || !b.age || !b.sex || !b.activity) return null;
  return suggestGoals({ kg: b.kg, cm: b.cm, age: b.age, sex: b.sex, activity: b.activity, goal });
}

/** Plan nuevo: metas sugeridas (si hay datos) y las tres comidas de siempre, para solo llenarlas. */
export function newDraft(body: BodyData | null, goal: Goal): Draft {
  const s = suggestFor(body, goal);
  const g: Goals = s ? { kcal: s.kcal, protein_g: s.protein_g, carbs_g: s.carbs_g, fat_g: s.fat_g } : { kcal: 2000, protein_g: 130, carbs_g: 235, fat_g: 60 };
  return {
    ...g, name: '', goal, fiber_g: suggestFiber(g.kcal), water_ml: suggestWater(body?.kg ?? null), low_reason: '', rest_day: null, supplements: [], notes: '',
    meals: (['desayuno', 'almuerzo', 'cena'] as Slot[]).map(emptyMeal),
  };
}
export const emptyMeal = (slot: Slot): PlanMeal => ({ slot, time: SLOTS.find((s) => s.key === slot)!.time, options: [{ foods: [] }] });

export function draftFrom(p: NutritionPlan): Draft {
  return {
    id: p.id, name: p.name, goal: p.goal, kcal: p.kcal, protein_g: p.protein_g, carbs_g: p.carbs_g, fat_g: p.fat_g, fiber_g: p.fiber_g, water_ml: p.water_ml,
    low_reason: p.low_reason ?? '', rest_day: p.rest_day, meals: sortMeals(p.meals), supplements: p.supplements, notes: p.notes ?? '',
  };
}

/** Por hora; si alguna no tiene, por el orden del día. */
export function sortMeals(meals: PlanMeal[]): PlanMeal[] {
  const at = (m: PlanMeal) => m.time ?? SLOTS.find((s) => s.key === m.slot)?.time ?? '99';
  return [...meals].sort((a, b) => at(a).localeCompare(at(b)));
}

export const planName = (d: { name: string; goal: Goal; kcal: number }) => d.name.trim() || `${goalTitle(d.goal)} · ${thousands(d.kcal)}`;

/** Lo que se manda: sin comidas ni opciones vacías. */
export function readyDraft(d: Draft): Draft {
  const meals = sortMeals(d.meals)
    .map((m) => ({ ...m, options: m.options.filter((o) => o.foods.length) }))
    .filter((m) => m.options.length);
  return { ...d, name: planName(d), meals };
}

/** "07:00" → "7:00 a. m." */
export function timeText(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

// ───────── Alergias ─────────

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const SKIP = new Set(['los', 'las', 'una', 'uno', 'con', 'del', 'que', 'por', 'soy', 'muy', 'nada', 'ninguna', 'ninguno', 'alergia', 'alergico', 'alergica', 'cae', 'mal', 'todo', 'para', 'como', 'comer']);
const ALSO: Record<string, string[]> = {
  lactosa: ['lacte', 'leche', 'queso', 'yogur', 'kumis', 'crema'], gluten: ['pan', 'trigo', 'pasta', 'galleta', 'cebada', 'avena'],
  nuece: ['nuez', 'frutos', 'almendra'], nuez: ['frutos'], cacahuate: ['mani'], marisco: ['camaron', 'langost', 'cangrejo', 'jaiba', 'calamar', 'pulpo', 'mejillon', 'almeja', 'ostra', 'cazuela'],
};
/** Alimentos del plan que podrían chocar con una alergia, por comida: "Desayuno: Maní". */
export function allergenWarnings(meals: PlanMeal[], allergies: string | null | undefined, lookup: Lookup): { slot: Slot; names: string[] }[] {
  return meals.flatMap((m) => {
    const names = [...new Set(m.options.flatMap((o) => o.foods).map((x) => lookup(x.id)).filter((f): f is Food => !!f && mayBeAllergen(allergies, f)).map((f) => f.name))];
    return names.length ? [{ slot: m.slot, names }] : [];
  });
}

/** ¿Este alimento puede tener algo de lo que la persona no puede comer? Es una ayuda: avisa de más, no de menos. */
export function mayBeAllergen(allergies: string | null | undefined, food: { name: string; group: string }): boolean {
  if (!allergies) return false;
  const stems = plain(allergies).split(/[^a-z]+/).filter((w) => w.length >= 3 && !SKIP.has(w)).map((w) => (w.length > 4 ? w.replace(/s$/, '') : w));
  const all = stems.flatMap((s) => [s, ...(ALSO[s] ?? [])]);
  // Pescados y mariscos van en un mismo grupo, pero son alergias distintas: al de mariscos no se le marca el atún.
  const group = plain(food.group).replace(' y mariscos', '');
  const words = plain(`${food.name} ${group}`).split(/[^a-z]+/);
  return all.some((s) => words.some((w) => w.startsWith(s)));
}
