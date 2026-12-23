import { NOMBRES_AMBIGUOS, sinTildes, zonaNombrada, zonaParecida, zonaPorNombre } from "../agenda/zonas";
import { MAXIMO_RENTA, MAXIMO_VENTA, MINIMO_RENTA, MINIMO_VENTA, PARTE_MINIMA_LISTA, montoAlto } from "../crm/cierre";
import { montoClaro } from "../crm/contable";
import { centavos, cifraAmbigua, leerCifra, monedaDe, type Moneda } from "../crm/dinero";
import type { FichaParcial } from "../datos/tipos";
import { numeroBanos, textoBanos } from "../formato";
import { ESTADOS, ETIQUETA_ESTADO, ETIQUETA_TIPO, leerPrecioCasa, leerPropiedad, type DatosPropiedad, type Validado } from "../panel/formularios";
import { limpiarTexto } from "../panel/texto-libre";
import { lugarDeZona } from "../sitio/ubicacion";
import { faltantes, fichaLimpia, tituloPorDefecto } from "./conversar";

// Los datos de una casa en el panel: en qué bloque va cada uno, qué medidas pide cada tipo, cómo se lee un precio escrito con
// palabras («450 mil») y qué le falta para poder ofrecerla. Reglas puras, sin React ni base: las usan las acciones
// (app/panel/propiedades/nueva/acciones.ts), los bloques del formulario y la ficha que se va llenando al contar la casa.
// Los límites y los motivos de cada dato son los de leerPropiedad (lib/panel/formularios.ts): aquí no se repiten.

export type Bloque = "tipo" | "precio" | "medidas" | "descripcion" | "otros";
export const BLOQUES: readonly Bloque[] = ["tipo", "precio", "medidas", "descripcion", "otros"];
export const NOMBRE_BLOQUE: Record<Bloque, string> = {
  tipo: "Qué es",
  precio: "Zona y precio",
  medidas: "Medidas",
  descripcion: "Descripción y comodidades",
  otros: "Código, estado y enlace",
};
export const esBloque = (v: unknown): v is Bloque => (BLOQUES as readonly unknown[]).includes(v);

/** Una casa guardada o a medio llenar. Sirven tal cual una fila de `propiedades` y la ficha de la conversación. */
export interface CasaEditable {
  id?: string;
  codigo?: string | null;
  titulo?: string | null;
  tipo?: string | null;
  operacion?: string | null;
  precio?: number | null;
  moneda?: string | null;
  provincia?: string | null;
  canton?: string | null;
  distrito?: string | null;
  zona?: string | null;
  habitaciones?: number | null;
  banos?: number | null;
  m2_construccion?: number | null;
  m2_terreno?: number | null;
  descripcion?: string | null;
  amenidades?: string[] | null;
  url_e24?: string | null;
  estado?: string | null;
}

export type CampoCasa = keyof DatosPropiedad;
/** Lo escrito en cada campo. Uno que falta no se mandó: no cuenta como cambio. */
export type Escrito = Partial<Record<CampoCasa, string>>;

export const CAMPOS_DEL_BLOQUE: Record<Bloque, readonly CampoCasa[]> = {
  tipo: ["operacion", "tipo"],
  precio: ["zona", "canton", "distrito", "provincia", "precio", "moneda"],
  medidas: ["habitaciones", "banos", "m2_construccion", "m2_terreno"],
  descripcion: ["titulo", "descripcion", "amenidades"],
  otros: ["codigo", "estado", "url_e24"],
};
/** En el orden en que se ven: así se elige el primer error. */
const CAMPOS: readonly CampoCasa[] = BLOQUES.flatMap((b) => CAMPOS_DEL_BLOQUE[b]);
export const bloqueDe = (campo: string): Bloque | null => BLOQUES.find((b) => (CAMPOS_DEL_BLOQUE[b] as readonly string[]).includes(campo)) ?? null;

const NUMERICOS: ReadonlySet<string> = new Set(["precio", "habitaciones", "banos", "m2_construccion", "m2_terreno"]);

/** "a, b y c". */
export const lista = (partes: string[]) => (partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : (partes[0] ?? ""));

/** 1250000.5 → "1.250.000,5": como se escribe aquí y como lo vuelve a leer el formulario. */
function conMiles(n: number): string {
  const [entero = "0", decimales] = String(centavos(n)).split(".");
  return `${entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}${decimales ? `,${decimales}` : ""}`;
}

/** Lo que se ve escrito en el campo de una casa ya guardada. */
export function textoDelCampo(campo: CampoCasa, casa: CasaEditable): string {
  const v = casa[campo];
  if (v === null || v === undefined || v === "") return "";
  if (Array.isArray(v)) return v.join("\n");
  return NUMERICOS.has(campo) ? conMiles(Number(v)) : String(v);
}

// --- Montos y medidas como se dicen ----------------------------------------------------------------

const VECES = { mil: 1_000, k: 1_000, millon: 1_000_000, millones: 1_000_000, mm: 1_000_000 } as const;
const aNumero = (t: string) => Number(t.replace(",", "."));

export interface MontoEscrito {
  /** Lo que queda para leer como cifra: "450 mil" → "450000". Lo que no es seguro queda igual y lo explica leerPrecioCasa. */
  cifra: string;
  /** La moneda que se escribió con la cifra ("₡95 millones"), si se escribió. */
  moneda: Moneda | null;
}

/**
 * «450 mil», «$1,2 millones», «1 millón 250 mil», «95 millones de colones al mes» → la cifra completa y su moneda. Solo lo que
 * tiene una lectura: «1.250 millones» (¿1,25 o 1.250?) y «450M» (¿miles o millones?) quedan como están y se preguntan.
 */
export function montoEscrito(escrito: string): MontoEscrito {
  const crudo = limpiarTexto(escrito).trim();
  const plano = sinTildes(crudo).replace(/\s+/g, " ");
  const moneda: Moneda | null = /[₡¢]|\bcrc\b|\bcolon(?:es)?\b/.test(plano) ? "CRC" : /\$|\busd\b|\bdolar(?:es)?\b/.test(plano) ? "USD" : null;
  const sinPalabras = plano
    .replace(/us\$|\busd\b|\bcrc\b|[$₡¢]/g, " ")
    .replace(/\b(?:de )?(?:dolar(?:es)?|colon(?:es)?)\b/g, " ")
    .replace(/\b(?:(?:al|por) mes|mensual(?:es)?)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const dicho = cifraDicha(sinPalabras, crudo);
  return { cifra: dicho === null ? (/[a-z]/.test(sinPalabras) ? crudo : sinPalabras) : String(centavos(dicho)), moneda };
}

function cifraDicha(t: string, crudo: string): number | null {
  if (/^medio millon$/.test(t)) return 500_000;
  const compuesto = /^(\d{1,4}) ?millon(?:es)?(?: (?:con |y )?(?:(\d{1,3}) ?mil|(medio)))$/.exec(t);
  if (compuesto) return Number(compuesto[1]) * 1_000_000 + (compuesto[3] ? 500_000 : Number(compuesto[2]) * 1_000);
  const simple = /^(\d{1,4}(?:[.,]\d{1,2})?) ?(mil|k|millon|millones|mm)$/.exec(t);
  if (simple) return aNumero(simple[1]!) * VECES[simple[2] as keyof typeof VECES];
  // "1.2M" es de millones; "450M" puede ser cualquiera de las dos cosas.
  const conM = /^(\d{1,4}[.,]\d{1,2}) ?m$/.exec(t);
  return conM && /M$/.test(crudo.replace(/[^\dA-Za-z.,]+$/g, "")) ? aNumero(conM[1]!) * 1_000_000 : null;
}

/** «220 m²», «4,2 hectáreas», «2½» → la cifra sola. Lo que no se entiende queda igual, y el motivo lo dice. */
export function medidaEscrita(campo: CampoCasa, escrito: string): string {
  const t = sinTildes(limpiarTexto(escrito)).replace(/\s+/g, " ").trim();
  if (campo === "banos" || campo === "habitaciones") {
    const solo = t.replace(/ ?(?:cuartos?|habitacion(?:es)?|dormitorios?|banos?)$/, "");
    const medio = /^(\d{1,2}) ?(?:½|1\/2|y medio)$/.exec(solo);
    return medio ? `${medio[1]},5` : solo;
  }
  const hectareas = /^(\d{1,5}(?:[.,]\d{1,2})?) ?(?:ha|has|hectareas?)$/.exec(t);
  if (hectareas && campo === "m2_terreno") return String(centavos(aNumero(hectareas[1]!) * 10_000));
  const solo = t.replace(/ ?(?:m2|m²|mts?2?|m|metros?(?: cuadrados)?)\.?$/, "");
  return cifraDicha(solo, solo)?.toString() ?? solo;
}

/** "www.encuentra24.com/…" → con https, que es como lo guarda la base. */
function enlaceCompleto(escrito: string): string {
  if (!escrito) return "";
  if (/^http:\/\//i.test(escrito)) return escrito.replace(/^http/i, "https");
  return /^(?:www\.)?encuentra24\.com(?:\/|$)/i.test(escrito) ? `https://${escrito}` : escrito;
}

/** Los dos campos de comodidades (los de tocar y «Otras») en una sola lista, sin repetir. */
export function juntarComodidades(tocadas: string[], otras: string): string[] {
  const vistas = new Set<string>();
  return [...tocadas, ...otras.split(/[\n,]/)]
    .map((a) => limpiarTexto(a).trim())
    .filter((a) => {
      const k = sinTildes(a);
      return k && !vistas.has(k) && !!vistas.add(k);
    });
}

type Formulario = Pick<FormData, "get" | "getAll" | "has">;

/** Lo que mandó el formulario, ya con el precio completo, las medidas sin unidades y las comodidades juntas. */
export function escritoEnFormulario(f: Formulario): Escrito {
  const e: Escrito = {};
  for (const k of CAMPOS) if (f.has(k)) e[k] = limpiarTexto(f.get(k)).trim();
  if (e.precio !== undefined) {
    const m = montoEscrito(e.precio);
    e.precio = m.cifra;
    if (m.moneda) e.moneda = m.moneda;
  }
  for (const k of CAMPOS_DEL_BLOQUE.medidas) if (e[k]) e[k] = medidaEscrita(k, e[k]);
  if (e.url_e24) e.url_e24 = enlaceCompleto(e.url_e24);
  if (f.has("amenidades") || f.has("comodidad")) e.amenidades = juntarComodidades(f.getAll("comodidad").map(String), e.amenidades ?? "").join("\n");
  return e;
}

/** La ficha de la conversación como si se hubiera escrito en el formulario: pasa por las mismas reglas. */
export function escritoDeLaFicha(casa: CasaEditable): Escrito {
  return Object.fromEntries(CAMPOS.map((k) => [k, textoDelCampo(k, casa)]));
}

// --- El precio ---------------------------------------------------------------------------------------

export type PrecioEscrito =
  | { tipo: "vacio" }
  | { tipo: "bien"; valor: number; moneda: Moneda; texto: string }
  | { tipo: "duda"; valor: number; moneda: Moneda; texto: string; motivo: string }
  | { tipo: "mal"; motivo: string; moneda: Moneda; sugerencias: number[] };

type Operacion = DatosPropiedad["operacion"];
const operacionDe = (v: unknown): Operacion | null => (v === "venta" || v === "alquiler" ? v : null);

/** Debajo de esto, un precio de venta se pregunta: casi siempre es una renta o le faltan ceros. */
export const VENTA_BAJA: Record<Moneda, number> = { USD: 20_000, CRC: 10_000_000 };

/** "$450.000" o "$2.800 al mes". */
export const precioEnTexto = (valor: number, moneda: string | null | undefined, operacion?: string | null): string =>
  `${montoClaro(valor, monedaDe(moneda))}${operacion === "alquiler" ? " al mes" : ""}`;

/** Una cifra que se puede guardar pero conviene confirmar («¿Seguro?»), con lo que se entendió. null si no hay duda. */
export function dudaDePrecio(valor: number, moneda: Moneda, operacion: Operacion | null, anterior?: { precio: number | null; moneda: string | null } | null): string | null {
  const comparable = anterior?.precio && monedaDe(anterior.moneda) === moneda ? Number(anterior.precio) : null;
  if (comparable !== null && valor < comparable * PARTE_MINIMA_LISTA) {
    return `Entendí ${precioEnTexto(valor, moneda, operacion)} y estaba en ${montoClaro(comparable, moneda)}: quizá falta un cero. ¿Seguro?`;
  }
  const alto = montoAlto(valor, moneda, { operacion, lista: anterior ?? null });
  if (alto) return `${alto} ¿Seguro?`;
  if (operacion === "venta" && comparable === null && valor < VENTA_BAJA[moneda]) {
    return `Entendí ${montoClaro(valor, moneda)} para una venta: parece un alquiler o le faltan ceros. ¿Seguro?`;
  }
  return null;
}

/** Lo que quizá se quiso escribir: la cifra en miles o en millones, si es un precio que se cree. */
function sugerencias(escrito: string, moneda: Moneda, operacion: Operacion | null): number[] {
  const t = sinTildes(escrito).replace(/[^\d.,a-z]/g, "");
  const m = /^(\d{1,4})(?:[.,](\d{1,3}))?(?:m|millon|millones|mil)?$/.exec(t);
  if (!m) return [];
  const [, entero, decimales] = m;
  const n = Number(`${entero}.${decimales ?? 0}`);
  const minimo = (operacion === "alquiler" ? MINIMO_RENTA : MINIMO_VENTA)[moneda] * 10;
  const maximo = (operacion === "alquiler" ? MAXIMO_RENTA : MAXIMO_VENTA)[moneda];
  const candidatos = [n * 1_000, n * 1_000_000, ...(decimales?.length === 3 ? [Number(`${entero}${decimales}`), Number(`${entero}${decimales}`) * 1_000_000] : [])];
  return [...new Set(candidatos.map(centavos))].filter((v) => v >= minimo && v <= maximo).sort((a, b) => a - b);
}

/** Por qué ese precio no se guarda. Si se le ofrece lo que quizá quiso escribir, no hace falta explicarle cómo escribirlo. */
function porQueNo(escrito: string, motivo: string, operacion: Operacion | null, hay: number[]): string {
  if (!hay.length) return motivo;
  const dicho = `«${escrito.trim()}»`;
  if (cifraAmbigua(escrito)) return `${dicho} se puede leer de varias formas: escribe el precio completo.`;
  return `${dicho} es muy poco${operacion ? ` para ${operacion === "alquiler" ? "un alquiler" : "una venta"}` : ""}: escribe el precio completo.`;
}

/**
 * Lo que se va a guardar mientras se escribe el precio: la cifra completa, la duda si es rara o el motivo si no se entiende (con lo que
 * quizá quiso escribir, para tocarlo). Sin saber todavía si es venta o alquiler, solo se rechaza lo que no sirve para ninguna.
 */
export function precioEscrito(escrito: string, moneda: string | null | undefined, operacion: string | null | undefined, anterior?: { precio: number | null; moneda: string | null } | null): PrecioEscrito {
  const op = operacionDe(operacion);
  const m = montoEscrito(escrito);
  const laMoneda = m.moneda ?? monedaDe(moneda);
  const leido = leerPrecioCasa(m.cifra, laMoneda, op ?? "alquiler");
  if (!leido.ok) {
    const quizas = sugerencias(m.cifra, laMoneda, op);
    return { tipo: "mal", motivo: porQueNo(escrito, leido.motivo, op, quizas), moneda: laMoneda, sugerencias: quizas };
  }
  if (leido.valor === null) return { tipo: "vacio" };
  const base = { valor: leido.valor, moneda: laMoneda, texto: precioEnTexto(leido.valor, laMoneda, op) };
  const duda = dudaDePrecio(leido.valor, laMoneda, op, anterior);
  return duda ? { tipo: "duda", ...base, motivo: duda } : { tipo: "bien", ...base };
}

/** "$2.404 por m²": lo primero que compara un corredor. En lotes y fincas, sobre el terreno. */
export function precioPorMetro(c: CasaEditable): string | null {
  const metros = Number(c.tipo === "lote" || c.tipo === "finca" ? c.m2_terreno : c.m2_construccion);
  const precio = Number(c.precio);
  if (!(metros > 0) || !(precio > 0)) return null;
  const cada = precio / metros;
  return `${montoClaro(cada >= 100 ? Math.round(cada) : centavos(cada), monedaDe(c.moneda))} por m²${c.operacion === "alquiler" ? " al mes" : ""}`;
}

// --- Medidas y comodidades según el tipo -------------------------------------------------------------

export type Medida = "habitaciones" | "banos" | "m2_construccion" | "m2_terreno";
export const NOMBRE_MEDIDA: Record<Medida, string> = { habitaciones: "Cuartos", banos: "Baños", m2_construccion: "Construcción", m2_terreno: "Terreno" };
const MEDIDAS: Record<string, readonly Medida[]> = {
  casa: ["habitaciones", "banos", "m2_construccion", "m2_terreno"],
  apartamento: ["habitaciones", "banos", "m2_construccion"],
  lote: ["m2_terreno"],
  local: ["m2_construccion", "banos"],
  oficina: ["m2_construccion", "banos"],
  finca: ["m2_terreno", "m2_construccion", "habitaciones", "banos"],
};

/** Lo que se pregunta según el tipo: un lote no lleva cuartos. Sin tipo todavía, como una casa. */
export const medidasDe = (tipo: string | null | undefined): readonly Medida[] => MEDIDAS[tipo ?? ""] ?? MEDIDAS.casa!;

/** Las que se muestran al editar: las de su tipo y las que ya tienen algo guardado (que no quede un dato escondido). */
export const medidasALaVista = (tipo: string | null | undefined, casa: CasaEditable): Medida[] => [
  ...medidasDe(tipo),
  ...MEDIDAS.casa!.filter((m) => !medidasDe(tipo).includes(m) && casa[m] !== null && casa[m] !== undefined),
];

/** Las que ese tipo no puede tener: al cambiar una casa a lote se quitan (y se dice cuáles). */
const NO_LLEVA: Record<string, readonly Medida[]> = { lote: ["habitaciones", "banos", "m2_construccion"], local: ["habitaciones"], oficina: ["habitaciones"] };
export const medidasQueSobran = (tipo: string | null | undefined, casa: CasaEditable): Medida[] =>
  (NO_LLEVA[tipo ?? ""] ?? []).filter((m) => casa[m] !== null && casa[m] !== undefined);

/** La ficha sin lo que su tipo no lleva (un lote con 3 cuartos no se guarda así). */
export function sinSobrantes<T extends CasaEditable>(casa: T): T {
  const sobran = medidasQueSobran(casa.tipo, casa);
  return sobran.length ? { ...casa, ...Object.fromEntries(sobran.map((m) => [m, null])) } : casa;
}

const DE_VIVIENDA = ["piscina", "jardín", "terraza", "balcón", "vista", "cuarto de servicio", "cocina equipada", "línea blanca", "amueblado", "aire acondicionado", "bodega", "cochera techada", "seguridad 24/7", "acepta mascotas"];
const COMODIDADES: Record<string, readonly string[]> = {
  casa: DE_VIVIENDA,
  apartamento: [...DE_VIVIENDA.filter((c) => c !== "jardín"), "gimnasio", "ascensor"],
  lote: ["agua y luz", "acceso controlado", "calle pública", "terreno plano", "vista", "plano catastrado", "cableado subterráneo"],
  finca: ["agua y luz", "naciente", "potrero", "bosque", "casa", "calle pública", "vista", "plano catastrado"],
  local: ["vitrina a la calle", "bodega", "parqueo para clientes", "aire acondicionado", "seguridad 24/7", "planta eléctrica"],
  oficina: ["aire acondicionado", "sala de reuniones", "recepción", "parqueo para clientes", "seguridad 24/7", "planta eléctrica", "cocineta"],
};
/** Las más comunes de su tipo, para tocarlas; lo demás se escribe en «Otras». */
export const comodidadesDe = (tipo: string | null | undefined): readonly string[] => COMODIDADES[tipo ?? ""] ?? DE_VIVIENDA;

/** Las que ya tiene la casa, repartidas entre las de tocar y las escritas. */
export function repartirComodidades(tipo: string | null | undefined, amenidades: string[] | null | undefined): { tocadas: string[]; otras: string[] } {
  const comunes = new Map(comodidadesDe(tipo).map((c) => [sinTildes(c), c]));
  const tocadas: string[] = [];
  const otras: string[] = [];
  for (const a of amenidades ?? []) {
    const comun = comunes.get(sinTildes(a.trim()));
    if (comun) tocadas.push(comun);
    else otras.push(a);
  }
  return { tocadas, otras };
}

// --- Qué tiene y qué le falta ------------------------------------------------------------------------

export type Esencial = "operacion" | "tipo" | "zona" | "precio";
const NOMBRE_ESENCIAL: Record<Esencial, string> = { operacion: "si es venta o alquiler", tipo: "qué es", zona: "la zona", precio: "el precio" };

/** La casa con la forma de la ficha de la conversación (y con todo lo que no sirva, vacío). */
export const comoFicha = (c: CasaEditable): FichaParcial => fichaLimpia(c);

/** Sin estos cuatro datos la asistente no puede ofrecerla: se guarda pausada. */
export const esencialesQueFaltan = (c: CasaEditable): Esencial[] => faltantes(comoFicha(c));

/** "la zona y el precio". */
export const enPalabras = (faltan: readonly Esencial[]): string => lista(faltan.map((f) => NOMBRE_ESENCIAL[f]));

/** "Casa en Escazú": el título que se pone solo si no se escribió uno. */
export const tituloSolo = (c: CasaEditable): string => tituloPorDefecto(comoFicha(c));

const metros = (n: number) => `${conMiles(n)} m²`;
/** "3 cuartos", "2½ baños", "220 m² de construcción". */
export function fraseDeMedida(m: Medida, n: number): string {
  if (m === "habitaciones") return `${n} ${n === 1 ? "cuarto" : "cuartos"}`;
  if (m === "banos") return textoBanos(n);
  return `${metros(n)} de ${m === "m2_terreno" ? "terreno" : "construcción"}`;
}
const conValor = (c: CasaEditable, m: Medida): number | null => (c[m] === null || c[m] === undefined ? null : Number(c[m]));

/** "Lindora, Santa Ana, San José", sin repetir nombres. */
export function lugarEnTexto(c: CasaEditable): string | null {
  const vistos = new Set<string>();
  const partes = [c.zona, c.distrito, c.canton, c.provincia].filter((p): p is string => {
    const k = sinTildes(p ?? "");
    return !!k && !vistos.has(k) && !!vistos.add(k);
  });
  return partes.length ? partes.join(", ") : null;
}

export interface DatoCasa {
  clave: Esencial | Medida | "descripcion";
  nombre: string;
  /** null: todavía falta. */
  texto: string | null;
  esencial: boolean;
  bloque: Bloque;
}

/** Los datos que cuentan para «Llevas 5 de 9»: los cuatro esenciales, las medidas de su tipo y la descripción. */
export function datosDeLaCasa(c: CasaEditable): DatoCasa[] {
  const precio = c.precio ? Number(c.precio) : null;
  return [
    { clave: "operacion", nombre: "Venta o alquiler", texto: c.operacion === "venta" ? "En venta" : c.operacion === "alquiler" ? "En alquiler" : null, esencial: true, bloque: "tipo" },
    { clave: "tipo", nombre: "Qué es", texto: ETIQUETA_TIPO[c.tipo as DatosPropiedad["tipo"]] ?? null, esencial: true, bloque: "tipo" },
    { clave: "zona", nombre: "Zona", texto: lugarEnTexto(c), esencial: true, bloque: "precio" },
    { clave: "precio", nombre: c.operacion === "alquiler" ? "Renta" : "Precio", texto: precio === null ? null : precioEnTexto(precio, c.moneda, c.operacion), esencial: true, bloque: "precio" },
    ...medidasDe(c.tipo).map((m): DatoCasa => {
      const n = conValor(c, m);
      return { clave: m, nombre: NOMBRE_MEDIDA[m], texto: n === null ? null : m === "habitaciones" ? String(n) : m === "banos" ? numeroBanos(n) : metros(n), esencial: false, bloque: "medidas" };
    }),
    { clave: "descripcion", nombre: "Descripción", texto: c.descripcion?.trim() || null, esencial: false, bloque: "descripcion" },
  ];
}

export function progresoDe(c: CasaEditable): { van: number; total: number } {
  const datos = datosDeLaCasa(c);
  return { van: datos.filter((d) => d.texto !== null).length, total: datos.length };
}

const nombreEstado = (e: DatosPropiedad["estado"]) => (e === "activa" ? "Disponible" : ETIQUETA_ESTADO[e]);
const COMO_VA: Record<Operacion, string> = { venta: "en venta", alquiler: "en alquiler" };

/** Un renglón con lo que ya tiene cada bloque, para verlo sin abrirlo. Vacío si no tiene nada. */
export function resumenBloque(bloque: Bloque, c: CasaEditable): string {
  const op = operacionDe(c.operacion);
  switch (bloque) {
    case "tipo": {
      const tipo = ETIQUETA_TIPO[c.tipo as DatosPropiedad["tipo"]];
      const frase = [tipo, op && COMO_VA[op]].filter(Boolean).join(" ");
      return frase.charAt(0).toUpperCase() + frase.slice(1);
    }
    case "precio":
      return [c.zona ?? c.canton, c.precio ? precioEnTexto(Number(c.precio), c.moneda, op) : null].filter(Boolean).join(" · ");
    case "medidas":
      return medidasALaVista(c.tipo, c)
        .map((m) => {
          const n = conValor(c, m);
          return n === null ? null : fraseDeMedida(m, n);
        })
        .filter(Boolean)
        .join(" · ");
    case "descripcion": {
      const n = c.amenidades?.length ?? 0;
      return [c.titulo, c.descripcion?.trim() ? "Con descripción" : null, n ? `${n} ${n === 1 ? "comodidad" : "comodidades"}` : null].filter(Boolean).join(" · ");
    }
    case "otros":
      return [c.codigo, c.estado && nombreEstado(c.estado as DatosPropiedad["estado"]), c.url_e24 ? "Con enlace" : null].filter(Boolean).join(" · ");
  }
}

// --- Leer lo que se manda a guardar ------------------------------------------------------------------

const BASE: Record<CampoCasa, string> = {
  codigo: "P-001",
  titulo: "Casa",
  tipo: "casa",
  operacion: "venta",
  precio: "",
  moneda: "USD",
  provincia: "",
  canton: "",
  distrito: "",
  zona: "",
  habitaciones: "",
  banos: "",
  m2_construccion: "",
  m2_terreno: "",
  descripcion: "",
  amenidades: "",
  url_e24: "",
  estado: "activa",
};
const PIDE: Partial<Record<CampoCasa, string>> = {
  operacion: "Elige si es venta o alquiler.",
  tipo: "Elige qué es: casa, apartamento, lote…",
  estado: "Elige el estado.",
};

const leerCon = (e: Escrito) => leerPropiedad({ get: (k) => e[k as CampoCasa] ?? BASE[k as CampoCasa] ?? null });

/** UN campo con las mismas reglas de siempre: los demás van con un valor bueno para que no estorben. */
function leerUno(campo: CampoCasa, e: Escrito): Validado<DatosPropiedad> {
  // Un campo de elegir sin nada elegido no vale su valor de siempre: se pide.
  if (PIDE[campo] && !e[campo]) return { ok: false, motivo: PIDE[campo] };
  if (campo === "precio") {
    const p = precioEscrito(e.precio ?? "", e.moneda, e.operacion);
    if (p.tipo === "mal") return { ok: false, motivo: p.motivo };
  }
  const r = leerCon(campo === "precio" ? { precio: e.precio, moneda: e.moneda || "USD", operacion: operacionDe(e.operacion) ?? "alquiler" } : { [campo]: e[campo] });
  return r.ok ? r : { ok: false, motivo: PIDE[campo] ?? r.motivo };
}
function motivoDe(campo: CampoCasa, e: Escrito): string | null {
  const r = leerUno(campo, e);
  return r.ok ? null : r.motivo;
}

export const SI_ES_EL_PRECIO = "Sí, es el precio";

export type NoSeGuarda = { ok: false; motivo: string; campo: CampoCasa; seguir?: string };

/** ¿Es una zona de la lista, o la nombra («Condominio en Lindora»)? Con eso se calculan los traslados y se buscan clientes. */
export const enLaLista = (zona: string): boolean => !!zonaNombrada(zona) && !NOMBRES_AMBIGUOS[sinTildes(zona)];

/** Las que quizá quiso decir con una zona que no está en la lista: la que se escribe casi igual, o las que comparten ese nombre. */
export function zonasQueQuizas(zona: string): string[] {
  if (enLaLista(zona)) return [];
  const parecida = zonaParecida(zona);
  return NOMBRES_AMBIGUOS[sinTildes(zona)] ?? (parecida ? [parecida] : []);
}

/** Con solo la zona se sabe el cantón y la provincia; si se escribieron, se respetan. */
export function conLugar<T extends CasaEditable>(d: T): T {
  if (!d.zona || d.canton || d.provincia || d.distrito) return d;
  return { ...d, ...lugarDeZona(d.zona, { provincia: null, canton: null, distrito: null }) };
}

/**
 * Lo que se lleva escrito, dato por dato: los que ya se pueden guardar van en `casa` y los que todavía no (un precio a medio escribir) quedan
 * en `sueltos` tal como se escribieron. Con esto la ficha se va llenando mientras se escribe y nada se pierde al volver.
 */
export function leerSuelto(e: Escrito): { casa: CasaEditable; sueltos: Escrito } {
  const casa: Record<string, unknown> = {};
  const sueltos: Escrito = {};
  for (const campo of CAMPOS) {
    const v = e[campo];
    const r = v ? leerUno(campo, e) : null;
    if (r?.ok) casa[campo] = r.valor[campo];
    else {
      casa[campo] = campo === "amenidades" ? [] : null;
      if (v) sueltos[campo] = v;
    }
  }
  return { casa: conLugar(casa as CasaEditable), sueltos };
}

export type CasaLeida =
  | {
      ok: true;
      valor: DatosPropiedad;
      faltan: Esencial[];
      /** El precio se entiende pero es raro: hay que preguntar antes de guardarla. */
      duda: string | null;
    }
  | NoSeGuarda;

/**
 * Una casa nueva, del formulario o de la conversación. Con venta o alquiler, qué es, zona y precio queda en oferta; con menos se guarda
 * pausada (`faltan` dice qué le falta). El título y el código se ponen solos si no se escribieron.
 */
export function leerCasaNueva(e: Escrito, opciones: { codigo: string }): CasaLeida {
  // Lo que ese tipo no lleva no se guarda aunque haya quedado escrito al cambiar de tipo.
  const sobran = new Set<string>(NO_LLEVA[e.tipo ?? ""] ?? []);
  const limpio: Escrito = Object.fromEntries(Object.entries(e).filter(([k]) => !sobran.has(k)));
  const completo: Escrito = { ...limpio, estado: limpio.estado || "activa", codigo: limpio.codigo || opciones.codigo, titulo: limpio.titulo || BASE.titulo };
  for (const campo of CAMPOS) {
    const motivo = motivoDe(campo, completo);
    if (motivo) return { ok: false, motivo, campo };
  }
  const r = leerCon(completo);
  if (!r.ok) return { ok: false, motivo: r.motivo, campo: "titulo" };
  const conSuLugar = conLugar(r.valor);
  const valor = limpio.titulo ? conSuLugar : { ...conSuLugar, titulo: tituloSolo({ ...conSuLugar, titulo: null }) };
  const faltan = esencialesQueFaltan(valor);
  return {
    ok: true,
    valor: { ...valor, estado: valor.estado === "activa" && faltan.length ? "inactiva" : valor.estado },
    faltan,
    duda: valor.precio === null ? null : dudaDePrecio(valor.precio, valor.moneda, valor.operacion),
  };
}

/** La que ya tiene y parece ser la misma: con el mismo enlace, o igual en venta o alquiler, tipo, zona y precio. */
export function casaRepetida<T extends CasaEditable>(nueva: CasaEditable, tuyas: readonly T[]): { casa: T; por: "enlace" | "datos" } | null {
  const enlace = (u: string | null | undefined) => (u ?? "").replace(/[?#].*$/, "").replace(/\/+$/, "").replace(/^https:\/\/www\./, "https://");
  const huella = (c: CasaEditable) => [c.operacion, c.tipo, sinTildes(c.zona ?? ""), Number(c.precio), monedaDe(c.moneda)].join("|");
  const conEnlace = enlace(nueva.url_e24) ? tuyas.find((c) => enlace(c.url_e24) === enlace(nueva.url_e24)) : undefined;
  if (conEnlace) return { casa: conEnlace, por: "enlace" };
  const igual = nueva.precio && nueva.zona ? tuyas.find((c) => huella(c) === huella(nueva)) : undefined;
  return igual ? { casa: igual, por: "datos" } : null;
}

const mismoConjunto = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.some((y) => sinTildes(x) === sinTildes(y)));

/** ¿Es lo mismo que ya tenía? Un dato viejo que hoy no pasaría las reglas no estorba si nadie lo tocó. */
function esIgual(campo: CampoCasa, escrito: string, casa: CasaEditable): boolean {
  if (campo === "amenidades") return mismoConjunto(escrito.split("\n").filter(Boolean), casa.amenidades ?? []);
  const antes = textoDelCampo(campo, casa);
  if (NUMERICOS.has(campo)) return escrito === antes || (antes !== "" && leerCifra(escrito) === Number(casa[campo]) && !cifraAmbigua(escrito));
  return escrito === limpiarTexto(antes).trim();
}

export type BloqueLeido =
  | {
      ok: true;
      /** Solo las columnas que cambian. */
      cambios: Partial<DatosPropiedad>;
      /** Algo más que conviene decir ("Quité los cuartos: un lote no los lleva"). */
      nota: string | null;
    }
  | NoSeGuarda;

const UN_TIPO: Partial<Record<DatosPropiedad["tipo"], string>> = { lote: "un lote", local: "un local", oficina: "una oficina" };
const QUE_SE_QUITA: Record<Medida, string> = { habitaciones: "los cuartos", banos: "los baños", m2_construccion: "la construcción", m2_terreno: "el terreno" };

/** Los cambios de un bloque de una casa que ya existe. `seguro`: la persona ya leyó la duda y dijo que sí. */
export function leerBloque(bloque: Bloque, e: Escrito, casa: CasaEditable, seguro = false): BloqueLeido {
  const mandados = CAMPOS_DEL_BLOQUE[bloque].filter((k) => e[k] !== undefined);
  const nuevos = mandados.filter((k) => !esIgual(k, e[k]!, casa));
  if (nuevos.length === 0) return { ok: true, cambios: {}, nota: null };
  const operacion = operacionDe(e.operacion ?? casa.operacion);
  // Lo que no se tocó va como está; lo guardado que hoy no pasaría las reglas no se vuelve a revisar.
  const conContexto: Escrito = {
    ...Object.fromEntries(nuevos.map((k) => [k, e[k]])),
    moneda: e.moneda ?? (monedaDe(casa.moneda) as string),
    operacion: operacion ?? "venta",
  };
  if (nuevos.includes("titulo") && !e.titulo) conContexto.titulo = tituloSolo({ ...casa, titulo: null });
  const cambiaPrecio = nuevos.includes("precio") || nuevos.includes("moneda");
  if (cambiaPrecio) conContexto.precio = e.precio ?? textoDelCampo("precio", casa);
  for (const campo of CAMPOS_DEL_BLOQUE[bloque]) {
    if (!nuevos.includes(campo) && !(campo === "precio" && cambiaPrecio)) continue;
    const motivo = motivoDe(campo, conContexto);
    if (motivo) return { ok: false, motivo, campo };
  }
  const r = leerCon({ ...conContexto, ...(bloque === "precio" ? { zona: e.zona ?? casa.zona ?? "", canton: e.canton ?? casa.canton ?? "", distrito: e.distrito ?? casa.distrito ?? "" } : {}) });
  if (!r.ok) return { ok: false, motivo: r.motivo, campo: nuevos[0]! };

  const columnas = new Set<CampoCasa>(nuevos);
  let valor = r.valor;
  const notas: string[] = [];
  if (nuevos.includes("zona") || nuevos.includes("canton") || nuevos.includes("distrito")) {
    columnas.add("zona");
    // Solo se dijo la zona: el cantón y la provincia de antes ya no son. Los de la zona, si se conoce; si no, vacíos.
    if (e.canton === undefined && e.distrito === undefined && e.provincia === undefined) {
      const antes = { provincia: casa.provincia ?? null, canton: casa.canton ?? null, distrito: casa.distrito ?? null };
      valor = { ...valor, ...(valor.zona && zonaPorNombre(valor.zona) ? lugarDeZona(valor.zona, antes) : { provincia: null, canton: null, distrito: null }) };
      for (const k of ["provincia", "canton", "distrito"] as const) columnas.add(k);
    }
  }
  const cambios: Partial<DatosPropiedad> = Object.fromEntries([...columnas].map((k) => [k, valor[k]]));

  if (nuevos.includes("tipo")) {
    const sobran = medidasQueSobran(valor.tipo, casa);
    for (const m of sobran) cambios[m] = null;
    if (sobran.length) notas.push(`Quité ${lista(sobran.map((m) => QUE_SE_QUITA[m]))}: ${UN_TIPO[valor.tipo] ?? "este tipo"} no ${sobran.length > 1 || sobran[0] !== "m2_construccion" ? "los" : "la"} lleva.`);
  }
  // El título que se puso solo ("Casa en Escazú") sigue a la zona y al tipo; uno escrito por la persona no se toca.
  if ((nuevos.includes("tipo") || columnas.has("zona")) && casa.titulo && casa.titulo === tituloSolo({ ...casa, titulo: null })) {
    const titulo = tituloSolo({ ...casa, ...cambios, titulo: null });
    if (titulo !== casa.titulo) {
      cambios.titulo = titulo;
      notas.push(`El título ahora dice «${titulo}».`);
    }
  }

  if (!seguro) {
    const duda = dudaDelBloque(nuevos, { ...casa, ...cambios }, casa);
    if (duda) return { ok: false, ...duda };
  }
  return { ok: true, cambios, nota: notas.join(" ") || null };
}

/** Lo que se puede guardar pero conviene confirmar antes. */
function dudaDelBloque(nuevos: readonly CampoCasa[], ahora: CasaEditable, antes: CasaEditable): Omit<NoSeGuarda, "ok"> | null {
  const op = operacionDe(ahora.operacion);
  const precio = ahora.precio ? Number(ahora.precio) : null;
  if ((nuevos.includes("precio") || nuevos.includes("moneda")) && precio !== null) {
    const anterior = antes.precio ? { precio: Number(antes.precio), moneda: antes.moneda ?? null } : null;
    const motivo = dudaDePrecio(precio, monedaDe(ahora.moneda), op, anterior);
    if (motivo) return { motivo, campo: "precio", seguir: SI_ES_EL_PRECIO };
  }
  if (nuevos.includes("precio") && precio === null && antes.precio && ahora.estado === "activa") {
    return { motivo: "Está en oferta: sin precio, a los clientes se les dice que lo confirmas tú.", campo: "precio", seguir: "Dejarla sin precio" };
  }
  if (nuevos.includes("operacion") && precio !== null) {
    const leido = leerPrecioCasa(String(precio).replace(".", ","), monedaDe(ahora.moneda), op ?? "venta");
    if (!leido.ok || dudaDePrecio(precio, monedaDe(ahora.moneda), op)) {
      return { motivo: `El precio quedaría en ${precioEnTexto(precio, ahora.moneda, op)}${op === "venta" ? " para una venta" : ""}: cámbialo después.`, campo: "operacion", seguir: "Cambiarla y arreglar el precio" };
    }
  }
  if (nuevos.includes("estado") && ahora.estado === "activa") {
    const faltan = esencialesQueFaltan(ahora);
    if (faltan.length) return { motivo: `Le falta ${enPalabras(faltan)}: a los clientes se les dice que lo confirmas tú.`, campo: "estado", seguir: "Ofrecerla así" };
  }
  return null;
}

/** Lo que hay que volver a mandar para dejar la casa como estaba, también lo que cambió de rebote (las medidas al pasar a lote). */
export function deshacerBloque(bloque: Bloque, cambios: Partial<DatosPropiedad>, casa: CasaEditable): Record<string, string> {
  const campos = Object.keys(cambios).filter((k): k is CampoCasa => k in BASE);
  return { bloque, vuelta: "si", ...Object.fromEntries(campos.map((k) => [k, textoDelCampo(k, casa)])) };
}

/** Deshacer: todo lo que vino se pone como estaba, sea del bloque que sea, sin preguntas ni cambios de rebote. */
export function leerVuelta(e: Escrito, casa: CasaEditable): BloqueLeido {
  const campos = CAMPOS.filter((k) => e[k] !== undefined && !esIgual(k, e[k]!, casa));
  if (campos.length === 0) return { ok: true, cambios: {}, nota: null };
  const r = leerCon({ moneda: monedaDe(casa.moneda), operacion: operacionDe(casa.operacion) ?? "venta", ...Object.fromEntries(campos.map((k) => [k, e[k]])) });
  return r.ok ? { ok: true, cambios: Object.fromEntries(campos.map((k) => [k, r.valor[k]])), nota: null } : { ok: false, motivo: r.motivo, campo: campos[0]! };
}

/** Lo que se dice al guardar: el dato que cambió si es uno solo ("Precio: $430.000."), o «Guardado.». */
export function avisoDeCambios(cambios: Partial<DatosPropiedad>, casa: CasaEditable, nota: string | null): string {
  const ahora = { ...casa, ...cambios };
  const tocado = (...k: CampoCasa[]) => Object.keys(cambios).length > 0 && Object.keys(cambios).every((c) => (k as string[]).includes(c));
  const frase = tocado("precio", "moneda")
    ? ahora.precio
      ? `${ahora.operacion === "alquiler" ? "Renta" : "Precio"}: ${precioEnTexto(Number(ahora.precio), ahora.moneda, ahora.operacion)}.`
      : "Quedó sin precio."
    : tocado("zona", "canton", "distrito", "provincia", "titulo") && ahora.zona
      ? `Zona: ${ahora.zona}.`
      : tocado("estado")
        ? `Quedó como ${nombreEstado(ahora.estado as DatosPropiedad["estado"]).toLowerCase()}.`
        : "Guardado.";
  return nota ? `${frase} ${nota}` : frase;
}

/** Los estados que se pueden elegir, con su nombre: una venta no queda «Alquilada» ni un alquiler «Vendida». */
export function estadosPara(operacion: string | null | undefined, actual?: string | null): { valor: string; nombre: string }[] {
  const noVa = operacion === "venta" ? "alquilada" : operacion === "alquiler" ? "vendida" : null;
  return ESTADOS.filter((e) => e !== noVa || e === actual).map((e) => ({ valor: e, nombre: nombreEstado(e) }));
}
