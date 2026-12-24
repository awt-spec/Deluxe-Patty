// Formatos para lo que ve el corredor: fechas y precios como se escriben en Costa Rica.

import { inicioSinPartir } from "./whatsapp/formato";

/** "2026-10-19" → "19 de octubre". */
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("es-CR", { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(a, m - 1, d)),
  );
}

/**
 * Un instante ("2026-11-18T04:40:00Z") como día corto en la zona del corredor: a las 22:40 del 17 en Costa Rica dice
 * "17 de noviembre", no el 18 (antes se cortaba el texto ISO, que está en UTC).
 */
export function fechaCortaEn(instante: string, zona = "America/Costa_Rica"): string {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return fechaCorta(instante);
  return new Intl.DateTimeFormat("es-CR", { day: "numeric", month: "long", timeZone: zona }).format(d);
}

/** Hoy (o `dias` después) como "2026-11-17" en la zona del corredor. */
export function diaEn(zona = "America/Costa_Rica", dias = 0, ahora = new Date()): string {
  const d = new Date(ahora.getTime() + dias * 86_400_000);
  // en-CA escribe AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: zona }).format(d);
}

/** 520000, "USD" → "$520.000"; 850000, "CRC" → "₡850.000" (como `montoExacto`); otras monedas con su código. */
export function precio(valor: number, moneda: string | null): string {
  const cifra = Math.round(valor).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (moneda === "CRC") return `₡${cifra}`;
  return moneda === "USD" || moneda === null ? `$${cifra}` : `${moneda} ${cifra}`;
}

/**
 * Solo la cifra de los baños, para cuando la etiqueta va aparte ("Baños" con un ícono): 4.5 → "4½", 0.5 → "½",
 * 2 → "2"; otros decimales con coma (2.25 → "2,25"). Solo para cantidades de baños (no para precios).
 */
export function numeroBanos(n: number): string {
  const v = Math.round(n * 100) / 100;
  const entero = Math.trunc(v);
  const resto = Math.round((v - entero) * 100) / 100;
  if (resto === 0.5) return entero > 0 ? `${entero}½` : "½";
  if (resto === 0) return String(entero);
  return String(v).replace(".", ",");
}

/**
 * Baños como se dicen en Costa Rica: 4.5 → "4½ baños", 1 → "1 baño", 0.5 → "½ baño", 1.5 → "1½ baños"; otros decimales
 * con coma (2.25 → "2,25 baños"). Solo para cantidades de baños (no para precios).
 */
export function textoBanos(n: number): string {
  const v = Math.round(n * 100) / 100;
  return `${numeroBanos(v)} ${v === 1 || v === 0.5 ? "baño" : "baños"}`;
}

/**
 * Lo que cabe en `max` letras, con «…» si falta. Un emoji nunca queda a la mitad: media figura se ve como «�», y como el servidor y el
 * navegador la escriben distinto, la página entera se volvía a dibujar.
 */
export const acortar = (texto: string, max: number): string => (texto.length > max ? `${inicioSinPartir(texto, max).trimEnd()}…` : texto);

/** "1 día", "10 días". */
export const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

const LISTA = new Intl.ListFormat("es");
/** "Ana", "Ana y Luis", "Ana, Luis e Inés". Si la penúltima ya trae su «y», con coma: "tus casas, precio y fotos, y tu horario". */
export const enLista = (partes: string[]): string =>
  LISTA.formatToParts(partes)
    .map(({ value }, i, todas) => (i === todas.length - 2 && / [ye] /.test(todas[i - 1]?.value ?? "") ? `,${value}` : value))
    .join("");

/** "Ana, Luis y 3 más": en una frase no caben diez nombres. */
export const algunos = (nombres: string[], tope = 3): string => enLista(nombres.length > tope ? [...nombres.slice(0, tope - 1), `${nombres.length - tope + 1} más`] : nombres);
