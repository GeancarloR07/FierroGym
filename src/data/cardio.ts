// Cardio del catálogo con nombre de gimnasio colombiano. El JSON se genera con un script
// (scripts/build_exercises.py), así que estos cambios viven aparte y no se pierden al regenerarlo.
import type { Exercise } from './exercises';

/** Nombre en español para los que venían en inglés. */
export const CARDIO_NAMES: Record<string, string> = {
  '3666': 'Caminadora',
  '2138': 'Bicicleta estática',
  '2141': 'Elíptica',
  '2311': 'Escaladora',
  '2612': 'Saltar lazo',
  '0685': 'Correr',
  '0684': 'Trotar en el puesto',
  '0798': 'Bicicleta estática suave',
  '2331': 'Bicicleta elíptica',
};

const extra = (id: string, name: string, nameEn: string, equipment: string, steps: string[]): Exercise => ({
  id, name, nameEn, bodyPart: 'Cardio', target: 'Cardio', equipment, barbell: false, kind: 'cardio', steps, media: '',
});

/** Los que faltaban en el catálogo (todavía sin video). */
export const CARDIO_EXTRA: Exercise[] = [
  extra('fierro-remo', 'Remo', 'rowing machine', 'Máquina de remo', [
    'Ajusta las correas de los pies y toma el agarre con los brazos estirados.',
    'Empuja primero con las piernas, sin encorvar la espalda.',
    'Cuando las piernas estén casi estiradas, lleva el agarre hacia el abdomen.',
    'Vuelve en orden contrario: brazos, tronco y piernas, sin afán.',
  ]),
  extra('fierro-caminar', 'Caminar', 'walking', 'Peso corporal', [
    'Camina a un paso que te acelere un poco la respiración, pero te deje hablar.',
    'Mantén la espalda recta y mueve los brazos con naturalidad.',
  ]),
];

/** Los que se ofrecen de entrada al agregar cardio, del más común al menos. */
export const CARDIO_PICKS = ['3666', '2138', '2141', '2311', 'fierro-remo', '2612', 'fierro-caminar', '0685'];
