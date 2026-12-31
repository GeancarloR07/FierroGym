// Alimentos: los de la app (foods.json) más los propios del gimnasio.
// Fuente de foods.json: USDA FoodData Central (dominio público, CC0). `fdc` es el número de cada alimento allá,
// para poder revisar el dato. Los nombres, los grupos y las medidas caseras los pusimos nosotros.
import type { Food } from '@/lib/nutrition';
import raw from './foods.json';

type Raw = { id: string; n: string; g: string; k: number; p: number; c: number; f: number; fi: number; m: [string, number][]; d?: number };

export const FOODS: Food[] = (raw as unknown as Raw[]).map((r) => ({
  id: r.id, name: r.n, group: r.g, kcal: r.k, protein: r.p, carbs: r.c, fat: r.f, fiber: r.fi,
  measures: r.m.map(([u, g]) => ({ u, g })), defaultQ: r.d ?? 1,
}));
const BY_ID = new Map(FOODS.map((f) => [f.id, f]));

/** Alimento propio del gimnasio, como lo manda la nube. */
export type GymFoodRow = { food_id: string; name: string; grp: string; kcal: number; protein: number; carbs: number; fat: number; fiber: number; measure: string | null; measure_g: number | null; hidden: boolean };

let OWN = new Map<string, Food>();
export function setGymFoods(rows: GymFoodRow[]) {
  OWN = new Map(
    rows.map((r) => [
      r.food_id,
      {
        id: r.food_id, name: r.name, group: r.grp, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, fiber: r.fiber,
        measures: r.measure && r.measure_g ? [{ u: r.measure, g: r.measure_g }] : [], defaultQ: 1, own: true, hidden: r.hidden,
      },
    ]),
  );
}

export const FOOD_GROUPS = [...new Set(FOODS.map((f) => f.group))];

/** También encuentra los que el gimnasio quitó: los planes viejos los siguen mostrando. */
export function getFood(id: string, _v?: number): Food | undefined {
  return OWN.get(id) ?? BY_ID.get(id);
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const INDEX = new Map<string, string>();
const textOf = (f: Food) => {
  if (f.own) return norm(`${f.name} ${f.group}`);
  if (!INDEX.has(f.id)) INDEX.set(f.id, norm(`${f.name} ${f.group}`));
  return INDEX.get(f.id)!;
};

/** Busca por nombre o grupo, sin importar tildes. Primero los del gimnasio y los que empiezan por lo escrito. */
export function searchFoods(q: string, group: string | null, _v?: number): Food[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const all = [...[...OWN.values()].filter((f) => !f.hidden), ...FOODS];
  const hits = all.filter((f) => (!group || f.group === group) && words.every((w) => textOf(f).includes(w)));
  if (!words.length) return hits;
  const score = (f: Food) => (norm(f.name).startsWith(words[0]) ? 0 : norm(f.name).includes(words[0]) ? 1 : 2);
  return hits.map((f, i) => ({ f, i })).sort((a, b) => score(a.f) - score(b.f) || a.i - b.i).map((x) => x.f);
}
