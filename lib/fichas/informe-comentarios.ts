import { ZONAS_CONOCIDAS } from "../agenda/zonas";

// Lo que se anotó después de una visita, para contárselo al dueño de la casa: sin el nombre de quien la vio, sin cómo encontrarlo y
// sin cuánto ofreció. Lo que el código no puede asegurar no se decide solo: `revisar` dice por qué conviene leerlo antes. Puro.

export interface ComentarioLimpio {
  texto: string;
  /** Por qué leerlo antes de contarlo; null si se puede contar así. */
  revisar: string | null;
}

const plano = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const conjunto = (s: string) => new Set(s.split(" "));

/** Nombres y apellidos que también son palabras de cualquier visita: "la luz natural", "las paredes". */
const TAMBIEN_PALABRAS = conjunto(
  "luz sol mar rosa blanca blanco clara flor flores paz cielo rojas campos mora moras cruz luna prado vega leon castillo torres casas salas rios montes reyes guerra bravo delgado bello rico moreno morena rubio rubia franco plaza puertas mesa fuentes villa nieves verde bosque pilar mercedes consuelo dolores victoria esperanza gloria alba marina julio abril angel angeles santos domingo cordero paredes parra palma palmas laguna lago arroyo valle barrios calvo segura ramos robles rey mata matas cerdas linda",
);
/** Lo que a veces se guarda junto al nombre: "Cliente casa Escazú", "Ana Esposa de Luis". */
const NO_SON_NOMBRE = conjunto(
  "cliente clienta casa apartamento lote finca local oficina familia pareja esposo esposa hermano hermana hijo hija papa mama amigo amiga socio socia corredor corredora dueno duena senor senora senorita don dona san santa santo los las del para por con una uno alquiler venta compra compro busca nuevo nueva grande",
);
/** Nombres de pila de por acá, para notar el de alguien que no es cliente ("su hermana Karla"). */
const DE_PILA = conjunto(
  "adriana alberto alejandra alejandro alexander allan ana andrea andres antonio arturo beatriz carla carlos carolina catalina cecilia cesar cinthya claudia cristian cristina daniel daniela david diana diego edgar eduardo elena enrique erick erika esteban fabian fabiola federico felipe fernanda fernando francisco gabriel gabriela gerardo gilberto gloriana guillermo gustavo hazel hector henry hernan hugo ignacio irene isabel ivan jaime javier jennifer jessica joaquin jorge jose joshua juan juliana karen karina karla karol kattia kevin laura leonardo leticia lorena lucia luis manuel marcela marcelo marcos margarita maria mariana mario marta martin mauricio melissa michael michelle miguel monica natalia natalie nicolas olga oscar pablo pamela paola patricia patricio paula paulina pedro priscilla rafael ramon randall raquel rebeca ricardo robert roberto rodolfo rodrigo roger rolando ronald roxana ruben sandra santiago sara sebastian sergio shirley silvia sofia stephanie susana tatiana teresa valentina valeria vanessa veronica vicente victor viviana walter wendy william xinia yesenia yolanda beto chepe dani gabi lucho lupe memo nacho nando paco pepe quique tavo tere",
);
/** Zonas que también son el nombre de alguien. Las demás, en el nombre de un cliente, dicen dónde busca. */
const ZONA_Y_NOMBRE = conjunto("belen guadalupe concepcion heredia colon cartago rosario trinidad lourdes aurora");
/** Van con mayúscula y no son de nadie. */
const CONOCIDAS = conjunto("ruta encuentra24 whatsapp waze maps google airbnb instagram facebook internet navidad multiplaza costa rica guanacaste jaco tamarindo miami florida texas canada mexico panama wifi jacuzzi");
const ZONAS = ZONAS_CONOCIDAS.map((z) => plano(z).split(/\s+/));
const ZONAS_CORTAS = new Set(ZONAS.filter((z) => z.length === 1).flat());

const MONTO = String.raw`\d(?:[\d.,]*\d)?`;
const MONEDA = String.raw`(?:\s(?:de\s)?(?:d[oó]lares|colones)\b)?`;
const NO_METROS = String.raw`(?!\s?(?:m2|m²|metros|mts))`;
const DINERO = new RegExp(
  [
    String.raw`(?:us)?[$₡¢€]\s?${MONTO}(?:\s?(?:mil(?:lones)?|mill[oó]n|k)\b)?${MONEDA}`,
    String.raw`${MONTO}\s?(?:mil(?:lones)?|mill[oó]n|k)\b${MONEDA}`,
    String.raw`${MONTO}\s?(?:d[oó]lares|colones|usd|crc)\b`,
    String.raw`\b\d{1,3}(?:[.,]\d{3})+\b${NO_METROS}`,
    String.raw`\b\d{5,}\b${NO_METROS}`,
  ].join("|"),
  "giu",
);
/** Con estas palabras un número solo también es plata: "su tope es 850", "llega hasta 390", "daría 1,2 como mucho". */
const CIFRA_SUELTA = new RegExp(
  String.raw`(\b(?:tope|presupuesto|ofrec\p{L}*|ofert\p{L}*|pag(?:a|ar[ií]a)n?|dar[ií]an?|llega(?:r[ií]a)?n?|subir[ií]an?)(?:\s+(?:es|son|de|hasta|por|a|como|m[aá]ximo|unos|solo|casi)){0,4}\s+)${MONTO}(?=\s*(?:$|[.,;:!?)]|(?:y|o|pero|como|m[aá]ximo|cash|de\s+contado|en\s+efectivo|nada\s+m[aá]s)(?!\p{L})))`,
  "giu",
);
/** Un número grande o con decimales que no dice de qué es ("me dijo que 180"): los metros, los años y las fechas sí lo dicen. */
const SIN_DECIR_DE_QUE = new RegExp(
  String.raw`(?<![\d.,:/-]|\bruta )(?!(?:19|20)\d\d(?![\d.,]))(?:\d{3,}|\d+[.,]\d+)(?![\d%/-]|[.,:]\d|\s?(?:m2|m²|mts?|metros|varas|km|kil[oó]metros|minutos|horas|d[ií]as|a[nñ]os|personas|hect[aá]reas)(?!\p{L}))`,
  "u",
);
const HABLA_DE_DINERO = /\d\s?%|\b(?:d[oó]lares|colones|millones|mil|ofert\w*|ofrec\w*|tope|presupuesto|pagar[ií]an?)(?!\p{L})/iu;
const TELEFONO = String.raw`\+\d[\d\s().-]{6,}\d|(?<![\d.,])(?:\(?506\)?[\s-]?)?(?!\d{2,3}0{5})[245678]\d{3}[\s.-]?\d{2}[\s.-]?\d{2}(?![\d.,]?\d)|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b`;
const DATO_DE_CONTACTO = String.raw`https?:\/\/\S+|\b(?:www\.|wa\.me\/)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<![\w.])@[\w.]{3,}|\b\d-\d{3,4}-\d{4,6}\b|${TELEFONO}`;
/** Se va con lo que lo anuncia: "Llamé a Ana al 8888 7777" queda "Llamé a Ana", no "Llamé a Ana al". */
const CONTACTO = new RegExp(
  String.raw`(?:(?:(?:^|\s+)[yo])?(?:(?:^|\s+)(?:al?|en|por|del?|con)(?:\s+(?:el|la|su))?)?(?:(?:^|\s+)(?:n[uú]mero|tel(?:[eé]fono)?|cel(?:ular)?|whats?app|correo|c[eé]dula))?[:.]?(?:^|\s+))?(?:${DATO_DE_CONTACTO})`,
  "giu",
);
/** El anuncio o el sitio, que a un dueño sí se le mandan. */
const ENLACE_DE_LA_CASA = /(?:^|\s)(?:https?:\/\/|www\.)(?!\S*(?:wa\.me|whatsapp))/iu;
/** Su plata, su trabajo, su familia, su salud o dónde vive. */
const PERSONAL =
  /\b(?:bancos?|cr[eé]ditos?|pr[eé]stamos?|hipoteca\w*|deudas?|endeudad\w*|moros[oa]s?|embarg\w*|quebrad[oa]s?|quiebra|plata|la\s+prima|ahorros?|salarios?|sueldos?|pensionad\w*|desemple\w*|despid\w*|sin\s+(?:trabajo|brete)|no\s+les?\s+alcanz\w*|(?:trabajan?|ganan?|viven?)\s+(?:en|con|para|por|bien|mal|poco|solo|sola)|desaloj\w*|echando|divorci\w*|se\s+(?:est[aá]n?\s+)?separ(?:[oó]|aron|ando)|viud[oa]s?|falleci\w*|enferm\w*|embaraz\w*|c[aá]ncer|abogad\w*|juicio|demanda\w*|c[eé]dula|pasaporte)(?!\p{L})/iu;
/** "al señor", "de doña", "El Sr.": se va con el nombre, pero la preposición se queda. */
const TRATO = /(^|[\s¿¡«"(])(?:(a|de)l\s+|(?:el|la)\s+)?(?:don|doña|señora?|señorita|sra?|srta|mrs?|ms|dra?|lic|licda|ing|arq)\.?\s+$/iu;
const PARTICULA = /^(?:de|del|la|las|los)$/;

/** Las palabras que identifican a alguien: "Ana Mora (esposa de Luis)" → ana, mora, luis. */
function palabrasDe(nombre: string | null): string[] {
  const palabras = (nombre ?? "").match(/[\p{L}\p{M}'’]{3,}/gu) ?? [];
  // Lo que va en minúscula es una nota, salvo que lo haya guardado todo así.
  const conMayuscula = palabras.some((p) => /^\p{Lu}/u.test(p));
  return palabras
    .filter((p) => !conMayuscula || /^\p{Lu}/u.test(p))
    .map(plano)
    .filter((p) => !NO_SON_NOMBRE.has(p) && (!ZONAS_CORTAS.has(p) || ZONA_Y_NOMBRE.has(p)));
}

/** "Laurita", "Carlitos", "Juancito", "Dieguito", "Marquitos": los nombres de donde pueden venir. */
function deQuienViene(diminutivo: string): string[] {
  const raiz = /^([a-z]{2,}?)[cz]?it[oa]s?$/.exec(diminutivo)?.[1]?.replace(/gu$/, "g").replace(/qu$/, "c");
  return raiz ? ["", "a", "o", "e", "ia", "os", "es"].map((fin) => raiz + fin).filter((n) => !TAMBIEN_PALABRAS.has(n)) : [];
}
const estaEn = (p: string, nombres: Set<string>) => nombres.has(p) || deQuienViene(p).some((n) => nombres.has(n));

interface Palabra {
  texto: string;
  plano: string;
  desde: number;
  hasta: number;
  mayuscula: boolean;
  /** La primera de su frase: ahí la mayúscula no dice nada. */
  empieza: boolean;
  /** Parte de un lugar de varias palabras ("Santa Ana") o de una ("Escazú"). */
  lugar: "largo" | "corto" | null;
}

function leerPalabras(texto: string): Palabra[] {
  const lista = [...texto.matchAll(/[\p{L}\p{M}\d'’]+/gu)].map((m): Palabra => {
    const empieza = /(?:^|[.!?:;«"(¿¡])\s*$/u.test(texto.slice(0, m.index));
    return { texto: m[0], plano: plano(m[0]), desde: m.index, hasta: m.index + m[0].length, mayuscula: /^\p{Lu}/u.test(m[0]), empieza, lugar: null };
  });
  for (const zona of ZONAS) {
    for (let i = 0; i + zona.length <= lista.length; i++) {
      if (!zona.every((parte, j) => lista[i + j]!.plano === parte)) continue;
      for (let j = 0; j < zona.length; j++) if (lista[i + j]!.lugar !== "largo") lista[i + j]!.lugar = zona.length > 1 ? "largo" : "corto";
    }
  }
  // "San Rafael" es un lugar aunque no esté en la lista de zonas.
  lista.forEach((p, i) => {
    const siguiente = lista[i + 1];
    if (/^(?:san|santa|santo)$/.test(p.plano) && p.mayuscula && siguiente?.mayuscula) p.lugar = siguiente.lugar = "largo";
  });
  return lista;
}

/** Cambia los nombres por "quien la vio" (de quien es el comentario, o si no se sabe) u "otra persona". */
function quitarNombres(texto: string, e: { deQuien: string | null; otros: string[] }): { texto: string; dudosas: string[] } {
  const suyas = new Set(palabrasDe(e.deQuien));
  const ajenas = new Set(e.otros.flatMap(palabrasDe));
  const palabras = leerPalabras(texto);
  const esDeAlguien = (p: Palabra | undefined) => !!p && p.lugar !== "largo" && (estaEn(p.plano, suyas) || estaEn(p.plano, ajenas));
  const dudosas: string[] = [];
  let salida = "";
  let hasta = 0;
  for (let i = 0; i < palabras.length; i++) {
    const p = palabras[i]!;
    if (!esDeAlguien(p)) continue;
    // "María de los Ángeles Jiménez": todo seguido es un solo nombre.
    let ultima = i;
    for (let j = i + 1; j < palabras.length && /^\s+$/.test(texto.slice(palabras[j - 1]!.hasta, palabras[j]!.desde)); j++) {
      if (esDeAlguien(palabras[j])) ultima = j;
      else if (!PARTICULA.test(palabras[j]!.plano)) break;
    }
    // Una sola palabra que puede no ser el nombre: "la luz", "en Belén", "Luz natural". No se toca; lo decide ella.
    if (ultima === i && (p.lugar || (TAMBIEN_PALABRAS.has(p.plano) && (!p.mayuscula || p.empieza)))) {
      dudosas.push(p.texto);
      continue;
    }
    const quien = estaEn(p.plano, suyas) || !e.deQuien ? "quien la vio" : "otra persona";
    const antes = texto.slice(hasta, p.desde).replace(TRATO, (_, borde: string, preposicion?: string) => borde + (preposicion ? `${preposicion} ` : ""));
    const empieza = /(?:^|[.!?¿¡])\s*$/u.test(salida + antes);
    salida += antes + (empieza ? quien.charAt(0).toUpperCase() + quien.slice(1) : quien);
    hasta = palabras[ultima]!.hasta;
    i = ultima;
  }
  return { texto: salida + texto.slice(hasta), dudosas };
}

/** Palabras que parecen el nombre de alguien que no está entre los clientes. */
function parecenNombres(texto: string): string[] {
  const todoEnMayuscula = !/\p{Ll}/u.test(texto);
  return leerPalabras(texto)
    .filter((p) => !p.lugar && !CONOCIDAS.has(p.plano))
    .filter((p) => estaEn(p.plano, DE_PILA) || (p.mayuscula && !p.empieza && !todoEnMayuscula && /^\p{Lu}\p{Ll}{2,}/u.test(p.texto)))
    .map((p) => p.texto);
}

const sinMontos = (texto: string) => texto.replace(DINERO, "cierta cifra").replace(CIFRA_SUELTA, "$1cierta cifra");

const ordenar = (texto: string) => {
  // Lo que se quitó pudo dejar un paréntesis vacío o una coma suelta al principio.
  const t = texto.replace(/\(\s*\)/g, "").replace(/\s+/g, " ").replace(/\s+([,.;:!?)])/g, "$1").replace(/^[\s,.;:)]+/, "").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Lo que ofreció alguien, y no el precio que ella le propone al dueño. */
const ES_DE_UNA_OFERTA = /\b(?:ofreci(?:ó|o|eron)|ofrecen?|ofert(?:as?|ó|o|aron)|su\s+tope|pagar[ií]an?|dar[ií]an?)(?!\p{L})/iu;

/** Lo que ella misma le escribe al dueño: sin nombres, sin cómo encontrarlos y sin cuánto ofrecieron. El precio de la casa se queda. */
export function sinCompradores(texto: string, nombres: string[]): string {
  const sinContacto = texto.replace(CONTACTO, (c) => (ENLACE_DE_LA_CASA.test(c) ? c : ""));
  const frases = sinContacto.split(/(?<=[.!?])(?=\s+[\p{Lu}¿¡])/u).map((f) => (ES_DE_UNA_OFERTA.test(f) ? sinMontos(f) : f));
  return ordenar(quitarNombres(frases.join(""), { deQuien: null, otros: nombres }).texto);
}

/** `deQuien`: quien vio la casa, si se sabe; `otros`: los demás clientes. Texto vacío si no queda nada que contar. */
export function limpiarComentario(comentario: string, e: { deQuien: string | null; otros: string[] }): ComentarioLimpio {
  const sinContacto = comentario.replace(CONTACTO, "");
  const sinDinero = sinMontos(sinContacto);
  const { texto, dudosas } = quitarNombres(sinDinero, e);
  const nombre = [...dudosas, ...parecenNombres(texto)][0];
  const numero = SIN_DECIR_DE_QUE.exec(texto)?.[0];
  const razones = [
    nombre && `Dice «${nombre}»: si es el nombre de alguien, quítalo.`,
    sinContacto !== comentario && "Tenía datos de contacto: los quité.",
    sinDinero !== sinContacto || HABLA_DE_DINERO.test(texto) ? "Habla de dinero." : numero && `Dice «${numero}»: si es lo que puede pagar, quítalo.`,
    PERSONAL.test(texto) && "Habla de algo personal.",
  ].filter(Boolean);
  return { texto: ordenar(texto.replace(/[^\p{L}\p{N}]+$/u, (fin) => (/[.!?)»"]/.test(fin.trim()) ? fin : ""))), revisar: razones.length ? razones.join(" ") : null };
}
