import type { MediaRow } from '@/data/exercises';
import type { StaffAccess } from '@/lib/nutrition';

// Lo último que el entrenador vio de un miembro (para abrir el editor de rutinas sin volver a pedirlo).
export type CloudRoutineExercise = {
  id: string;
  exercise_id: string;
  position: number;
  sets: number;
  rep_min: number;
  rep_max: number;
  rest_seconds: number | null;
  increment_kg: number | null;
  progression: 'double' | 'none';
  /** Falta si el servidor todavía no tiene la migración 0005. */
  warmup?: string | null;
  /** Falta si el servidor todavía no tiene la migración 0006. */
  cardio_min?: number | null;
};

export type CloudRoutine = {
  id: string;
  name: string;
  note: string | null;
  assigned_by: string | null;
  assigned_by_name: string | null;
  updated_at: string;
  exercises: CloudRoutineExercise[];
};

export type MemberDetail = {
  profile: { user_id: string; name: string; unit: 'kg' | 'lb'; experience: string; weekly_goal: number } | null;
  workouts: { id: string; name: string; started_at: string; finished_at: string; sets: number; volume_kg: number; cardio_s?: number }[];
  /** Minutos por semana, de la más vieja a la actual. `week` es el lunes (AAAA-MM-DD). */
  cardio?: { week: string; minutes: number }[];
  exercises: { exercise_id: string; sessions: number; best: number; last_at: string; trend: number[]; stalled: boolean; records: number }[];
  measurements: ({ id: string; measured_at: string; weight_kg: number | null } & Record<string, number | string | null>)[];
  routines: CloudRoutine[];
  role?: 'member' | 'trainer' | 'owner';
  /** Videos puestos solo para esta persona. Falta si el servidor todavía no tiene la migración 0007. */
  media?: MediaRow[];
  /** Estado de su alimentación. Falta si el servidor todavía no tiene la migración 0009. */
  nutrition?: StaffAccess;
};

const cache = new Map<string, MemberDetail>();

export function rememberMember(id: string, d: MemberDetail) {
  cache.set(id, d);
}

export function cachedMember(id: string): MemberDetail | undefined {
  return cache.get(id);
}
