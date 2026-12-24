import { NOMBRES_AMBIGUOS, normalizarZona, sinTildes, zonaNombrada, zonaPorNombre } from "../agenda/zonas";
import { leerCifra, monedaDe, type Moneda } from "../crm/dinero";
import { esObjeto } from "../panel/almacen";
import { ESTADOS, ETIQUETA_TIPO, TIPOS } from "../panel/formularios";
import { limpiarTexto } from "../panel/texto-libre";
import { convieneTener } from "./casa-texto";
import {
  CAMPOS_DEL_BLOQUE,
  bloqueDe,
  comoFicha,
  comodidadesDe,
  conLugar,
  datosDeLaCasa,
  enLaLista,
  enPalabras,
  esencialesQueFaltan,
  fraseDeMedida,
  leerSuelto,
  lista,
  medidaEscrita,
  medidasDe,
  montoEscrito,
  precioEnTexto,
  precioEscrito,
  sinSobrantes,
  textoDelCampo,
  zonasQueQuizas,
  type CampoCasa,
  type CasaEditable,
  type Escrito,
  type Esencial,
  type Medida,
  type PrecioEscrito,
} from "./datos-casa";

// Contar una casa nueva: qué se pregunta y en qué orden, qué contestaciones resuelve el código sin esperar a nadie (tocar «En venta»,
// escribir «450 mil»), qué se le dice a la persona y cómo se guarda la conversación en el navegador. Reglas puras: la pantalla está en
// app/panel/propiedades/nueva y la IA solo devuelve datos (contarCasa); la pregunta y lo que se dice los arma siempre este archivo.

export interface Linea {
  autor: "corredor" | "asistente";
  texto: string;
}

export type Pregunta = Esencial | Medida | "descripcion";
const PREGUNTAS: Record<Pregunta, string> = {
  operacion: "¿Se vende o se alquila?",
  tipo: "¿Qué es?",
  zona: "¿En qué zona está?",
  precio: "¿Cuál es el precio?",
  habitaciones: "¿Cuántos cuartos tiene?",
  banos: "¿Cuántos baños?",
  m2_construccion: "¿Cuántos metros de construcción?",
  m2_terreno: "¿De cuántos metros es el terreno?",
  descripcion: "¿Qué más la hace especial? La vista, los acabados, el condominio…",
};

/** Algo que se entendió pero hay que confirmar antes de anotarlo. `valor: null`: así como está no se puede guardar. */
export type Duda =
  | { campo: "precio"; valor: number | null; moneda: Moneda; sugerencias: number[]; motivo: string }
  | { campo: "zona"; escrita: string; opciones: string[] }
  /** Un número sin decir de qué: «400», «400 m²», «$400». */
  | { campo: "numero"; escrito: string };

/** Lo que va de una casa nueva: la ficha a medio llenar y la conversación. Se guarda en el navegador. */
export interface Alta {
  casa: CasaEditable;
  lineas: Linea[];
  pregunta: Pregunta | null;
  duda: Duda | null;
  /** Lo que ya se preguntó y no hay que repetir: lo que saltó con «Después» y lo que solo conviene tener. */
  preguntadas: Pregunta[];
  /** Lo escrito en la ficha que todavía no se puede guardar (un precio a medias). */
  sueltos: Escrito;
  /** El título y la descripción que la persona escribió o pegó tal cual: la IA no se los cambia. */
  propios: ("titulo" | "descripcion")[];
  /** El precio raro que ya dijo que está bien: al guardar no se le vuelve a preguntar. */
  precioSeguro: number | null;
}

export const altaVacia = (): Alta => ({ casa: {}, lineas: [], pregunta: null, duda: null, preguntadas: [], sueltos: {}, propios: [], precioSeguro: null });

/** ¿Hay algo que se perdería al empezar de nuevo? */
export const hayAlgo = (a: Alta): boolean =>
  a.lineas.length > 0 ||
  Object.keys(a.sueltos).length > 0 ||
  !!(a.casa.titulo || a.casa.codigo || a.casa.url_e24 || a.casa.amenidades?.length) ||
  datosDeLaCasa(a.casa).some((d) => d.texto !== null);

const MAX_LINEAS = 60;
/** Lo que cabe en un mensaje y en el texto pegado (los mismos límites que en el servidor). */
export const MAX_MENSAJE = 2000;
export const MAX_PEGADO = 8000;

const decir = (a: Alta, autor: Linea["autor"], texto: string): Alta => ({ ...a, lineas: [...a.lineas, { autor, texto }].slice(-MAX_LINEAS) });

// --- Qué se pregunta ---------------------------------------------------------------------------------

/** Lo siguiente que conviene saber: primero lo esencial, después lo que un cliente siempre pregunta. null: no hace falta nada más. */
export function siguiente(casa: CasaEditable, preguntadas: readonly Pregunta[]): Pregunta | null {
  const sinPreguntar = (p: Pregunta) => !preguntadas.includes(p);
  return (
    esencialesQueFaltan(casa).find(sinPreguntar) ??
    convieneTener(comoFicha(casa)).find(sinPreguntar) ??
    (!casa.descripcion && sinPreguntar("descripcion") ? "descripcion" : null)
  );
}

export const textoPregunta = (p: Pregunta, casa: CasaEditable): string => (p === "precio" && casa.operacion === "alquiler" ? "¿Cuánto es la renta por mes?" : PREGUNTAS[p]);

export interface Opcion {
  texto: string;
  /** Lo que anota al tocarla. */
  pone?: CasaEditable;
  /** La persona ya leyó la duda y dijo que sí. */
  seguro?: true;
  /** No lo sabe o no lo quiere decir: se sigue con otra cosa. */
  salta?: true;
}

const DESPUES: Opcion = { texto: "Después", salta: true };
const nombreTipo = (t: (typeof TIPOS)[number]) => (t === "otro" ? "Otra cosa" : ETIQUETA_TIPO[t]);

/** Respuestas para tocar en vez de escribir. `zonas`: las que esta persona más usa. */
export function opcionesDe(a: Alta, zonas: readonly string[] = []): Opcion[] {
  const { duda, casa } = a;
  if (duda?.campo === "precio") {
    const { valor, moneda, sugerencias } = duda;
    const como = (n: number) => precioEnTexto(n, moneda, casa.operacion);
    return [...(valor === null ? [] : [{ texto: `Sí, ${como(valor)}`, pone: { precio: valor, moneda }, seguro: true as const }]), ...sugerencias.map((n) => ({ texto: valor === null ? como(n) : `No, ${como(n)}`, pone: { precio: n, moneda } }))];
  }
  if (duda?.campo === "zona") {
    const asi = { texto: duda.opciones.length ? `No, es ${duda.escrita}` : "Sí, así se llama", pone: { zona: duda.escrita }, seguro: true as const };
    return [...duda.opciones.map((z) => ({ texto: z, pone: { zona: z } })), asi];
  }
  if (duda?.campo === "numero") return [...puedeSer(casa, duda.escrito).map(({ boton, pone }) => ({ texto: boton, pone })), { texto: "Olvídalo", salta: true }];
  const numero = (campo: Medida, valores: number[]): Opcion[] => [...valores.map((n) => ({ texto: String(n).replace(".5", "½"), pone: { [campo]: n } })), DESPUES];
  switch (a.pregunta) {
    case "operacion":
      return [{ texto: "En venta", pone: { operacion: "venta" } }, { texto: "En alquiler", pone: { operacion: "alquiler" } }];
    case "tipo":
      return TIPOS.map((t) => ({ texto: nombreTipo(t), pone: { tipo: t } }));
    case "zona":
      return [...zonas.slice(0, 5).map((z) => ({ texto: z, pone: { zona: z } })), DESPUES];
    case "habitaciones":
      return numero("habitaciones", [1, 2, 3, 4, 5]);
    case "banos":
      return numero("banos", [1, 1.5, 2, 2.5, 3, 3.5]);
    case "descripcion":
      return [{ texto: "Eso es todo", salta: true }];
    case null:
      return [];
    default:
      return [DESPUES];
  }
}

// --- Anotar --------------------------------------------------------------------------------------------

const dudaDelPrecio = (p: PrecioEscrito, operacion: string | null | undefined): Extract<Duda, { campo: "precio" }> | null => {
  if (p.tipo === "duda") {
    // "Falta un cero" es la equivocación de siempre: se ofrece corregida, si así se cree.
    const conOtroCero = precioEscrito(String(p.valor * 10), p.moneda, "venta");
    return { campo: "precio", valor: p.valor, moneda: p.moneda, sugerencias: conOtroCero.tipo === "bien" ? [p.valor * 10] : [], motivo: p.motivo };
  }
  if (p.tipo !== "mal" || !p.sugerencias.length) return null;
  const [una, ...otras] = p.sugerencias;
  return { campo: "precio", valor: null, moneda: p.moneda, sugerencias: p.sugerencias, motivo: otras.length ? "¿Cuál de estos es el precio?" : `¿Son ${precioEnTexto(una!, p.moneda, operacion)}?` };
};

/** Una zona mal escrita, repetida o que no está en la lista se confirma: con ella se calculan los traslados y se buscan clientes. */
function dudaDeZona(zona: string): Extract<Duda, { campo: "zona" }> | null {
  return enLaLista(zona) ? null : { campo: "zona", escrita: zona, opciones: zonasQueQuizas(zona) };
}

const mayuscula = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

/** «400», «400 m2», «20x30», «$400»: cifras sin decir de qué son. null si dice algo más. */
function soloCifras(dicho: string): string | null {
  const t = dicho
    .replace(/[.!]+$/, "")
    .replace(/^(?:(?:es|son|como|unos|unas|casi) )+/i, "")
    .replace(/ ?(?:m2|m²|mts?2?|metros?(?: cuadrados)?)$/i, " m²");
  return CIFRAS.test(t) ? t : null;
}
const CIFRAS = /^(?:us\$|[$₡¢])? ?\d[\d.,/x× -]{0,17}(?: ?(?:mil|mill[oó]n|millones|k|mm))?(?: ?(?:de )?(?:d[oó]lares|colones|usd|crc))?(?: m²)?$/i;
const esDinero = (escrito: string) => /[$₡¢]|mil|k|mm|lares|colones|usd|crc/i.test(escrito);
const enMetros = (escrito: string) => escrito.endsWith(" m²");
const suNumero = (escrito: string): number | null => {
  const n = leerCifra(montoEscrito(escrito.replace(" m²", "")).cifra);
  return typeof n === "number" && n > 0 ? n : null;
};

const DE_MEDIDA: Record<Medida, { boton: string; nombre: string; seCree: (n: number, tipo: string | null | undefined) => boolean }> = {
  habitaciones: { boton: "Son cuartos", nombre: "cuartos", seCree: (n) => n <= 20 && Number.isInteger(n) },
  banos: { boton: "Son baños", nombre: "baños", seCree: (n) => n <= 20 && Number.isInteger(n * 2) },
  m2_construccion: { boton: "Son m² de construcción", nombre: "metros de construcción", seCree: (n) => n >= 20 && n <= 10_000 },
  m2_terreno: { boton: "Son m² de terreno", nombre: "metros de terreno", seCree: (n, tipo) => n >= 20 && (n <= 100_000 || tipo === "finca" || tipo === "lote") },
};

/** De qué puede ser ese número: de lo que todavía falta, o un precio parecido al que ya tiene. Solo si ahí se cree. */
function puedeSer(casa: CasaEditable, escrito: string): { boton: string; nombre: string; pone: CasaEditable }[] {
  const n = suNumero(escrito);
  if (n === null) return [];
  const metros = enMetros(escrito);
  const medidas = esDinero(escrito) ? [] : medidasDe(casa.tipo).filter((m) => vacio(casa[m]) && DE_MEDIDA[m].seCree(n, casa.tipo) && (!metros || m.startsWith("m2_")));
  const p = metros ? null : precioEscrito(escrito, casa.moneda, casa.operacion);
  const esOtroPrecio = p?.tipo === "bien" && (!casa.precio || p.moneda !== monedaDe(casa.moneda) || (n !== casa.precio && n >= casa.precio / 2 && n <= casa.precio * 2));
  const renta = casa.operacion === "alquiler";
  return [
    ...medidas.map((m) => ({ boton: DE_MEDIDA[m].boton, nombre: metros ? DE_MEDIDA[m].nombre.replace("metros ", "") : DE_MEDIDA[m].nombre, pone: { [m]: n } })),
    ...(p?.tipo === "bien" && esOtroPrecio ? [{ boton: renta ? "Es la renta" : "Es el precio", nombre: renta ? "la renta" : "el precio", pone: { precio: p.valor, moneda: p.moneda } }] : []),
  ];
}

function preguntaDeDuda(d: Duda, casa: CasaEditable): string {
  if (d.campo === "precio") return d.motivo;
  if (d.campo === "numero") {
    const n = suNumero(d.escrito);
    const esTerreno = casa.tipo === "lote" || casa.tipo === "finca";
    const loDemas = esDinero(d.escrito) || (n ?? 0) > (esTerreno ? 100 : 20) ? "cuota de mantenimiento" : esTerreno ? "metros de frente" : "parqueos";
    const ejemplos = [...puedeSer(casa, d.escrito).map((p) => p.nombre), ...(n === null || enMetros(d.escrito) ? [] : [loDemas])].join(", ");
    return `¿${d.escrito} de qué?${ejemplos && ` ¿${mayuscula(ejemplos)}…?`}`;
  }
  if (d.opciones.length > 1) return `Hay más de una «${d.escrita}»: ¿cuál es?`;
  return d.opciones.length ? `No conozco «${d.escrita}». ¿Es ${d.opciones[0]}?` : `No tengo «${d.escrita}» en mi lista de zonas. ¿Se llama así?`;
}

const vacio = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** La casa con lo nuevo puesto. Un dato que no vino no borra el que ya estaba, y lo que hay que confirmar no se anota: queda como duda. */
function poner(antes: CasaEditable, nuevo: CasaEditable, seguro: boolean): { casa: CasaEditable; duda: Duda | null } {
  let casa: CasaEditable = { ...antes, ...Object.fromEntries(Object.entries(nuevo).filter(([, v]) => !vacio(v))) };
  let duda: Duda | null = null;
  const otraZona = !!nuevo.zona && normalizarZona(nuevo.zona) !== antes.zona;
  if (otraZona) {
    duda = seguro ? null : dudaDeZona(nuevo.zona!);
    // Otra zona, otro lugar: el cantón de antes ya no es.
    const lugar = { canton: nuevo.canton ?? null, distrito: nuevo.distrito ?? null, provincia: nuevo.provincia ?? null };
    casa = duda ? { ...casa, zona: antes.zona, canton: antes.canton, distrito: antes.distrito, provincia: antes.provincia } : { ...casa, zona: normalizarZona(nuevo.zona!), ...lugar };
  }
  if (casa.precio && !seguro && (casa.precio !== antes.precio || casa.moneda !== antes.moneda || casa.operacion !== antes.operacion)) {
    const enDuda = dudaDelPrecio(precioEscrito(textoDelCampo("precio", casa), casa.moneda, casa.operacion), casa.operacion);
    if (enDuda) {
      const quedaElDeAntes = casa.precio !== antes.precio;
      casa = { ...casa, precio: quedaElDeAntes ? (antes.precio ?? null) : null, moneda: antes.moneda };
      duda ??= enDuda;
    }
  }
  return { casa: conLugar(sinSobrantes(casa)), duda };
}

/** Lo que se anotó, en palabras: ["casa en venta en Escazú", "$450.000", "3 cuartos", "piscina"]. */
export function loNuevo(antes: CasaEditable, ahora: CasaEditable): string[] {
  const viejos = new Map(datosDeLaCasa(antes).map((d) => [d.clave, d.texto]));
  const cambio = new Map(datosDeLaCasa(ahora).flatMap((d) => (d.texto !== null && d.texto !== viejos.get(d.clave) ? [[d.clave, d.texto] as const] : [])));
  const que = [cambio.get("tipo")?.toLowerCase(), cambio.get("operacion")?.toLowerCase()].filter(Boolean).join(" ");
  const donde = cambio.has("zona") ? (ahora.zona ?? ahora.canton) : null;
  const partes = [que && donde ? `${que} en ${donde}` : que || donde, cambio.get("precio")];
  for (const m of CAMPOS_DEL_BLOQUE.medidas as readonly Medida[]) if (cambio.has(m)) partes.push(fraseDeMedida(m, Number(ahora[m])));
  const yaTenia = new Set((antes.amenidades ?? []).map(sinTildes));
  const comodidades = (ahora.amenidades ?? []).filter((c) => !yaTenia.has(sinTildes(c)));
  partes.push(...(comodidades.length > 4 ? [`${comodidades.length} comodidades`] : comodidades));
  if (cambio.has("descripcion")) partes.push("la descripción");
  if (ahora.url_e24 && ahora.url_e24 !== antes.url_e24) partes.push("el enlace");
  const dicho = partes.filter((p): p is string => !!p);
  return dicho.length || !ahora.titulo || ahora.titulo === antes.titulo ? dicho : ["el título"];
}

const esta = (c: string, amenidades: string[] | null | undefined) => (amenidades ?? []).some((x) => sinTildes(x) === sinTildes(c));

/** Lo que ya no tiene: "el precio" no, sus nombres de la ficha ("precio", "baños") y las comodidades. */
function loQuitado(antes: CasaEditable, ahora: CasaEditable): string[] {
  const quedan = new Map(datosDeLaCasa(ahora).map((d) => [d.clave, d.texto]));
  const datos = datosDeLaCasa(antes).filter((d) => d.texto !== null && quedan.get(d.clave) === null);
  return [...datos.map((d) => d.nombre.toLowerCase()), ...(antes.amenidades ?? []).filter((c) => !esta(c, ahora.amenidades))];
}

/** Lo que se contesta: qué se anotó y qué falta. */
function contestacion(a: Alta, antes: CasaEditable, o: { salto?: boolean; entrada?: string } = {}): Alta {
  const partes = [o.entrada];
  const anotado = loNuevo(antes, a.casa);
  const quitadas = loQuitado(antes, a.casa);
  if (anotado.length) partes.push(`Anoté: ${lista(anotado)}.`);
  if (quitadas.length) partes.push(`Quité: ${lista(quitadas)}.`);
  if (a.duda) {
    partes.push(preguntaDeDuda(a.duda, a.casa));
    // Un número suelto no contesta lo que se había preguntado: al saber de qué es, se vuelve a preguntar.
    const sigue = a.duda.campo === "numero" ? { preguntadas: a.preguntadas.filter((p) => p !== a.pregunta) } : { pregunta: a.duda.campo };
    return decir({ ...a, ...sigue }, "asistente", partes.filter(Boolean).join(" "));
  }
  const faltan = esencialesQueFaltan(a.casa);
  if (!anotado.length && !quitadas.length && !o.salto && !o.entrada) partes.push("Ahí no encontré un dato nuevo.");
  if (!faltan.length && esencialesQueFaltan(antes).length) partes.push("Con esto ya la puedes guardar.");
  const pregunta = siguiente(a.casa, a.preguntadas);
  partes.push(
    pregunta
      ? textoPregunta(pregunta, a.casa)
      : faltan.length
        ? `Falta ${enPalabras(faltan)}: la puedes guardar pausada y completarla después.`
        : "Revísala y guárdala.",
  );
  // Lo que solo conviene tener se pregunta una vez; lo esencial, hasta que lo diga o lo salte.
  const unaVez = pregunta && !esencialesQueFaltan({}).includes(pregunta as Esencial) ? [pregunta] : [];
  return decir({ ...a, pregunta, preguntadas: [...a.preguntadas, ...unaVez] }, "asistente", partes.filter(Boolean).join(" "));
}

function anotarEn(a: Alta, nuevo: CasaEditable, o: { seguro?: boolean; entrada?: string; quita?: readonly string[] } = {}): Alta {
  const sinEso = Object.fromEntries((o.quita ?? []).map((k) => [k, k === "amenidades" ? [] : null]));
  const { casa, duda } = poner({ ...a.casa, ...sinEso }, nuevo, !!o.seguro);
  const tocados = Object.keys(nuevo) as CampoCasa[];
  return contestacion(
    {
      ...a,
      casa,
      duda,
      // Lo que se acaba de decir manda sobre lo que quedó a medio escribir en la ficha.
      sueltos: Object.fromEntries(Object.entries(a.sueltos).filter(([k]) => vacio(nuevo[k as CampoCasa]))),
      precioSeguro: o.seguro && tocados.includes("precio") ? (casa.precio ?? null) : casa.precio === a.precioSeguro ? a.precioSeguro : null,
    },
    a.casa,
    { entrada: o.entrada },
  );
}

/** Tocó una de las opciones. */
export function tocar(a: Alta, o: Opcion): Alta {
  const dicho = decir(a, "corredor", o.texto);
  if (!o.salta) return anotarEn(dicho, o.pone ?? {}, { seguro: o.seguro });
  // «Olvídalo» es del número; lo que se había preguntado sigue en pie.
  const saltada = a.duda?.campo !== "numero" && a.pregunta && !a.preguntadas.includes(a.pregunta) ? [a.pregunta] : [];
  return contestacion({ ...dicho, duda: null, preguntadas: [...a.preguntadas, ...saltada] }, a.casa, { salto: true });
}

const DE_PALABRA: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const CANTIDAD = `(\\d{1,2}|${Object.keys(DE_PALABRA).join("|")})`;
const aCantidad = (t: string) => DE_PALABRA[t] ?? Number(t);

const OPERACION_CORTA: Record<string, "venta" | "alquiler"> = { venta: "venta", vende: "venta", vender: "venta", alquiler: "alquiler", alquila: "alquiler", alquilar: "alquiler", renta: "alquiler" };
const TIPO_CORTO: Record<string, (typeof TIPOS)[number]> = { casa: "casa", apartamento: "apartamento", apto: "apartamento", lote: "lote", terreno: "lote", local: "local", "local comercial": "local", oficina: "oficina", finca: "finca", quinta: "finca", bodega: "otro", "otra cosa": "otro", otro: "otro" };

/** Una contestación corta a lo que se preguntó («450 mil», «dos y medio»), sin nada más: la resuelve el código. */
function contestacionCorta(pregunta: Pregunta | null, plano: string): CasaEditable | null {
  const sola = plano.replace(/^(?:es |son |esta en |en |se |para |tiene |de |una? (?=[a-z]))+/, "");
  switch (pregunta) {
    case "operacion":
      return OPERACION_CORTA[sola] ? { operacion: OPERACION_CORTA[sola] } : null;
    case "tipo":
      return TIPO_CORTO[sola] ? { tipo: TIPO_CORTO[sola] } : null;
    case "zona": {
      const zona = zonaPorNombre(sola)?.nombre ?? (NOMBRES_AMBIGUOS[sola] ? sola.replace(/\b[a-z]/g, (l) => l.toUpperCase()) : null);
      return zona ? { zona } : null;
    }
    case "habitaciones": {
      const m = new RegExp(`^${CANTIDAD}(?: (?:cuartos?|habitacion(?:es)?|dormitorios?|recamaras?))?$`).exec(sola);
      return m ? { habitaciones: aCantidad(m[1]!) } : null;
    }
    case "banos": {
      const n = banosEn(/banos?$/.test(sola) ? sola : `${sola} banos`, true);
      return n === null ? null : { banos: n };
    }
    case "m2_construccion":
    case "m2_terreno": {
      const n = leerCifra(medidaEscrita(pregunta, sola));
      return typeof n === "number" && n > 0 ? { [pregunta]: n } : null;
    }
    default:
      return null;
  }
}

const SALTAR = /^(?:despues|luego|mas tarde|no se|no lo se|ni idea|no recuerdo|saltar|ninguno|no tiene|eso es todo|nada mas|no,? nada mas|no,? eso es todo)$/;
const SI = /^(?:si|si,? (?:es|son|esa|ese|correcto|asi).*|correcto|exacto|asi es)$/;
/** A «¿Qué más la hace especial?», esto es que ya terminó: no describe nada. */
const YA_TERMINO =
  /^(?:no|si|ok|okey|okay|listo|lista|ya(?: esta)?|bien|(?:asi )?esta bien|perfecto|(?:no,? )?(?:muchas )?gracias|guardala|guardar|(?:no tiene |no hay |no,? )?(?:nada|ninguna?)(?: (?:mas|especial|en especial|en particular|importante))?)$/;
const OLVIDALO = /^(?:olvidalo|nada|ninguna|no importa|me equivoque|perdon|error|borralo|quitalo|ignoralo)$/;
const ESO_ES_TODO = /^(?:no,? )?(?:eso es todo|nada mas)$/;
/** «Son de terreno» → «terreno». */
const LETRAS_DE_MAS = /^(?:(?:es|son|de|del|el|la|los|las) )+/i;

/** Al leer un texto pegado, la IA pregunta lo que no cuadra («¿son 3 cuartos o 4?»): un «sí» o un «4» es para ella. */
function preguntoLaIA(a: Alta): boolean {
  const ultima = a.lineas.at(-1);
  return !a.duda && (a.pregunta === null || a.pregunta === "descripcion") && ultima?.autor === "asistente" && ultima.texto.endsWith("?");
}

/** Lo que contestó, si es algo que se entiende sin ayuda. null: hay que mandarlo a entender (contarCasa). */
export function contestar(a: Alta, texto: string): Alta | null {
  const dicho = limpiarTexto(texto).trim();
  const plano = sinTildes(dicho).replace(/[.!]+$/, "").trim();
  if (!plano) return null;
  if (a.duda?.campo === "numero") {
    const deEse = deQueEra(a, a.duda.escrito, dicho, plano);
    if (deEse) return deEse;
  } else if (a.pregunta || a.duda) {
    const [primera] = opcionesDe(a);
    // «Sí» solo cuando hay una sola cosa a la que decirle que sí.
    if (a.duda && SI.test(plano) && primera && (a.duda.campo === "zona" ? a.duda.opciones.length <= 1 : a.duda.valor !== null || a.duda.sugerencias.length === 1)) return tocar(a, { ...primera, texto: dicho });
    if (SALTAR.test(plano) || (a.pregunta === "descripcion" && YA_TERMINO.test(plano) && !preguntoLaIA(a))) return tocar(a, { texto: dicho, salta: true });
    if (a.pregunta === "precio") return anotarPrecio(a, dicho, dicho);
    const corta = contestacionCorta(a.pregunta, plano);
    if (corta) return anotarEn(decir(a, "corredor", dicho), corta);
  }
  if (preguntoLaIA(a)) return null;
  // Un número suelto no se anota hasta saber de qué es. Se entiende solo si ya contesta algo: «200-220» a cuántos metros, «450 mil» si falta el precio.
  const escrito = soloCifras(dicho);
  const contesta = !!escrito && (esDinero(escrito) ? !a.casa.precio : suNumero(escrito) === null && (CAMPOS_DEL_BLOQUE.medidas as readonly string[]).includes(a.pregunta ?? ""));
  if (escrito && !contesta) return contestacion({ ...decir(a, "corredor", dicho), duda: { campo: "numero", escrito } }, a.casa);
  // Un emoji o unos puntos no describen nada: se vuelve a preguntar.
  return a.pregunta === "descripcion" && !escrito && !diceAlgo(dicho) ? contestacion({ ...decir(a, "corredor", dicho), preguntadas: a.preguntadas.filter((p) => p !== "descripcion") }, a.casa) : null;
}

/** `escrito`: el monto, cuando lo que dijo fue otra cosa («es el precio»). */
function anotarPrecio(a: Alta, dicho: string, escrito: string): Alta | null {
  const p = precioEscrito(escrito, monedaDeOido(sinTildes(escrito), a.casa.operacion) ?? a.casa.moneda, a.casa.operacion);
  if (p.tipo === "bien") return anotarEn(decir(a, "corredor", dicho), { precio: p.valor, moneda: p.moneda });
  const duda = dudaDelPrecio(p, a.casa.operacion);
  return duda ? contestacion({ ...decir(a, "corredor", dicho), duda }, a.casa) : null;
}

/** Lo que contestó a «¿400 de qué?», si es una medida, el precio u «olvídalo». null: hay que entenderlo (entenderCasa y la IA reciben el número). */
function deQueEra(a: Alta, escrito: string, dicho: string, plano: string): Alta | null {
  if (ESO_ES_TODO.test(plano)) return tocar({ ...a, duda: null }, { texto: dicho, salta: true });
  if (OLVIDALO.test(plano) || SALTAR.test(plano)) return tocar(a, { texto: dicho, salta: true });
  const de = plano.replace(LETRAS_DE_MAS, "");
  if (/^(?:nuevo )?(?:precio|renta|alquiler)(?: (?:final|nuevo|total|de venta|de lista|al mes|por mes|mensual))?$/.test(de)) return anotarPrecio(a, dicho, escrito);
  // «Metros» o «dólares»: falta de qué. Otro número es otra pregunta.
  const conSuUnidad = /^\d/.test(de) ? null : soloCifras(`${escrito} ${dicho.replace(LETRAS_DE_MAS, "")}`);
  if (conSuUnidad) return contestacion({ ...decir(a, "corredor", dicho), duda: { campo: "numero", escrito: conSuUnidad } }, a.casa);
  if (de.split(" ").length > 4) return null;
  const casa = entenderCasa(dicho, a.casa, null, escrito);
  const medidas = (CAMPOS_DEL_BLOQUE.medidas as readonly Medida[]).filter((m) => !esLoMismo(casa[m], a.casa[m]));
  return medidas.length ? anotarEn(decir(a, "corredor", dicho), Object.fromEntries(medidas.map((m) => [m, casa[m]]))) : null;
}

/** El número que espera saber de qué es: va con el mensaje que se manda a entender. */
export const numeroPendiente = (a: Alta): string | null => (a.duda?.campo === "numero" ? a.duda.escrito : null);
export const numeroLimpio = (x: unknown): string | null => (typeof x === "string" && CIFRAS.test(x) ? x : null);

/** ¿Tiene al menos una palabra? */
export const diceAlgo = (t: string): boolean => /[a-z]{3}/.test(sinTildes(t));

/** Lo que escribió y hay que mandar a entender: queda en la conversación mientras tanto. */
export const preguntar = (a: Alta, texto: string): Alta => decir(a, "corredor", limpiarTexto(texto).trim());

/** Lo último que contó y nadie ha contestado: un mensaje, o varios si el anterior falló y siguió escribiendo. Vacío si no debe nada. */
export function sinContestar(lineas: readonly Linea[]): string {
  const ultima = lineas.findLastIndex((l) => l.autor === "asistente");
  return lineas
    .slice(ultima + 1)
    .map((l) => l.texto)
    .join("\n");
}

/** Un teléfono («2015-2020» son años), un correo o quién es el dueño: la descripción la ven los clientes, así que ahí solo queda si la persona lo escribe en la ficha. */
const ES_PRIVADO = /(?<![\d$₡¢.,])(?!20\d\d[ -]20\d\d)[24-8]\d{3}[ -]?\d{4}(?!\d|[.,]\d| ?(?:colones|dolares|m2|m²|mts|metros))|\+\d[\d ()-]{7,}\d|\bwa\.me\/|\S@\S+\.\S|\b(?:duen|propietari)[oa]s?(?: (?:es|son|se llaman?)\b|:)/;
const POR_QUE_NO_LO_ANOTA = "Los teléfonos, los correos y el nombre del dueño no los anoto: la descripción la ven los clientes.";
const sinPrivado = (t: string): string =>
  t
    .split("\n")
    .map((linea) => linea.split(/(?<=[.!?])\s+(?!\d)/).filter((frase) => !ES_PRIVADO.test(sinTildes(frase))).join(" "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
/** La ficha sin lo privado en su descripción, y la explicación si había. */
function publicable(ficha: CasaEditable): { ficha: CasaEditable; aviso?: string } {
  if (!ficha.descripcion || !ES_PRIVADO.test(sinTildes(ficha.descripcion))) return { ficha };
  return { ficha: { ...ficha, descripcion: sinPrivado(ficha.descripcion) || null }, aviso: POR_QUE_NO_LO_ANOTA };
}

const PIDE_QUITAR = /\b(?:quit|borr|elimin|sin |no tiene|no lleva)/;
const LO_MENCIONA = { titulo: /titulo/, descripcion: /descripcion|texto/ } as const;

const esLoMismo = (a: unknown, b: unknown) => (vacio(a) && vacio(b)) || JSON.stringify(a) === JSON.stringify(b);

/**
 * Lo que se entendió de un mensaje entra en la ficha. Solo se borra algo si pidió quitarlo. `enviada`: la ficha que se mandó a entender;
 * si mientras tanto se corrigió un dato a mano, el que vuelve igual que como se fue no lo pisa.
 */
export function anotar(a: Alta, ficha: CasaEditable, mensaje: string, enviada: CasaEditable = a.casa): Alta {
  const plano = sinTildes(mensaje);
  const protegidos = new Set<string>(a.propios.filter((k) => !LO_MENCIONA[k].test(plano)));
  const cambio = Object.fromEntries(Object.entries(ficha).filter(([k, v]) => !protegidos.has(k) && !esLoMismo(v, enviada[k as CampoCasa]) && !(k === "descripcion" && typeof v === "string" && v && !diceAlgo(v)))) as CasaEditable;
  const { ficha: nuevo, aviso: entrada } = publicable(cambio);
  if (PIDE_QUITAR.test(plano)) return anotarEn(a, nuevo, { entrada, quita: Object.keys(nuevo).filter((k) => vacio(nuevo[k as CampoCasa]) && !vacio(a.casa[k as CampoCasa]) && k !== "titulo") });
  // Una comodidad que ya estaba no se pierde porque esta vez no la nombró.
  const juntas = nuevo.amenidades?.length ? [...(a.casa.amenidades ?? []).filter((c) => !nuevo.amenidades!.some((x) => sinTildes(x).includes(sinTildes(c)))), ...nuevo.amenidades] : undefined;
  return anotarEn(a, { ...nuevo, amenidades: juntas }, { entrada });
}

/** El texto pegado ya se leyó. `duda`: algo que no cuadra en lo que pegó. */
export function anotarPegado(a: Alta, ficha: CasaEditable, o: { talCual: boolean; duda?: string | null }): Alta {
  // El título que ya había escrito se queda; la descripción es la del texto, que es a lo que vino.
  const suTitulo = a.propios.includes("titulo");
  const propios: Alta["propios"] = [...(suTitulo ? ["titulo" as const] : []), ...(o.talCual ? ["descripcion" as const] : [])];
  // Tal cual es tal cual; si pidió ordenarlo, sin teléfonos ni correos.
  const { ficha: leida, aviso } = o.talCual ? { ficha } : publicable(ficha);
  const con = anotarEn(decir({ ...a, propios }, "corredor", "Pegué el texto de la casa."), suTitulo ? { ...leida, titulo: a.casa.titulo } : leida, { entrada: ["Leí tu texto.", aviso].filter(Boolean).join(" ") });
  return o.duda ? decir(con, "asistente", o.duda) : con;
}

/** Corrigió un dato en la ficha. La conversación se entera, si ya empezó. */
export function corregir(a: Alta, cambios: CasaEditable, seguro = false): Alta {
  const propios = (["titulo", "descripcion"] as const).filter((k) => a.propios.includes(k) || k in cambios);
  const casa = conLugar({ ...a.casa, ...cambios });
  const con: Alta = {
    ...a,
    casa,
    propios,
    duda: a.duda && (a.duda.campo === "numero" ? "precio" in cambios || CAMPOS_DEL_BLOQUE.medidas.some((m) => m in cambios) : a.duda.campo in cambios) ? null : a.duda,
    sueltos: Object.fromEntries(Object.entries(a.sueltos).filter(([k]) => !(k in cambios))),
    precioSeguro: seguro && "precio" in cambios ? (casa.precio ?? null) : casa.precio === a.precioSeguro ? a.precioSeguro : null,
    // Lo que se le había preguntado sigue en pie: corregir otro dato no lo contesta.
    preguntadas: a.pregunta && !yaSeSabe(a.pregunta, casa) ? a.preguntadas.filter((p) => p !== a.pregunta) : a.preguntadas,
  };
  // Si un mensaje espera respuesta, no se le habla encima.
  return a.lineas.length && !sinContestar(a.lineas) && !con.duda && Object.keys(cambios).length ? contestacion(con, a.casa) : con;
}

/** Lo que se lleva escrito en la ficha completa. */
export function desdeLaFicha(a: Alta, escrito: Escrito): Alta {
  const { casa, sueltos } = leerSuelto(escrito);
  const propios = (["titulo", "descripcion"] as const).filter((k) => !!casa[k] && (casa[k] !== a.casa[k] || a.propios.includes(k)));
  return { ...a, casa, sueltos, propios, precioSeguro: casa.precio === a.precioSeguro ? a.precioSeguro : null, duda: null };
}

const yaSeSabe = (p: Pregunta, casa: CasaEditable) => (p === "zona" ? !!(casa.zona ?? casa.canton) : !vacio(casa[p]));

/** Al volver a la conversación después de llenar la ficha: si empezó por ahí, o si lo que se había preguntado ya está, se pregunta lo que sigue. */
export function alDia(a: Alta): Alta {
  const loLleno = a.lineas.length ? !a.duda && !sinContestar(a.lineas) && !!a.pregunta && yaSeSabe(a.pregunta, a.casa) : hayAlgo(a);
  return loLleno ? contestacion(a, a.casa, { entrada: "Ya vi lo que llenaste." }) : a;
}

// --- Entender sin IA -----------------------------------------------------------------------------------

function banosEn(plano: string, exacto = false): number | null {
  const m = new RegExp(`${exacto ? "^" : "\\b"}${CANTIDAD}(?:([.,]5)|( ?½| ?1/2| y medio))? ?banos?(?: completos?)?( y medio)?${exacto ? "$" : "\\b"}`).exec(plano);
  return m ? aCantidad(m[1]!) + (m[2] || m[3] || m[4] ? 0.5 : 0) : null;
}

function metrosEn(plano: string, tipo: string | null | undefined): Pick<CasaEditable, "m2_construccion" | "m2_terreno"> {
  const hallados: { m2_construccion?: number; m2_terreno?: number } = {};
  const soloTerreno = tipo === "lote" || tipo === "finca";
  const re = /(?<![a-z])(\d(?:[\d.,]*\d)?(?: mil)?) ?(m2|m²|mts2?|metros?(?: cuadrados)?|ha|hectareas?)?(?: ?(?:de |del )?(construccion|construidos|terreno|lote|propiedad|frente|fondo))?(?![a-z0-9])/g;
  for (const m of plano.matchAll(re)) {
    const [, cifra, unidad, deQue] = m;
    const antes = plano.slice(Math.max(0, m.index - 24), m.index);
    const previo = /(construccion|terreno|lote|finca)(?: (?:de|es de|mide|tiene))?:? $/.exec(antes)?.[1];
    // «20 x 30» o «20 por 30 metros» son los lados, no los metros cuadrados.
    const esUnLado = /\d ?(?:x|×|por) ?$/.test(antes) || /^ ?(?:x|×|por) ?\d/.test(plano.slice(m.index + m[0].length));
    if (esUnLado || deQue === "frente" || deQue === "fondo" || (!unidad && !deQue && previo !== "construccion")) continue;
    const enHectareas = /^h/.test(unidad ?? "");
    const deTerreno = enHectareas || (deQue ? !/^constru/.test(deQue) : previo ? previo !== "construccion" : soloTerreno || hallados.m2_construccion !== undefined);
    const campo = deTerreno ? "m2_terreno" : "m2_construccion";
    const n = leerCifra(medidaEscrita(campo, `${cifra}${enHectareas ? " ha" : ""}`));
    if (typeof n === "number" && n > 0 && hallados[campo] === undefined) hallados[campo] = n;
  }
  return hallados;
}

/** «95 millones», sin decir de qué, son colones: en dólares nadie habla así de una casa (y un alquiler nunca pasa del millón). */
export function monedaDeOido(plano: string, operacion: string | null | undefined): Moneda | null {
  const n = /(\d+)(?:[.,]\d+)? ?millon/.exec(plano)?.[1];
  return n && (Number(n) >= 10 || operacion === "alquiler") ? "CRC" : null;
}

/** Lo que se paga aparte no es el precio de la casa. */
const OTRO_MONTO = /(?:cuota|mantenimiento|condominal|deposito|impuestos?|marchamo|poliza)[^\d]{0,25}$/;

function precioEn(plano: string, crudo: string, casa: CasaEditable, preguntado: boolean): Pick<CasaEditable, "precio" | "moneda"> {
  const operacion = casa.operacion;
  const re = /(us\$|usd|crc|[$₡¢])? ?((?:\d{1,4} ?millon(?:es)? (?:con |y )?(?:\d{1,3} ?mil|medio)|medio millon|\d(?:[\d.,]*\d)?(?: ?(?:mil(?:lones|lon)?|k|mm|m)(?![a-z0-9²]))?))(?: ?(?:de )?(dolares|colones|usd|crc))?( (?:al|por) mes| mensual(?:es)?)?/g;
  for (const m of plano.matchAll(re)) {
    const [todo, simbolo, cifra, palabra, mes] = m;
    const antes = plano.slice(0, m.index);
    const despues = plano.slice(m.index + todo.length);
    const conEscala = /mil|k$|mm$/.test(cifra!);
    const esUnAno = /^(?:19|20)\d\d$/.test(cifra!) && !(simbolo || palabra || mes);
    const loPresenta = /(?:precio|pide[n]?|vale|cuesta|renta|alquiler|por|en|a)(?: (?:es|de|son|en))?:? ?$/.test(antes) && cifra!.replace(/\D/g, "").length >= 3;
    if (esUnAno || OTRO_MONTO.test(antes) || NO_ES_PRECIO.test(despues)) continue;
    if (!(simbolo || palabra || mes || conEscala || loPresenta || preguntado)) continue;
    const p = precioEscrito(crudo.slice(m.index, m.index + todo.length).trim(), simbolo || palabra ? null : (monedaDeOido(cifra!, operacion) ?? casa.moneda), operacion);
    if (p.tipo === "bien" || p.tipo === "duda") return { precio: p.valor, moneda: p.moneda };
    const n = leerCifra(cifra!);
    if (typeof n === "number" && n > 0) return { precio: n, moneda: monedaDe(p.tipo === "mal" ? p.moneda : casa.moneda) };
  }
  return {};
}

/** Una medida, una cantidad de otra cosa o el precio de cada metro. */
const NO_ES_PRECIO = /^ ?(?:m2|m²|mts|metros?|hectareas?|ha\b|cuartos?|habitacion|dormitorio|banos?|parqueos?|carros?|minutos?|%|(?:el|por|cada|x|\/) ?(?:m2|m²|metro)|de (?:construccion|terreno|lote|cuota|mantenimiento|condominio|deposito))/;

const NOMBRA_TIPO: [RegExp, (typeof TIPOS)[number]][] = [
  [/\b(?:apartamentos?|aptos?|penthouse|loft)\b/, "apartamento"],
  [/\b(?:casa|casita|townhouse|residencia)\b/, "casa"],
  [/\boficina\b/, "oficina"],
  [/\blocal\b/, "local"],
  [/\b(?:finca|quinta)\b/, "finca"],
  [/\b(?:lote|terreno)\b/, "lote"],
];

/** El tipo que se nombra primero; «con 500 de terreno» no la vuelve un lote. Uno ya dicho solo cambia si lo dice de la propiedad («no, es un lote», «vendo la casa»). */
function tipoEn(plano: string, actual: string | null | undefined): (typeof TIPOS)[number] | null {
  if (actual) return NOMBRA_TIPO.find(([re]) => new RegExp(`\\b(?:(?:es|son) (?:una? )?|(?:vend[oe]|alquil[oa]) (?:una? |la |el |mi |est[ea] )?)${re.source.replace(/^\\b/, "")}`).test(plano))?.[1] ?? null;
  const [primero] = NOMBRA_TIPO.flatMap(([re, tipo]) => (re.exec(plano) ? [{ tipo, donde: tipo === "lote" ? 10_000 + re.exec(plano)!.index : re.exec(plano)!.index }] : [])).sort((a, b) => a.donde - b.donde);
  return primero?.tipo ?? (ES_BODEGA.test(plano) ? "otro" : null);
}
/** «Alquilo bodega en El Coyol»: es la propiedad, no algo que tiene. */
const ES_BODEGA = /^(?:(?:se )?(?:vend[oe]|alquil[oa])|tengo|es)? ?(?:una )?bodega\b/;

/** «La cuota es de $250 al mes» no la pone en alquiler. */
const CUOTA_AL_MES = /\b(?:cuota|mantenimiento|condomin\w+)[^.;]{0,40}(?:\b(?:al|por) mes\b|\bmensual\w*)/g;

/** `actual`: la que ya se sabe; «al mes» solo da a entender que se alquila cuando no se ha dicho. */
function operacionEn(plano: string, actual: string | null | undefined): "venta" | "alquiler" | null {
  const venta = /\b(?:venta|vend(?:o|e|en|er|emos|iendo))\b/.test(plano);
  const alquiler = /\b(?:alquil(?:er|o|a|an|ar|ando)|se renta|en renta|rento)\b/.test(plano);
  if (venta !== alquiler) return venta ? "venta" : "alquiler";
  return !venta && !actual && /\b(?:al|por) mes\b|\bmensual/.test(plano.replace(CUOTA_AL_MES, "")) ? "alquiler" : null;
}

const RAIZ = (t: string) => sinTildes(t).replace(/(?:ado|ada)$/, "ad[oa]");

function comodidadesEn(plano: string, casa: CasaEditable): string[] {
  const tiene = [...(casa.amenidades ?? [])];
  for (const c of comodidadesDe(casa.tipo)) {
    if (c === "bodega" && casa.tipo === "otro" && ES_BODEGA.test(plano)) continue;
    const m = new RegExp(`(\\b(?:sin|no tiene|no lleva|quit\\w*|borr\\w*)(?: el| la| lo de)? )?\\b${RAIZ(c)}s?\\b`).exec(plano);
    if (!m) continue;
    const donde = tiene.findIndex((x) => sinTildes(x) === sinTildes(c));
    if (m[1] && donde >= 0) tiene.splice(donde, 1);
    else if (!m[1] && donde < 0) tiene.push(c);
  }
  return tiene;
}

/** «Es preciosa» contesta otra cosa, no dónde queda. */
const NO_ES_LUGAR = /^(?:es|son|muy|tiene|hay|no|si|con|una?|ya|lo|te|me|se|cerca)\b/;

/** «Finca en Turrialba», «casa de playa en La Fortuna»: el lugar que nombra al decir qué es, con mayúscula para no tomar «en excelente estado». */
const DICE_DONDE =
  /(?<!\p{L})(?:[Cc]as(?:a|ita)|[Aa]p(?:artament|t)o|[Pp]enthouse|[Tt]ownhouse|[Rr]esidencia|[Ll]ote|[Tt]erreno|[Ff]inca|[Qq]uinta|[Ll]ocal|[Oo]ficina|[Bb]odega|[Pp]ropiedad|[Vv]enta|[Aa]lquiler|[Uu]bicad[ao]|[Qq]ueda|[Ee]st[áa])(?: (?!con )\p{Ll}+){0,2} en (?=(\p{Lu}\p{Ll}+(?: (?:(?:de|del|la|las|los|el) )*\p{Lu}\p{Ll}+){0,3})(?![\p{L}\d]))/gu;
const NO_ES_ZONA = /^(?:condominio|residencial|urbanizacion|complejo|torres?|edificio|calle|avenida|ruta|zona|costa rica|guanacaste|venta|alquiler|renta|preventa|dolares|colones|excelentes?|perfect[oa]s?|buen(?:as)?|muy|optim[oa]s?|primer|segund[oa]|tercer|plantas?|piso|esquina|obra)\b/;
/** Un lugar que no está en la lista: se confirma, en vez de volver a preguntar dónde queda. */
function lugarDicho(texto: string): string | null {
  for (const linea of texto.split("\n")) for (const [, lugar] of linea.matchAll(DICE_DONDE)) if (!NO_ES_ZONA.test(sinTildes(lugar!))) return lugar!;
  return null;
}

/** Un mensaje largo con lo que no cabe en los otros campos queda como descripción, con sus palabras. */
const LARGO_DE_DESCRIPCION = 160;
/** Las palabras con que se da un dato: si no queda ninguna otra, el mensaje no describe nada. */
const DE_DATOS = /\b(?:m2|mts?2?|metros?|cuadrados?|cuartos?|habitacion(?:es)?|dormitorios?|banos?|medio|construccion|construidos|terreno|lote|hectareas?|precio|venta|vende|vendo|alquil\w+|renta|dolares|colones|mil|millon(?:es)?|mes|tiene|con|son|las|los|del|una|por)\b/g;
/** De qué era el número, si es algo con su campo: «terreno», «metros de construcción», «cuartos». */
const MIDE = /^(?:(?:metros?|m2|m²|mts)(?: cuadrados)? (?:de |del )?)?(?:(terreno|lote|construccion|construidos)|(cuartos?|habitacion(?:es)?|dormitorios?|banos?))\b/;
/** Lo que no tiene campo, pero un cliente pregunta, va en la descripción: «2 parqueos.», «Cuota de mantenimiento: 400.». Solo si contesta eso y nada más: «frente al parque» no dice de qué era. */
const SE_CUENTA = /^(?:(?:parqueos|cocheras|garajes)(?: \S+){0,3}|(?:pisos|plantas|niveles|anos)(?: de (?:construid[oa]|antiguedad))?)$/;
const CUOTA = "(?:cuota|mantenimiento|condominio|deposito)";
const SE_DICE_APARTE = new RegExp(
  `^(?:(?:lo que se paga (?:de|por) )?${CUOTA}(?: (?:de |del |por )?(?:el |la )?${CUOTA})?(?: (?:al|por) mes| mensual)?|(?:metros de )?(?:frente|fondo|altura)|parqueo|cochera|garaje|piso|planta|nivel|antiguedad|ano (?:de construccion|en que se construyo))$`,
);
function loQueEra(numero: string, deQue: string): string | null {
  const limpio = deQue.replace(/[.]+$/, "");
  const plano = sinTildes(limpio);
  return SE_CUENTA.test(plano) ? `${numero} ${limpio}.` : SE_DICE_APARTE.test(plano) ? `${mayuscula(limpio)}: ${numero}.` : null;
}

/**
 * Lo que dice un mensaje, con reglas sencillas y sin IA: para la demostración y para cuando la asistente se quedó sin energía. Devuelve la
 * ficha completa, como la IA. Nunca supone: lo que no reconoce queda como estaba y la conversación lo pregunta. `numero`: el que se dijo
 * suelto, si esto contesta de qué es.
 */
export function entenderCasa(texto: string, casa: CasaEditable, pregunta: Pregunta | null = null, numero: string | null = null): CasaEditable {
  const dicho = limpiarTexto(texto).replace(/\s+/g, " ").trim();
  const deQue = numero && !/(?<![a-z])\d/i.test(dicho) ? dicho.replace(LETRAS_DE_MAS, "") : null;
  const aparte = deQue === null ? null : loQueEra(numero!, deQue);
  if (aparte) return { ...casa, descripcion: [casa.descripcion, aparte].filter(Boolean).join("\n").slice(0, 3000) };
  const mide = deQue === null ? null : MIDE.exec(sinTildes(deQue));
  const crudo = mide ? `${mide[1] ? `${numero!.replace(" m²", "")} m² de ${mide[1]}` : `${numero} ${mide[2]}`}, ${dicho}` : dicho;
  const plano = sinTildes(crudo);
  const nueva: CasaEditable = { ...casa };
  nueva.operacion = operacionEn(plano, casa.operacion) ?? casa.operacion;
  nueva.tipo = tipoEn(plano, casa.tipo) ?? casa.tipo;
  const zona = zonaNombrada(crudo);
  if (zona) nueva.zona = zona.ambigua ? zona.texto.replace(/(?:^| )[a-z]/g, (l) => l.toUpperCase()) : zona.zona.nombre;
  else if (pregunta === "zona" && !/\d/.test(plano) && plano.split(" ").length <= 5 && !NO_ES_LUGAR.test(plano)) nueva.zona = crudo.replace(/^(?:está |queda )?en /i, "").replace(/[.]+$/, "");
  else if (!casa.zona && !casa.canton) nueva.zona = lugarDicho(limpiarTexto(texto));
  if (nueva.zona !== casa.zona) Object.assign(nueva, { canton: null, distrito: null, provincia: null });
  Object.assign(nueva, metrosEn(plano, nueva.tipo), precioEn(plano, crudo, nueva, pregunta === "precio"));
  const cuartos = new RegExp(`\\b${CANTIDAD} (?:cuartos?|habitacion(?:es)?|dormitorios?|recamaras?|hab)\\b(?! de (?:servicio|pilas|tele|juegos|lavado|estudio))`).exec(plano);
  if (cuartos) nueva.habitaciones = aCantidad(cuartos[1]!);
  nueva.banos = banosEn(plano) ?? casa.banos;
  nueva.amenidades = comodidadesEn(plano, nueva);
  // Si contestaba de qué era el número y no se entendió («es el teléfono del dueño»), tampoco la describe.
  const laDescribe = pregunta === "descripcion" && !numero && describe(dicho, casa, nueva);
  if (!casa.descripcion && (dicho.length >= LARGO_DE_DESCRIPCION || laDescribe)) nueva.descripcion = mayuscula(dicho).slice(0, 3000);
  return nueva;
}

/** ¿Lo que contestó a «¿Qué más la hace especial?» la describe? No si es una pregunta, si corrige un dato o si solo da datos que ya tienen su campo. */
function describe(dicho: string, antes: CasaEditable, ahora: CasaEditable): boolean {
  const corrige = (["operacion", "tipo", "zona", "precio", ...CAMPOS_DEL_BLOQUE.medidas] as const).some((k) => !vacio(antes[k]) && !esLoMismo(antes[k], ahora[k])) || (ahora.amenidades ?? []).length < (antes.amenidades ?? []).length;
  return !corrige && !dicho.includes("?") && diceAlgo(sinTildes(dicho).replace(DE_DATOS, " "));
}

/** ¿Lo pegado es solo un enlace? Se dice de una vez que desde aquí no se puede abrir. */
export function soloEnlace(texto: string): string | null {
  const t = limpiarTexto(texto).trim();
  return /^(?:https?:\/\/|www\.)\S+$/i.test(t) ? (/^www\./i.test(t) ? `https://${t}` : t.replace(/^http:/i, "https:")) : null;
}
export const esDeEncuentra24 = (url: string): boolean => /^https:\/\/(?:www\.)?encuentra24\.com\//i.test(url);
/** El enlace de Encuentra24 que venía entre el texto. */
export const enlaceDeEncuentra24 = (texto: string): string | null => /https:\/\/(?:www\.)?encuentra24\.com\/[^\s<>"')\]]+/i.exec(texto)?.[0].replace(/[.,;]+$/, "").slice(0, 500) ?? null;

/** Lo pegado, leído con las reglas de entenderCasa: la descripción es el texto como vino. */
export function entenderPegado(texto: string, casa: CasaEditable): CasaEditable {
  return { ...entenderCasa(texto, casa), descripcion: texto.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 3000), url_e24: enlaceDeEncuentra24(texto) ?? casa.url_e24 };
}

/** La conversación como viene del navegador, revisada. */
export function lineasLimpias(x: unknown, cuantas: number): Linea[] {
  return (Array.isArray(x) ? x : [])
    .slice(-cuantas)
    .map((l): Linea => ({ autor: esObjeto(l) && l.autor === "asistente" ? "asistente" : "corredor", texto: esObjeto(l) && typeof l.texto === "string" ? l.texto.slice(0, MAX_MENSAJE) : "" }))
    .filter((l) => l.texto.trim());
}
export const preguntaLimpia = (x: unknown): Pregunta | null => (typeof x === "string" && x in PREGUNTAS ? (x as Pregunta) : null);

// --- Guardada en el navegador -----------------------------------------------------------------------------

/** Una casa a medias se guarda una semana. */
export const VIDA_ALTA_MS = 7 * 24 * 60 * 60_000;
export const claveAlta = (corredorId: string) => `casa-nueva:${corredorId}`;
export const altaParaGuardar = (a: Alta, ahora = Date.now()): string => JSON.stringify({ t: ahora, ...a });

const texto = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);
const deLista = <T extends string>(v: unknown, permitidos: readonly T[]): T[] => (Array.isArray(v) ? permitidos.filter((p) => v.includes(p)) : []);

function casaValida(x: unknown): CasaEditable {
  const f = esObjeto(x) ? x : {};
  const url = texto(f.url_e24, 500);
  const codigo = texto(f.codigo, 40);
  return {
    ...comoFicha(f as CasaEditable),
    url_e24: url && esDeEncuentra24(url) ? url : null,
    codigo: codigo && /^[A-Z0-9][A-Z0-9-]*$/i.test(codigo) ? codigo : null,
    estado: (ESTADOS as readonly unknown[]).includes(f.estado) ? (f.estado as string) : null,
  };
}

function dudaValida(x: unknown): Duda | null {
  if (!esObjeto(x)) return null;
  if (x.campo === "zona") {
    const escrita = texto(x.escrita, 80);
    const opciones = Array.isArray(x.opciones) ? x.opciones.filter((o): o is string => typeof o === "string" && !!zonaPorNombre(o)).slice(0, 4) : [];
    return escrita ? { campo: "zona", escrita, opciones } : null;
  }
  if (x.campo === "numero") {
    const escrito = numeroLimpio(x.escrito);
    return escrito ? { campo: "numero", escrito } : null;
  }
  if (x.campo !== "precio") return null;
  const cifra = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
  const sugerencias = Array.isArray(x.sugerencias) ? x.sugerencias.filter(cifra).slice(0, 4) : [];
  const valor = cifra(x.valor) ? x.valor : null;
  return valor === null && !sugerencias.length ? null : { campo: "precio", valor, moneda: x.moneda === "CRC" ? "CRC" : "USD", sugerencias, motivo: texto(x.motivo, 300) ?? "¿Cuál es el precio?" };
}

/** Lo guardado con la forma esperada y sin vencer; null si no sirve (y se borra). */
export function altaGuardada(x: unknown, ahora = Date.now()): Alta | null {
  if (!esObjeto(x) || typeof x.t !== "number" || ahora - x.t > VIDA_ALTA_MS || x.t > ahora + 60_000) return null;
  const preguntas = Object.keys(PREGUNTAS) as Pregunta[];
  const duda = dudaValida(x.duda);
  return {
    casa: casaValida(x.casa),
    lineas: (Array.isArray(x.lineas) ? x.lineas : [])
      .filter((l): l is Linea => esObjeto(l) && (l.autor === "corredor" || l.autor === "asistente") && !!texto(l.texto, MAX_MENSAJE))
      .map((l) => ({ autor: l.autor, texto: l.texto.slice(0, MAX_MENSAJE) }))
      .slice(-MAX_LINEAS),
    pregunta: deLista([x.pregunta], preguntas)[0] ?? null,
    duda,
    preguntadas: deLista(x.preguntadas, preguntas),
    sueltos: Object.fromEntries(Object.entries(esObjeto(x.sueltos) ? x.sueltos : {}).filter(([k, v]) => bloqueDe(k) && !!texto(v, 300))) as Escrito,
    propios: deLista(x.propios, ["titulo", "descripcion"] as const),
    precioSeguro: typeof x.precioSeguro === "number" && x.precioSeguro > 0 ? x.precioSeguro : null,
  };
}
