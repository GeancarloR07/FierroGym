// Alimentación: reglas puras (sin React ni base de datos), con pruebas en scripts/test-logic.ts.

export type Slot = 'desayuno' | 'media_manana' | 'almuerzo' | 'algo' | 'pre' | 'post' | 'cena';
/** En el orden del día. */
export const SLOTS: { key: Slot; name: string }[] = [
  { key: 'desayuno', name: 'Desayuno' },
  { key: 'media_manana', name: 'Media mañana' },
  { key: 'almuerzo', name: 'Almuerzo' },
  { key: 'algo', name: 'Algo' },
  { key: 'pre', name: 'Antes de entrenar' },
  { key: 'post', name: 'Después de entrenar' },
  { key: 'cena', name: 'Cena' },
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
export type StaffAccess = Access & { enabled?: boolean; note?: string | null };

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

/** Lo que el entrenador debería saber hoy, lo más urgente primero. */
export function nutritionAlerts(o: NutritionOverview, today: string = bogotaDay()): { label: string; tone: 'brasa' | 'muted' }[] {
  const out: { label: string; tone: 'brasa' | 'muted' }[] = [];
  const left = diffDays(today, o.until);
  if (left < 0) return [{ label: 'Alimentación vencida', tone: 'muted' }];
  if (left <= 3) out.push({ label: left === 0 ? 'Alimentación vence hoy' : left === 1 ? 'Alimentación vence mañana' : `Alimentación vence en ${left} días`, tone: 'brasa' });
  if (!o.consent) out.push({ label: 'Faltan sus datos de alimentación', tone: 'muted' });
  else if (!o.has_plan) out.push({ label: 'Falta su plan de alimentación', tone: 'brasa' });
  const pct = compliance(o.points7, o.meals, o.days7);
  if (pct != null && o.days7 >= 3 && pct < 60) out.push({ label: `Cumplió ${pct} % de las comidas`, tone: 'brasa' });
  return out;
}
