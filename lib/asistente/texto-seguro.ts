import { cifrasPermitidas, normalizarCifra } from "../redes/cifras";

// Regla del producto: las fechas y horas que ve el cliente las arma el código desde la agenda, y la asistente nunca
// inventa datos de una casa. Las instrucciones se lo piden al modelo, pero lo que escribe el modelo se revisa aquí antes
// de que llegue al cliente: una fecha, una hora o un monto que no está en los datos (fichas de las casas, lo que enseñó
// el corredor, la conversación o las visitas del cliente) no sale solo.
//
// Es a propósito estrecho: solo montos con su moneda y fechas u horas explícitas. Un "tengo 2 casas" no se toca. En la
// duda, la respuesta queda para que el corredor la revise; nunca se cambia una cifra por otra.

const MESES = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre";
const DIAS = "lunes|martes|miercoles|jueves|viernes|sabado|domingo";

/** Minúsculas, sin tildes, espacios simples y "a. m." / "p.m." como "am" / "pm". */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\b([ap])\.?\s?m\.?(?![\p{L}])/gu, "$1m")
    .replace(/\s+/g, " ")
    .trim();
}

const FECHAS: RegExp[] = [
  // 15 de enero, 3 de marzo de 2027
  new RegExp(`\\b\\d{1,2} de (?:${MESES})(?: de \\d{4})?\\b`, "g"),
  // 15/01/2027, 15-01-27 (con año: "1/2 baño" o "2-3 habitaciones" no son fechas)
  /\b\d{1,2}([/-])\d{1,2}\1\d{2,4}\b/g,
  // 10:30, 9:00 am
  /\b\d{1,2}:\d{2}(?: ?[ap]m)?\b/g,
  // 3 pm, 10am, a las 4
  /\b\d{1,2} ?[ap]m\b/g,
  /\ba las \d{1,2}\b/g,
  // los días por su nombre
  new RegExp(`\\b(?:${DIAS})\\b`, "g"),
];

// Un monto: con su moneda antes ($450,000 · USD 450.000 · ₡85 millones) o después (450 mil dólares · 300.000 colones).
const NUM = String.raw`\d[\d.,\s]*\d|\d`;
const MULT = String.raw`(?:\s?(?:mil(?:lones|lon)?|millón|k|m{1,2})\b)?`;
const MONTOS: RegExp[] = [
  new RegExp(String.raw`(?:us\$|\$|₡|usd|crc)\s?(?:${NUM})${MULT}`, "giu"),
  new RegExp(String.raw`\b(?:${NUM})${MULT}\s?(?:de\s)?(?:dolares|dólares|colones|usd|crc)\b`, "giu"),
];

/**
 * Lo que el texto del modelo dice de fechas, horas o montos y no sale de las fuentes. Vacío si todo cuadra.
 * Una fecha u hora vale si aparece tal cual en alguna fuente; un monto, si su valor está en alguna fuente.
 */
export function datosSinRespaldo(texto: string, fuentes: (string | null | undefined)[]): string[] {
  const fuente = normalizar(fuentes.filter(Boolean).join("\n"));
  const plano = normalizar(texto);
  const sinRespaldo: string[] = [];

  for (const re of FECHAS) {
    for (const m of plano.matchAll(re)) {
      if (!fuente.includes(m[0])) sinRespaldo.push(m[0]);
    }
  }

  const permitidas = cifrasPermitidas(...fuentes);
  for (const re of MONTOS) {
    for (const m of texto.matchAll(re)) {
      const valor = normalizarCifra(m[0].replace(/us\$|usd|crc|[$₡]/giu, " "));
      if (valor && !permitidas.has(valor)) sinRespaldo.push(m[0].trim());
    }
  }
  return [...new Set(sinRespaldo)];
}
