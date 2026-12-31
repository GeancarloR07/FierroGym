/**
 * Cómo usa Fierro cada persona. Por seguridad nadie se vuelve entrenador por su cuenta:
 * hace falta el código que da el dueño, y ser dueño exige crear el gimnasio (o que te lo pasen).
 */
export type UseRole = 'entreno' | 'entrenador' | 'dueno';
export type GymRole = 'member' | 'trainer' | 'owner';
export type RoleGym = { name: string; role: GymRole } | null;

export const ROLE_OPTIONS: { key: UseRole; title: string; detail: string }[] = [
  { key: 'entreno', title: 'Voy a entrenar', detail: 'Registra tus entrenos y mira tu progreso.' },
  { key: 'entrenador', title: 'Soy entrenador', detail: 'Mira cómo van tus miembros y mándales rutinas.' },
  { key: 'dueno', title: 'Soy dueño de un gimnasio', detail: 'Crea tu gimnasio e invita a tu equipo y a tus miembros.' },
];

export const GYM_ROLE_LABEL: Record<GymRole, string> = {
  member: 'Miembro',
  trainer: 'Entrenador',
  owner: 'Dueño y entrenador',
};

export function currentRole(gym: RoleGym): UseRole | null {
  if (!gym) return null;
  return gym.role === 'owner' ? 'dueno' : gym.role === 'trainer' ? 'entrenador' : 'entreno';
}

/** Lo que falta para pasar a ese rol, según el gimnasio en el que ya está. */
export type RoleStep =
  | { kind: 'listo' } // ya es eso
  | { kind: 'codigo'; label: string; help: string; optional: boolean }
  | { kind: 'crear'; help: string }
  | { kind: 'bloqueado'; help: string; leave: boolean };

export function roleStep(target: UseRole, gym: RoleGym): RoleStep {
  if (gym && currentRole(gym) === target) return { kind: 'listo' };
  if (gym?.role === 'owner') {
    return {
      kind: 'bloqueado',
      leave: false,
      help: `Eres el dueño de ${gym.name}. Para dejar de serlo, pásale el gimnasio a otra persona: Equipo → toca a la persona → Pasarle el gimnasio.`,
    };
  }
  if (target === 'dueno') {
    return gym
      ? { kind: 'bloqueado', leave: true, help: `Ahora estás en ${gym.name}. Para crear tu propio gimnasio, primero sal de ese.` }
      : { kind: 'crear', help: 'Al crearlo te damos dos códigos: uno para tus miembros y otro para tus entrenadores.' };
  }
  if (target === 'entrenador') {
    return {
      kind: 'codigo',
      label: 'Código de entrenadores',
      optional: false,
      help: 'Te lo da el dueño del gimnasio. Por seguridad, sin ese código nadie puede ver a los miembros.',
    };
  }
  return {
    kind: 'codigo',
    label: gym ? 'Código de miembros' : 'Código de tu gimnasio (opcional)',
    optional: !gym,
    help: gym
      ? `Con el código de miembros sigues en ${gym.name}, pero dejas de ver a los demás.`
      : 'Si no tienes código, sigue sin él. Lo puedes poner después en Perfil.',
  };
}

export function canContinue(step: RoleStep, code: string, gymName: string) {
  if (step.kind === 'listo') return true;
  if (step.kind === 'crear') return gymName.trim().length >= 2;
  if (step.kind === 'codigo') return code.trim().length >= 6 || (step.optional && !code.trim());
  return false;
}
