import type { Propiedad } from "../datos/tipos";
import { precio as escribirPrecio, textoBanos } from "../formato";
import { miles } from "../panel/formato-panel";
import { normalizarCifra } from "./cifras";

// Compara el precio, los cuartos, los baños y los metros que dice un texto para redes con los de la ficha. Un texto pegado
// (el post de hace unos meses, el que se guardó antes de bajar el precio) puede traer datos viejos, y publicarlos es peor que
// no publicar. Es prudente a propósito: solo avisa cuando está claro de qué habla la cifra (una cuota, la terraza o una
// distancia no cuentan), nunca convierte de una moneda a otra y, si hay varias cifras y no se sabe cuál es, no adivina.

export type CasaComparable = Pick<Propiedad, "tipo" | "operacion" | "precio" | "moneda" | "habitaciones" | "banos" | "m2_construccion" | "m2_terreno">;
export type DatoFicha = "precio" | "habitaciones" | "banos" | "construccion" | "terreno";

interface Cambio {
  desde: number;
  hasta: number;
  por: string;
}
export interface Diferencia {
  que: DatoFicha;
  /** Tal como está en el texto: «$900.000», «3 habitaciones». */
  dice: string;
  /** Como lo dice la ficha: «$1.250.000», «4 habitaciones». */
  ficha: string;
  /** Dónde cambiarlo; vacío si el texto trae varias cifras distintas y no se sabe cuál es. */
  cambios: Cambio[];
}

interface Mencion extends Cambio {
  crudo: string;
  valor: number;
  /** «Casi», «más de»: se acepta si está cerca. */
  aproximada: boolean;
}

const CIFRA = "\\d{1,3}(?:[.,\\u00A0\\u202F ]\\d{3})+(?!\\d)(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d+)?";
const APROX = /(?:casi|unos|unas|alrededor de|aproximadamente|aprox\.?|cerca de|m[aá]s de|menos de|desde|over|about|around|almost|under)\s*$/iu;
/** Cuánto antes y después de la cifra se mira para saber de qué habla. */
const VENTANA = 48;

const numero = (x: unknown): number | null => {
  const n = Number(x ?? 0);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const valorDe = (crudo: string) => Number(normalizarCifra(crudo));
const coincide = (m: Mencion, ficha: number) => (m.aproximada ? Math.abs(m.valor - ficha) <= ficha * 0.1 : Math.abs(m.valor - ficha) < 0.51);

/** La diferencia, o null si alguna mención ya dice lo de la ficha. Con cifras distintas entre sí, se avisa sin proponer el cambio. */
function diferencia(que: DatoFicha, menciones: Mencion[], ficha: string): Diferencia | null {
  if (menciones.length === 0) return null;
  const crudos = [...new Set(menciones.map((m) => m.crudo))];
  const uno = new Set(menciones.map((m) => m.valor)).size === 1;
  return {
    que,
    dice: crudos.length > 1 ? `${crudos.slice(0, -1).join(", ")} y ${crudos[crudos.length - 1]}` : crudos[0],
    ficha,
    cambios: uno ? menciones.map(({ desde, hasta, por }) => ({ desde, hasta, por })) : [],
  };
}

// ---------------------------------------------------------------- Precio

const MONTO = new RegExp(
  `(?:(US\\$|USD\\s?\\$?|\\$|₡|¢|CRC)\\s?)?(?<![\\p{L}\\d.,])(${CIFRA})(?:\\s?(millones|millón|millon|millions|million|thousand|mil|MM|M|K|k)(?![\\p{L}\\d²]))?(?:\\s(?:de\\s)?(d[oó]lares|dollars|USD|colones|CRC)(?!\\p{L}))?`,
  "gu",
);
const PRECIO_ANTES = /precio(?:\s+(?:de\s+)?(?:venta|lista|alquiler|renta))?\s*(?:es|de|:)?\s*$/iu;
/** Dinero que no es el precio de la casa. Lo de la renta solo cuenta cuando la casa se vende. */
const OTRO_ANTES =
  /(?:cuotas?|prima|mantenimiento|hoa|dep[oó]sitos?|reserva|separaci[oó]n|entrada|enganche|impuestos?|gastos|aval[uú]o|tasad[oa]|valorad[oa]|descuento|rebaja|ahorr\p{L}*|comisi[oó]n|down payment|taxes|fees?)(?:\s+(?:de|del|desde|por|en|a|mensual(?:es)?))*\s*:?\s*$/iu;
const RENTA_ANTES = /(?:rentas?|rentad[oa]|rentando|alquil\p{L}*|genera\p{L}*|produce|ingresos?|income|rent(?:ed)?)(?:\s+(?:de|del|desde|por|en|a|for|at|mensual(?:es)?))*\s*:?\s*$/iu;
const OTRO_DESPUES = /^\s*(?:de|en|of)\s+(?:cuota|prima|mantenimiento|hoa|dep[oó]sito|gastos|impuestos|reserva|descuento|rebaja|comisi[oó]n)/iu;
const POR_UNIDAD = /^\s*(?:\/|por|al|x|cada|per)\s*(?:el\s+)?(?:m²|m2|metro|vara|año|noche|d[ií]a|sqm|sq|night|year)|^\s*(?:anual|yearly)/iu;
const AL_MES = /^\s*(?:\/|por|al|x|cada|per|a)\s*(?:mes|month|mo\b)|^\s*(?:mensual|monthly)/iu;

function precioDelTexto(texto: string, casa: CasaComparable): Diferencia | null {
  const ficha = numero(casa.precio);
  if (!ficha) return null;
  const moneda = casa.moneda === "CRC" ? "CRC" : "USD";
  const alquiler = casa.operacion === "alquiler";
  const por = escribirPrecio(ficha, casa.moneda);
  const candidatos: Mencion[] = [];
  for (const m of texto.matchAll(MONTO)) {
    const [crudo, signo, cifra, sufijo, palabra] = m;
    const desde = m.index;
    const antes = texto.slice(Math.max(0, desde - VENTANA), desde);
    const despues = texto.slice(desde + crudo.length, desde + crudo.length + VENTANA);
    const valor = valorDe(`${cifra}${sufijo ? ` ${sufijo}` : ""}`);
    const marca = `${signo ?? ""}${palabra ?? ""}`;
    if (!marca && !(PRECIO_ANTES.test(antes) && valor >= 1000)) continue;
    if (marca && (/₡|¢|crc|colones/i.test(marca) ? "CRC" : "USD") !== moneda) continue;
    // Muy lejos del precio no es el precio (un cero de más o de menos sí entra).
    if (!(valor >= ficha * 0.05 && valor <= ficha * 20)) continue;
    if (OTRO_ANTES.test(antes) || OTRO_DESPUES.test(despues) || POR_UNIDAD.test(despues)) continue;
    if (!alquiler && (RENTA_ANTES.test(antes) || AL_MES.test(despues))) continue;
    candidatos.push({ crudo, valor, desde, hasta: desde + crudo.length, por, aproximada: APROX.test(antes) });
  }
  if (candidatos.some((c) => coincide(c, ficha))) return null;
  return diferencia("precio", candidatos, `${por}${alquiler ? " al mes" : ""}`);
}

// ---------------------------------------------------------------- Cuartos y baños

// «Un» y «una» no entran: «una habitación con balcón» no es cuántas hay.
const EN_PALABRAS = "dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|two|three|four|five|six|seven|eight|nine|ten";
const ADJETIVO =
  "((?:amplias?|amplios?|c[oó]mod[oa]s?|grandes?|espacios[oa]s?|hermos[oa]s?|lind[oa]s?|bell[oa]s?|lujos[oa]s?|spacious|large|big|beautiful|full)\\s+)?";
const CUARTOS = new RegExp(
  `(?<![\\p{L}\\d.,])(\\d{1,2}|${EN_PALABRAS})(\\s+)${ADJETIVO}(habitaci[oó]n(?:es)?|cuartos?|dormitorios?|rec[aá]maras?|hab|bedrooms?|beds?)(?!\\p{L})`,
  "giu",
);
const BANOS = new RegExp(
  `(?<![\\p{L}\\d.,])(\\d{1,2}(?:[.,]\\d)?\\s?½?|½|medio|half|${EN_PALABRAS})(\\s+)${ADJETIVO}(cuartos?\\s+de\\s+ba[ñn]os?|ba[ñn]os?|bathrooms?|baths?)(?!\\p{L})(\\s+(?:y\\s+medio|and\\s+a\\s+half))?`,
  "giu",
);
const NO_ES_CUARTO = /^\s*(?:de|para)\s+(?:servicio|pilas|lavado|lavander[ií]a|ba[ñn]os?|hu[eé]spedes|m[aá]quinas|tv|televisi[oó]n|juegos|estudio|hora)/iu;
const UNO_MAS = /(?:habitaci[oó]n|cuarto|dormitorio|rec[aá]mara)\s+(?:principal|de\s+servicio)|master/iu;
const INGLES = /^(?:bedrooms?|beds?|bathrooms?|baths?)$/i;

/** El sustantivo en singular o plural: «habitación» ↔ «habitaciones», «cuartos de baño» ↔ «cuarto de baño». */
function enNumero(sustantivo: string, uno: boolean): string {
  const [, cabeza, resto] = /^(\S+)([\s\S]*)$/.exec(sustantivo) ?? ["", sustantivo, ""];
  if (/^hab$/i.test(cabeza)) return sustantivo;
  if (uno) return (/iones$/i.test(cabeza) ? cabeza.replace(/iones$/i, "ión") : cabeza.replace(/s$/i, "")) + resto;
  return (/i[oó]n$/i.test(cabeza) ? cabeza.replace(/i[oó]n$/i, "iones") : /s$/i.test(cabeza) ? cabeza : `${cabeza}s`) + resto;
}

function conteo(que: "habitaciones" | "banos", texto: string, casa: CasaComparable): Diferencia | null {
  const banos = que === "banos";
  const ficha = numero(banos ? casa.banos : casa.habitaciones);
  if (!ficha) return null;
  const uno = ficha <= 1;
  const menciones: Mencion[] = [];
  for (const m of texto.matchAll(banos ? BANOS : CUARTOS)) {
    const [crudo, cuantos, espacio, adjetivo = "", sustantivo, yMedio] = m;
    if (!banos && NO_ES_CUARTO.test(texto.slice(m.index + crudo.length, m.index + crudo.length + VENTANA))) continue;
    const suelto = /^(?:medio|half|½)$/i.test(cuantos.trim());
    // El valor se lee con las mismas reglas de las demás cifras: «tres» = 3, «3½» = 3.5.
    const valor = suelto ? 0.5 : valorDe(/^\d/.test(cuantos) ? cuantos.replace(/\s/g, "") : `${cuantos} ${banos ? "baños" : "habitaciones"}`) + (yMedio ? 0.5 : 0);
    if (!(valor > 0)) continue;
    const ingles = INGLES.test(sustantivo);
    const cifra = ingles ? String(ficha) : banos ? textoBanos(ficha).split(" ")[0] : String(ficha);
    const adj = ingles || !adjetivo ? adjetivo : uno ? adjetivo.replace(/s(\s+)$/i, "$1") : adjetivo.replace(/([^s\s])(\s+)$/i, "$1s$2");
    menciones.push({ crudo, valor, desde: m.index, hasta: m.index + crudo.length, por: `${cifra}${espacio}${adj}${enNumero(sustantivo, uno)}`, aproximada: false });
  }
  const suma = menciones.reduce((a, m) => a + m.valor, 0);
  // Baños: «3 baños» para tres y medio es como se dice. Cuartos: «la principal y 3 más» son cuatro.
  const vale = (v: number) => v === ficha || (banos ? v === Math.floor(ficha) : UNO_MAS.test(texto) && v + 1 === ficha);
  if (vale(suma) || menciones.some((m) => vale(m.valor))) return null;
  return diferencia(que, menciones, banos ? textoBanos(ficha) : `${ficha} ${uno ? "habitación" : "habitaciones"}`);
}

// ---------------------------------------------------------------- Metros

const METROS = new RegExp(
  `(?<![\\p{L}\\d.,])(${CIFRA})\\s*(m²|m2|mts²|mts2|mt²|mt2|metros\\s+cuadrados|sqm|square\\s+met(?:er|re)s|metros|mts|m)(?![\\p{L}\\d²])`,
  "giu",
);
const CONSTRUCCION = "construcci[oó]n|construid[oa]s?|techad[oa]s?|habitables?|construction|built|living\\s+area";
const TERRENO = "terreno|lote|parcela|land|lot";
/** Antes de la cifra, «casa de 380 m²» también es la construcción y «finca de…», el terreno. */
const ANTES_CONSTRUCCION = new RegExp(`(?:${CONSTRUCCION}|casa|apartamento|apto|penthouse|townhouse|residencia|local|oficina)(?:\\s+(?:de|con|total|:))*\\s*[:=–-]?\\s*$`, "iu");
const ANTES_TERRENO = new RegExp(`(?:${TERRENO}|finca)(?:\\s+(?:de|con|total|:))*\\s*[:=–-]?\\s*$`, "iu");
const DE_CONSTRUCCION = new RegExp(`^\\s*(?:de|of)\\s+(?:[aá]rea\\s+(?:de\\s+)?)?(?:${CONSTRUCCION})`, "iu");
const DE_TERRENO = new RegExp(`^\\s*(?:de|of)\\s+(?:[aá]rea\\s+(?:de\\s+)?)?(?:${TERRENO})`, "iu");
const JUNTO_CONSTRUCCION = new RegExp(`^\\s*(?:${CONSTRUCCION})`, "iu");
const JUNTO_TERRENO = new RegExp(`^\\s*(?:${TERRENO})`, "iu");
/** De otra cosa: «terraza de 60 m²», «120 m² de jardín». */
const DE_OTRA_COSA = /^\s*(?:de|of)\s+\p{L}+/iu;
const OTRA_COSA_DE = /\p{L}+\s+(?:de|con)\s*$/iu;

type Clase = "construccion" | "terreno" | "otra" | "suelta";

function claseDe(antes: string, despues: string): Clase {
  if (DE_CONSTRUCCION.test(despues)) return "construccion";
  if (DE_TERRENO.test(despues)) return "terreno";
  const previo = antes.replace(APROX, "");
  if (ANTES_CONSTRUCCION.test(previo)) return "construccion";
  if (ANTES_TERRENO.test(previo)) return "terreno";
  if (JUNTO_CONSTRUCCION.test(despues)) return "construccion";
  if (JUNTO_TERRENO.test(despues)) return "terreno";
  return DE_OTRA_COSA.test(despues) || OTRA_COSA_DE.test(previo) ? "otra" : "suelta";
}

function metros(texto: string, casa: CasaComparable): Diferencia[] {
  const ficha = { construccion: numero(casa.m2_construccion), terreno: numero(casa.m2_terreno) };
  const todas: (Mencion & { clase: Clase })[] = [];
  for (const m of texto.matchAll(METROS)) {
    const [crudo, cifra, unidad] = m;
    const antes = texto.slice(Math.max(0, m.index - VENTANA), m.index);
    const clase = claseDe(antes, texto.slice(m.index + crudo.length, m.index + crudo.length + VENTANA));
    // «A 300 metros del parque» es una distancia: sin «cuadrados», solo cuenta si dice de qué es.
    if (/^(?:metros|mts|m)$/i.test(unidad) && clase === "suelta") continue;
    const valor = valorDe(cifra);
    if (Number.isFinite(valor)) todas.push({ crudo, valor, desde: m.index, hasta: m.index + cifra.length, por: "", aproximada: APROX.test(antes), clase });
  }
  // Una cifra suelta solo se compara si es la única: se supone la principal de ese tipo de propiedad.
  const [sola] = todas;
  if (todas.length === 1 && sola.clase === "suelta") {
    if ([ficha.construccion, ficha.terreno].some((f) => f !== null && coincide(sola, f))) return [];
    const esTerreno = casa.tipo === "lote" || casa.tipo === "finca" ? ficha.terreno !== null : ficha.construccion === null;
    sola.clase = esTerreno ? "terreno" : "construccion";
  }
  return (["construccion", "terreno"] as const).flatMap((que) => {
    const f = ficha[que];
    if (f === null) return [];
    const de = todas.filter((m) => m.clase === que);
    if (de.some((m) => coincide(m, f))) return [];
    const d = diferencia(que, de.map((m) => ({ ...m, por: miles(f) })), `${miles(f)} m² de ${que === "terreno" ? "terreno" : "construcción"}`);
    return d ? [d] : [];
  });
}

// ----------------------------------------------------------------

/** Lo que el texto dice distinto de la ficha. Lo que la ficha no tiene no se compara. */
export function diferenciasConFicha(texto: string, casa: CasaComparable): Diferencia[] {
  if (!texto.trim()) return [];
  return [precioDelTexto(texto, casa), conteo("habitaciones", texto, casa), conteo("banos", texto, casa), ...metros(texto, casa)].filter((d): d is Diferencia => d !== null);
}

/** El texto con los datos de la ficha en su lugar; lo que no está claro cuál es queda como estaba, en `quedan`. */
export function corregirConFicha(texto: string, casa: CasaComparable): { texto: string; corregidas: Diferencia[]; quedan: Diferencia[] } {
  const todas = diferenciasConFicha(texto, casa);
  const corregidas = todas.filter((d) => d.cambios.length > 0);
  let final = texto;
  for (const c of corregidas.flatMap((d) => d.cambios).sort((a, b) => b.desde - a.desde)) final = final.slice(0, c.desde) + c.por + final.slice(c.hasta);
  return { texto: final, corregidas, quedan: todas.filter((d) => d.cambios.length === 0) };
}

/** «Tu texto dice $900.000 y la ficha dice $1.250.000.» */
export const fraseDiferencia = (d: Pick<Diferencia, "dice" | "ficha">) => `Tu texto dice ${d.dice} y la ficha dice ${d.ficha}.`;
