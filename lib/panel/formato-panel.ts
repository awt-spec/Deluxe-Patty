import { horaCorta } from "../agenda/formato";

// Ayudas puras de texto y números para las pantallas del panel (tablas, buscador, gráficos), sin React, para probarlas solas.

/** "9:30 a. m." con espacios que no se cortan: en una columna angosta no queda la "m." sola en otro renglón. */
export const hora = (cuando: string | Date, zona: string) => horaCorta(new Date(cuando), zona).replace(/ /g, "\u00a0");

/** Sin tildes y en minúsculas, para buscar «mendez» y encontrar «Méndez». */
export function paraBuscar(t: string): string {
  return t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** ¿Están todas las palabras de la búsqueda? El orden no importa y los teléfonos se comparan sin espacios ni guiones. */
export function coincide(textoPreparado: string, busqueda: string): boolean {
  const q = paraBuscar(busqueda);
  if (!q) return true;
  const digitos = q.replace(/\D/g, "");
  if (digitos.length >= 4 && /^[\d\s()+-]+$/.test(q)) return textoPreparado.replace(/\D/g, "").includes(digitos);
  return q.split(" ").every((p) => textoPreparado.includes(p));
}

/** Compara para ordenar: los vacíos siempre al final, los textos sin mayúsculas ni tildes. */
export function comparar(a: string | number | null | undefined, b: string | number | null | undefined, direccion: "asc" | "desc"): number {
  const nada = (v: unknown) => v === null || v === undefined || v === "";
  if (nada(a) || nada(b)) return nada(a) === nada(b) ? 0 : nada(a) ? 1 : -1;
  const r = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "es", { sensitivity: "base", numeric: true });
  return direccion === "asc" ? r : -r;
}

/** Marcas redondas para el eje de un gráfico: de 0 a algo parejo por encima del máximo (3 a 5 marcas). */
export function marcasDelEje(maximo: number): number[] {
  if (!(maximo > 0)) return [0, 1];
  const base = 10 ** Math.floor(Math.log10(maximo));
  const paso = [0.25, 0.5, 1, 2, 2.5, 5].map((m) => m * base).find((p) => maximo / p <= 4 && (maximo >= 4 || Number.isInteger(p))) ?? base;
  const marcas: number[] = [];
  for (let v = 0; v < maximo + paso * 0.999; v += paso) marcas.push(Number(v.toPrecision(6)));
  return marcas;
}

/** 12500 → "12.500" (miles con punto y decimales con coma, como en Costa Rica). El navegador, con es-CR, pone espacios. */
export function miles(n: number, decimales = 0): string {
  const [entero = "0", resto] = Math.abs(n).toFixed(decimales).split(".");
  const signo = n < 0 && Number(n.toFixed(decimales)) !== 0 ? "-" : "";
  return `${signo}${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${resto ? `,${resto}` : ""}`;
}

/** Marca corta para el eje de un gráfico: 1500 → "1,5 mil", 2000000 → "2 M". */
export function compacto(n: number): string {
  const corta = (v: number) => {
    const r = Math.round(v * 10) / 10;
    return miles(r, Number.isInteger(r) ? 0 : 1);
  };
  if (n >= 1_000_000) return `${corta(n / 1_000_000)} M`;
  if (n >= 1000) return `${corta(n / 1000)} mil`;
  return Number.isInteger(n) ? miles(n) : miles(n, n < 1 ? 2 : 1);
}
