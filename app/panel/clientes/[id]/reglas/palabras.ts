import { haceDias } from "@/lib/panel/atencion-reglas";

// Cómo se acomodan las palabras de la ficha: textos largos, horas y tiempos. Puro.

/** Hasta `n` letras, sin partir la última palabra. */
export function corto(t: string, n: number): string {
  const letras = Array.from(t);
  if (letras.length <= n) return t;
  const cabe = letras.slice(0, n - 1).join("");
  const fin = cabe.lastIndexOf(" ");
  return `${(fin >= n / 2 ? cabe.slice(0, fin) : cabe).replace(/[\s,;:·-]+$/u, "")}…`;
}

/** Para que ningún renglón empiece con «·» ni parta «4:00 p. m.». */
export const sinPuntoSuelto = (t: string) => t.replaceAll(" · ", "\u00a0· ").replace(/ ([ap])\. m\./gu, "\u00a0$1.\u00a0m.");

/** "hoy", "hace 12 días", "hace 3 meses", "hace más de un año". */
export function haceTiempo(dias: number): string {
  if (dias < 45) return haceDias(Math.max(0, dias));
  return dias < 365 ? `hace ${Math.max(2, Math.floor(dias / 30))} meses` : dias < 730 ? "hace más de un año" : `hace ${Math.floor(dias / 365)} años`;
}
