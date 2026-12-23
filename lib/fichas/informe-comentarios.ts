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
  "adriana alberto alejandra alejandro alexander allan ana andrea andres antonio arturo beatriz carla carlos carolina catalina cecilia cesar cinthya claudia cristian cristina daniel daniela david diana diego edgar eduardo elena enrique erick erika esteban fabian fabiola federico felipe fernanda fernando francisco gabriel gabriela gerardo gilberto gloriana guillermo gustavo hazel hector henry hernan hugo ignacio irene isabel ivan jaime javier jennifer jessica joaquin jorge jose joshua juan juliana karen karina karla karol kattia kevin laura leonardo leticia lorena lucia luis manuel marcela marcelo marcos margarita maria mariana mario marta martin mauricio melissa michael michelle miguel monica natalia natalie nicolas olga oscar pablo pamela paola patricia patricio paula paulina pedro priscilla rafael ramon randall raquel rebeca ricardo robert roberto rodolfo rodrigo roger rolando ronald roxana ruben sandra santiago sara sebastian sergio shirley silvia sofia stephanie susana tatiana teresa valentina valeria vanessa veronica vicente victor viviana walter wendy william xinia yesenia yolanda",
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
const HABLA_DE_DINERO = /\d\s?%|\b(?:d[oó]lares|colones|millones|mil|ofert\w*|ofrec\w*)\b/iu;
const CONTACTO = /https?:\/\/\S+|\bwww\.\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\+\d[\d\s().-]{6,}\d|\b[245678]\d{3}[\s-]?\d{4}\b|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/giu;
const PERSONAL = /\b(?:bancos?|cr[eé]ditos?|pr[eé]stamos?|hipoteca\w*|deudas?|salarios?|sueldos?|divorci\w*|enferm\w*|embaraz\w*|c[aá]ncer|abogad\w*|demanda\w*)\b/iu;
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
  const esDeAlguien = (p: Palabra | undefined) => !!p && p.lugar !== "largo" && (suyas.has(p.plano) || ajenas.has(p.plano));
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
    const quien = suyas.has(p.plano) || !e.deQuien ? "quien la vio" : "otra persona";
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
    .filter((p) => DE_PILA.has(p.plano) || (p.mayuscula && !p.empieza && !todoEnMayuscula && /^\p{Lu}\p{Ll}{2,}/u.test(p.texto)))
    .map((p) => p.texto);
}

const ordenar = (texto: string) => {
  const t = texto.replace(/\s+/g, " ").replace(/\s+([,.;:!?)])/g, "$1").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Solo los nombres: para lo que ella misma le escribe al dueño, donde el precio del que habla es el de la casa. */
export const sinNombres = (texto: string, nombres: string[]): string => ordenar(quitarNombres(texto, { deQuien: null, otros: nombres }).texto);

/** `deQuien`: quien vio la casa, si se sabe; `otros`: los demás clientes. Texto vacío si no queda nada que contar. */
export function limpiarComentario(comentario: string, e: { deQuien: string | null; otros: string[] }): ComentarioLimpio {
  const sinContacto = comentario.replace(CONTACTO, "");
  const sinDinero = sinContacto.replace(DINERO, "cierta cifra");
  const { texto, dudosas } = quitarNombres(sinDinero, e);
  const nombre = [...dudosas, ...parecenNombres(texto)][0];
  const razones = [
    nombre && `Dice «${nombre}»: si es el nombre de alguien, quítalo.`,
    sinContacto !== comentario && "Tenía datos de contacto: los quité.",
    (sinDinero !== sinContacto || HABLA_DE_DINERO.test(texto)) && "Habla de dinero.",
    PERSONAL.test(texto) && "Habla de algo personal.",
  ].filter(Boolean);
  return { texto: ordenar(texto.replace(/[^\p{L}\p{N}]+$/u, (fin) => (/[.!?)»"]/.test(fin.trim()) ? fin : ""))), revisar: razones.length ? razones.join(" ") : null };
}
