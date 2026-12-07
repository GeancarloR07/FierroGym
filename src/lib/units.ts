export type Unit = 'kg' | 'lb';

/** El peso corporal siempre se registra y se muestra en kilos, aunque las pesas estén en libras. */
export const BODY_UNIT: Unit = 'kg';

export const KG_PER_LB = 0.45359237;

export function toKg(value: number, unit: Unit): number {
  return unit === 'kg' ? value : value * KG_PER_LB;
}

export function fromKg(kg: number, unit: Unit): number {
  return unit === 'kg' ? kg : kg / KG_PER_LB;
}

/** Paso de los botones +/−: 2,5 kg o 5 lb. */
export function weightStep(unit: Unit): number {
  return unit === 'kg' ? 2.5 : 5;
}

/** Redondea al décimo más cercano en la unidad que ve el usuario. */
export function roundDisplay(value: number): number {
  return Math.round(value * 10) / 10;
}

/** 82.5 → "82,5" (coma decimal, como se escribe en Colombia). Discos: usa 2 decimales (1,25). */
export function formatNumber(value: number, maxDecimals = 1): string {
  const f = 10 ** maxDecimals;
  const r = Math.round(value * f) / f;
  return String(r).replace('.', ',');
}

export function formatWeight(kg: number | null | undefined, unit: Unit): string {
  if (kg == null) return '—';
  return `${formatNumber(fromKg(kg, unit))} ${unit}`;
}

/** Acepta "82,5" o "82.5". Devuelve null si no es un número válido. */
export function parseNumber(text: string): number | null {
  const n = Number(text.replace(',', '.').trim());
  return text.trim() === '' || Number.isNaN(n) ? null : n;
}
