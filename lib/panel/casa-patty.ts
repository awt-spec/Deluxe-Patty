// Cargar una casa desde el chat de Patty. Lo entiende el código, sin pasar por el modelo: el mensaje empieza
// con un verbo de agregar ("agrega", "carga", "guarda", "sube", "registra"…) y lo que se agrega es una
// propiedad ("esta casa", "un apartamento", "el lote"…). "¿Cómo agrego una casa?" es una pregunta y sigue
// yendo al modelo; "agrega una visita" o "agrega un cliente" no son casas. La ficha la arma la misma
// conversación de "Agregar casa" (lib/propiedades/conversar.ts) y solo se guarda cuando el corredor confirma.
// Solo reglas puras: lo usa el chat en el navegador.
import { pideHerramienta } from "./herramientas-patty";

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Saludo o nombre al principio ("Patty, …", "hola, …"), "por favor" y formas de pedir ("quiero", "me ayudas a").
const ANTES = String.raw`^\s*(?:(?:hola|oye|mira|patty|bueno|ok|listo)[\s,.:!]+)*(?:por\s+favor[\s,]+)?(?:¿\s*)?(?:(?:quiero|necesito|ocupo|vamos\s+a|ayudame\s+a|me\s+ayudas\s+a|me\s+puedes|me\s+podes|me\s+podrias|puedes|podes|podrias|te\s+pido\s+que)\s+)?`;
// Verbo de agregar, en imperativo, infinitivo o con pronombre pegado ("agrégala", "súbeme").
const VERBO = String.raw`(?:agreg|anad|carg|guard|registr|ingres)[a-z]*|sub(?:e|i|a|ir|eme|ime|ela|ila|ele|ile|emela|imela|amela)?`;
// Lo que se agrega: una sola propiedad, dicha con su artículo ("esta casa", "un apartamento nuevo", "la finca").
const DETERMINANTE = String.raw`(?:(?:una|un|esta|este|esa|ese|la|el|mi|nueva|nuevo|otra|otro)\s+){0,2}`;
const PROPIEDAD = String.raw`(?:casa|casita|propiedad|apartamento|apto|apartamentito|depa|departamento|lote|terreno|finca|quinta|local|oficina|bodega|penthouse|condominio)\b`;

const PEDIDO = new RegExp(`${ANTES}(?:${VERBO})[\\s:,]+(?:a\\s+mis\\s+(?:casas|propiedades)\\b|${DETERMINANTE}${PROPIEDAD})`);

/** true si el corredor le pide a Patty cargar una casa (contándola en el mismo mensaje o no). */
export function pideCargarCasa(texto: string): boolean {
  const t = sinTildes(texto).trim();
  const m = PEDIDO.exec(t);
  if (!m) return false;
  // "¿Puedes agregar una casa?" sin nada más es una pregunta sobre lo que se puede hacer, no un pedido.
  const resto = t.slice(m[0].length).replace(/[\s?¿!.,:]+/g, "");
  if (t.startsWith("¿") && !resto) return false;
  return true;
}

// Con una casa a medias ------------------------------------------------------------------------------------------

const SALUDO = String.raw`^[\s¿¡]*(?:(?:hola|oye|mira|patty|bueno|ok|listo|y)[\s,.:]+)*(?:por favor[\s,]+)?`;
/** Preguntas: con «¿» o con tilde ("qué") no hay duda; "que tiene piscina", sin nada de eso, es un dato de la casa. */
const PREGUNTA = new RegExp(`${SALUDO}(?:(?:a |de |con |por |para )?(?:que|como|cual(?:es)?|cuant[oa]s?|cuando|donde|quien(?:es)?)|hay|tengo|puedo|se puede|puedes|me puedes)\\b`);
const TEMA =
  /\b(hoy|manana|semana|mes|agenda|visitas?|citas?|clientes?|ofertas?|duenos|ajustes|horario|recordatorios?|comision(?:es)?|ganado|chats?|anuncios?|mis casas|energia|pendientes?|internet)\b/;
/** Preguntas por la casa que se está armando: las contesta la misma conversación. */
const DE_ESTA_CASA = /\b(te|le|nos) faltan?\b|\bnecesitas\b|\bqued(o|a|e|ando|aria)\b|\basi esta\b|\bfotos\b.*\b(le|poner|subir|pongo|subo)\b|\b(la ficha|esta casa)\b/;
const ORDEN = new RegExp(
  `${SALUDO}(?:aparta(?:r|me|lo)?|bloquea(?:r|me|lo)?|llevame|muestrame|ensename|abre(?:me)?|recuerdame|recordame|agenda(?:r|me)?|manda(?:r|le|me)?|llama(?:r)? a|cuentame|dime|explicame|traduce(?:me)?|analiza(?:me)?|compara(?:me)?|calcula(?:me)?|buscame|busca(?:r)? (?:en (?:internet|google)|duenos)|escrib[a-z]* a|escrib[a-z]* .*(?:mensaje|correo|whatsapp|carta))\\b`,
);

/**
 * Con una casa a medias, si el mensaje es para Patty (una pregunta o un pedido de otra cosa) y no un dato de la casa.
 * Ante la duda es de la casa: ahí el corredor está contestando lo que se le preguntó.
 */
export function esParaPatty(texto: string): boolean {
  const t = sinTildes(texto).trim();
  if (!t) return false;
  if (pideHerramienta(texto)) return true;
  const deEstaCasa = DE_ESTA_CASA.test(t) && !TEMA.test(t);
  if (ORDEN.test(t)) return !deEstaCasa;
  // "Quién", "cuál" y "cuánto" al principio solo preguntan; "que tiene piscina" o "como cuarto de servicio" son datos.
  const segura =
    /¿|\?|^[^a-záéíóú]*(?:(?:a|de|con|por|para)\s+)?(?:qué|cómo|cuál|cuánt|cuándo|dónde|quién)/i.test(texto) || /^(?:a |con )?(?:quien|cual|cuant[oa]s? (?!antes|mas))/.test(t);
  if (!segura && !PREGUNTA.test(t)) return false;
  if (TEMA.test(t)) return true;
  return segura && PREGUNTA.test(t) && !deEstaCasa;
}
