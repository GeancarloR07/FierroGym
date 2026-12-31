// Un plan de alimentación de verdad para las pruebas: lo usan demo-data.ts y test-logic.ts.
import { FOODS } from '../src/data/foods';
import type { PlanFood } from '../src/lib/nutrition';

const f = (id: string, q: number): PlanFood => {
  const m = FOODS.find((x) => x.id === id)!.measures[0];
  return { id, q, u: m.u, g: Math.round(m.g * q) };
};
export const DEMO_PLAN = {
  name: 'Bajar grasa · 2.200', goal: 'bajar', kcal: 2200, protein_g: 165, carbs_g: 225, fat_g: 70, fiber_g: 30, water_ml: 2750, low_reason: '', rest_day: { kcal: 2000, protein_g: 165, carbs_g: 175, fat_g: 70 },
  meals: [
    {
      slot: 'desayuno', time: '06:15', note: 'El café, sin azúcar',
      options: [
        { foods: [f('huevo', 3), f('arepa', 1), f('queso-campesino', 1), f('banano', 1)] },
        { foods: [f('avena', 0.5), f('leche-deslactosada', 1), f('whey', 1), f('fresa', 1), f('mani', 0.5)] },
      ],
    },
    { slot: 'almuerzo', time: '12:30', note: 'La ensalada, sin límite', options: [{ foods: [f('pechuga', 1.5), f('arroz-blanco', 1), f('frijol', 0.5), f('aguacate', 0.5), f('tomate', 1)] }, { foods: [f('res-magra', 1.5), f('papa', 2), f('lentejas', 0.5), f('aguacate', 0.5), f('lechuga', 1)] }] },
    { slot: 'algo', time: '16:00', options: [{ foods: [f('yogur-griego', 1), f('manzana', 1), f('almendras', 0.5)] }] },
    { slot: 'cena', time: '20:00', options: [{ foods: [f('atun-agua', 1), f('pasta', 1), f('brocoli', 1), f('aceite-oliva', 2)] }, { foods: [f('pollo-desmechado', 1), f('tortilla-trigo', 2), f('guacamole', 2), f('tomate', 1)] }] },
  ],
  supplements: [{ id: 's1', name: 'Creatina', dose: '5 g', when: 'Todos los días, a la hora que quiera' }],
  notes: 'Si te da hambre entre comidas, primero agua y ensalada. Los domingos puedes cambiar el almuerzo por lo de la casa.',
};
