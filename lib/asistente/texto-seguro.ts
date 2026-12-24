import type { Mensaje } from "../datos/tipos";
import { normalizarCifra } from "../redes/cifras";

// Regla del producto: las fechas y horas que ve el cliente las arma el código desde la agenda, y la asistente nunca
// inventa datos de una casa. Las instrucciones se lo piden al modelo, pero lo que escribe el modelo se revisa aquí antes
// de que llegue al cliente: una fecha, una hora o un monto que no está en los datos (fichas de las casas, lo que enseñó
// el corredor, la conversación o las visitas del cliente) no sale solo.
//
// Es a propósito estrecho: solo montos con su moneda y fechas u horas explícitas. Un "tengo 2 casas" no se toca. En la
// duda, la respuesta queda para que el corredor la revise; nunca se cambia una cifra por otra.

/**
 * Si de verdad llegó o salió. Una respuesta que quedó por revisar o que no se mandó, el cliente nunca la leyó: ni es parte de la
 * conversación ni respalda una cifra. Si respaldara, un monto inventado que se frenó una vez saldría solo a la siguiente.
 */
export const seDijo = (m: Pick<Mensaje, "estado_borrador">) => m.estado_borrador !== "pendiente" && m.estado_borrador !== "descartado";

const MESES = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre";
const DIAS = "lunes|martes|miercoles|jueves|viernes|sabado|domingo";
// La asistente contesta en inglés a quien le escribe en inglés. Sin "mar" (mar de playa), que solo cuenta en español
// pegado a un número.
const MESES_EN = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|apr|jun|jul|aug|sept|sep|oct|nov|dec";
const DIAS_EN = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const MESES_CORTOS = "ene|feb|mar|abr|may|jun|jul|ago|sept|sep|set|oct|nov|dic";
const DIAS_CORTOS = "lun|mar|mie|jue|vie|sab|dom|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun";
const HORAS_PALABRAS = "una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce";
// Lo que sigue a "las 3" o "sab 3" cuando no es una hora ni una fecha: "a las 3 habitaciones", "al mar 3 cuartos".
const NO_ES_HORA = String.raw`(?!\s*(?:habitaci|cuart|ban|recamar|dormitori|casa|propiedad|opcion|univers|cuadra|planta|piso|parqueo|cochera|garaje|metro|m2|m²|km|kilometr|hora|minut|semana|dia|mes|ano|ambiente|persona|lote|unidad|torre|edifici|apartament|escuela|colegio|nivel|carro|vehicul|local|oficina|bedroom|bath|home|house|propert|room|car|level|floor|minute|hour|day|week|month|year|mile|block|school))`;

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

// Cada patrón es una fecha, hora o día explícito. Si trae el grupo "n", eso es lo que se busca en las fuentes (sin la
// preposición: "entre las 2" vale si las fuentes dicen "a las 2:00").
const FECHAS: RegExp[] = [
  // 15 de enero, 3 de marzo de 2027, 1ro de febrero, 1° de febrero
  new RegExp(`\\b\\d{1,2}(?:ro|ero|°|º)? de (?:${MESES})(?: de \\d{4})?\\b`, "g"),
  // febrero 20 (el año suelto, "febrero 2027", no cuenta)
  new RegExp(`\\b(?:${MESES}) \\d{1,2}\\b`, "g"),
  // 20 ene, 3 dic
  new RegExp(`\\b\\d{1,2} (?:${MESES_CORTOS})\\b`, "g"),
  // sab 17, lun 3 (no "al mar 3 cuartos")
  new RegExp(`\\b(?:${DIAS_CORTOS})\\.? \\d{1,2}\\b${NO_ES_HORA}`, "g"),
  // January 20, Dec 3, Jan 5th · 20 January, 3rd of May
  new RegExp(`\\b(?:${MESES_EN})\\.? \\d{1,2}(?:st|nd|rd|th)?\\b`, "g"),
  new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:${MESES_EN})\\b`, "g"),
  // 15/01/2027, 15-01-27, 16.01.2027 (con año: "1/2 baño" o "2-3 habitaciones" no son fechas)
  /\b\d{1,2}([/.-])\d{1,2}\1\d{2,4}\b/g,
  // 2027-01-20
  /\b\d{4}-\d{1,2}-\d{1,2}\b/g,
  // 10:30, 9:00 am
  /\b\d{1,2}:\d{2}(?: ?[ap]m)?\b/g,
  // 3 pm, 10am, 15h, 9h30
  /\b\d{1,2} ?[ap]m\b/g,
  /\b\d{1,2}h(?:\d{2})?\b/g,
  // a las 4, a la 1, entre las 2 y las 4, después de las 5, desde las 9 · at 3 ("de las 11:30" ya lo ve el patrón de 11:30)
  new RegExp(`\\b(?:a|de|desde|hasta|entre|y|tipo|despues de|antes de) (?<n>las? \\d{1,2})\\b(?!:\\d)${NO_ES_HORA}`, "g"),
  new RegExp(`\\bat \\d{1,2}\\b(?!:\\d)${NO_ES_HORA}`, "g"),
  // a las tres de la tarde, a la una y media (con algo que la haga hora: "a las dos habitaciones" no)
  new RegExp(
    `\\b(?:a|de|desde|hasta|entre|y) las? (?:${HORAS_PALABRAS})(?: y (?:media|cuarto))?(?: de la (?:manana|tarde|noche)| en punto| y (?:media|cuarto))`,
    "g",
  ),
  // los días por su nombre, también en plural ("los sábados") y en inglés
  new RegExp(`\\b(?:${DIAS})s?\\b`, "g"),
  new RegExp(`\\b(?:${DIAS_EN})s?\\b`, "g"),
];

/** Si `pedazo` aparece entero en `texto`: "5 de enero" no está dentro de "15 de enero", ni "1:30" dentro de "11:30". */
function apareceEntero(texto: string, pedazo: string, ademas = ""): boolean {
  const escapado = pedazo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const antes = /^\d/.test(pedazo) ? "(?<!\\d)" : "(?<!\\p{L})";
  const despues = /\d$/.test(pedazo) ? "(?!\\d)" : "(?!\\p{L})";
  return new RegExp(`${antes}${escapado}${despues}${ademas}`, "u").test(texto);
}

// Un monto: con su moneda antes ($450,000 · USD 450.000 · ₡85 millones) o después (450 mil dólares · 300.000 colones).
const NUM = String.raw`\d[\d.,\s]*\d|\d`;
const MULT = String.raw`(?:\s?(?:mil(?:lones|lon)?|millón|k|m{1,2})\b)?`;
// Marcas de moneda: "$", "US$", "$US", "U$S", "U$D", "USD", "₡", "¢" (colones en Costa Rica), "CRC"; después del número
// también "dólares", "dollars", "dls", "dlls" y "colones".
const MONEDA_ANTES = String.raw`us\$|u\$[sd]|\$\s?us(?!\p{L})|\$|₡|¢|usd|crc`;
const MONEDA_DESPUES = String.raw`dolares|dólares|dollars?|dl{1,2}s|colones|usd|crc`;
const MONTOS: RegExp[] = [
  new RegExp(String.raw`(?:${MONEDA_ANTES})\s?(?:${NUM})${MULT}`, "giu"),
  new RegExp(String.raw`\b(?:${NUM})${MULT}\s?(?:de\s)?(?:${MONEDA_DESPUES})\b`, "giu"),
];
// En las fuentes también cuenta como dinero una cifra con "mil" o "millones" sin moneda: "tengo 400 mil de presupuesto".
const CANTIDAD_EN_FUENTE = new RegExp(String.raw`\b(?:${NUM})\s?(?:mil(?:lones|lon)?|millón)\b`, "giu");

/** El monto sin su marca de moneda, para leer el valor ("USD485,000" → " 485,000"). */
function sinMoneda(monto: string): string {
  return monto.replace(new RegExp(String.raw`u\$[sd]|\$\s?us(?!\p{L})|us\$|usd|crc|dollars?|dl{1,2}s|[$₡¢]`, "giu"), " ");
}

/**
 * Los valores de dinero que dan las fuentes: solo montos (con moneda, o con "mil"/"millones"), nunca una medida ni un
 * conteo. Que la casa tenga 250 m² no respalda una cuota de "$250".
 */
function montosPermitidos(fuentes: (string | null | undefined)[]): Set<string> {
  const valores = new Set<string>();
  for (const f of fuentes) {
    if (!f) continue;
    for (const re of [...MONTOS, CANTIDAD_EN_FUENTE]) {
      // Solo la primera cifra de cada monto: "USD 450,000, 3 habitaciones" respalda 450000, no el 3.
      for (const m of f.matchAll(re)) valores.add(normalizarCifra(sinMoneda(m[0])));
    }
  }
  return valores;
}

/**
 * Lo que el texto del modelo dice de fechas, horas o montos y no sale de las fuentes. Vacío si todo cuadra.
 * Una fecha u hora vale si aparece entera, tal cual, en alguna fuente; un monto, si su valor está como dinero en alguna
 * fuente (no basta con que el número sea el de los m² o los cuartos).
 */
export function datosSinRespaldo(texto: string, fuentes: (string | null | undefined)[]): string[] {
  const fuente = normalizar(fuentes.filter(Boolean).join("\n"));
  const plano = normalizar(texto);
  const sinRespaldo: string[] = [];

  for (const re of FECHAS) {
    for (const m of plano.matchAll(re)) {
      // "las 3" solo respalda una hora si en la fuente también es hora: "las 3 habitaciones" no.
      const n = m.groups?.n;
      if (!(n ? apareceEntero(fuente, n, NO_ES_HORA) : apareceEntero(fuente, m[0]))) sinRespaldo.push(m[0]);
    }
  }

  const permitidas = montosPermitidos(fuentes);
  for (const re of MONTOS) {
    for (const m of texto.matchAll(re)) {
      const valor = normalizarCifra(sinMoneda(m[0]));
      if (valor && !permitidas.has(valor)) sinRespaldo.push(m[0].trim());
    }
  }
  return [...new Set(sinRespaldo)];
}
