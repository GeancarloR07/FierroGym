import type { Intake, NutritionPlan, StaffAccess } from '@/lib/nutrition';

/** Una comida registrada, como la recibe el equipo. */
export type CloudLog = {
  id: string; date: string; slot: string; status: 'ok' | 'swap' | 'skip'; option: number | null; foods: string | null;
  kcal: number | null; protein_g: number | null; photo_path: string | null; taken_at: string | null; photo_received_at: string | null; note: string | null; updated_at: string;
};
export type CloudDay = { date: string; water_ml: number | null; supplements: string | null; hunger: number | null; energy: number | null; note: string | null };
export type CloudCheckin = { week: string; weight_kg: number | null; feeling: number | null; note: string | null };

/** Lo que ve el equipo. Sin autorización o con el plan vencido solo llegan el acceso y el plan. */
export type MemberNutrition = {
  access: StaffAccess;
  consent: boolean;
  plan: (NutritionPlan & { member_id: string }) | null;
  since?: string;
  intake?: Intake | null;
  logs?: CloudLog[];
  days?: CloudDay[];
  checkins?: CloudCheckin[];
  weights?: { at: string; kg: number }[];
};

const cache = new Map<string, MemberNutrition>();
export function rememberNutrition(id: string, d: MemberNutrition) {
  cache.set(id, d);
}
export function cachedNutrition(id: string) {
  return cache.get(id);
}
