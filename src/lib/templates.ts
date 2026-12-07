// Rutinas prearmadas. En la fase 4 el entrenador o el admin del gimnasio podrá editarlas.
export type TemplateExercise = { id: string; sets: number; min: number; max: number };
export type TemplateRoutine = { name: string; exercises: TemplateExercise[] };
export type Template = { key: string; title: string; detail: string; routines: TemplateRoutine[] };

const e = (id: string, sets: number, min: number, max: number): TemplateExercise => ({ id, sets, min, max });

const PIERNA: TemplateRoutine = {
  name: 'Pierna',
  exercises: [e('0043', 4, 6, 10), e('0085', 3, 8, 10), e('0739', 3, 10, 12), e('0586', 3, 10, 15), e('0585', 3, 12, 15), e('0605', 4, 10, 15)],
};

export const TEMPLATES: Template[] = [
  {
    key: 'fullbody',
    title: 'Full Body',
    detail: '1 rutina · 3 días por semana',
    routines: [
      {
        name: 'Full Body',
        exercises: [e('0043', 3, 6, 10), e('0025', 3, 6, 10), e('0027', 3, 8, 12), e('0405', 3, 8, 12), e('0599', 2, 10, 15), e('0031', 2, 10, 15), e('0201', 2, 10, 15)],
      },
    ],
  },
  {
    key: 'torso-pierna',
    title: 'Torso / Pierna',
    detail: '2 rutinas · 4 días por semana',
    routines: [
      {
        name: 'Torso',
        exercises: [e('0025', 4, 6, 10), e('0027', 4, 6, 10), e('0314', 3, 8, 12), e('0198', 3, 8, 12), e('0334', 3, 12, 15), e('0031', 2, 10, 12), e('0201', 2, 10, 12)],
      },
      PIERNA,
    ],
  },
  {
    key: 'ppl',
    title: 'Empuje / Jalón / Pierna',
    detail: '3 rutinas · 3 a 6 días por semana',
    routines: [
      {
        name: 'Empuje',
        exercises: [e('0025', 4, 6, 10), e('0405', 3, 8, 12), e('0314', 3, 8, 12), e('0334', 3, 12, 15), e('0201', 3, 10, 12), e('0194', 2, 10, 15)],
      },
      {
        name: 'Jalón',
        exercises: [e('0652', 3, 6, 10), e('0027', 3, 8, 10), e('0861', 3, 10, 12), e('2292', 3, 12, 15), e('0031', 3, 10, 12), e('0313', 2, 10, 12)],
      },
      PIERNA,
    ],
  },
];
