import { montoExacto, monedaDe } from "../crm/dinero";
import { mesLocal } from "../crm/ganado";
import { precio as escribirPrecio } from "../formato";
import { accionesDueno, diasQuieto, enlaceParaDueno, esEtapaDueno, ETAPAS_DUENO, medidorConfianza, nombreEtapa, type AccionDueno, type EtapaDueno } from "./duenos";
import { miles } from "./formato-panel";

// La lista de Dueños directos (app/panel/duenos): qué parte se mira, qué dice cada fila y qué sigue con cada dueño. Puro y sin nada
// del servidor: también corre en el navegador.

/** Un dueño como lo ve la pantalla: ya resuelto y solo con lo que se muestra. */
export interface DuenoVista {
  id: string;
  url: string;
  titulo: string | null;
  /** "San Rafael de Escazú". */
  lugar: string | null;
  /** Los nombres de zona con que se encuentra: el suyo, su cantón y los que piden los clientes y lo abarcan. */
  zonas: string[];
  operacion: "venta" | "alquiler";
  precio: number | null;
  moneda: string | null;
  cuartos: number | null;
  m2: number | null;
  puntaje: number | null;
  /** Falso en un descartado que se marcó como corredor. */
  esDueno: boolean;
  razones: { aFavor: string[]; enContra: string[] };
  fotos: string[];
  estado: EtapaDueno | "descartado";
  estadoAt: string;
  creadoAt: string;
  /** Hasta dónde llegó un descartado; null si no se sabe. */
  caida: EtapaDueno | null;
  propiedadId: string | null;
  casa: { id: string; titulo: string; estado: string } | null;
  telefono: string | null;
  nombre: string | null;
  notas: string | null;
  /** El texto de WhatsApp que toca en su etapa. */
  mensaje: string;
  /** Clientes suyos que buscan ahí, con lo que buscan en una línea. */
  buscan: { id: string; nombre: string | null; busca: string }[];
}

// --- Qué parte de la lista se mira -----------------------------------------------------------------------------

/** Además de las seis etapas, lo que abren las cifras. Van en la dirección: `?etapa=conversando`. */
export const GRUPOS_DUENOS = {
  todos: "Todos",
  mes: "Encontrados este mes",
  abiertos: "Los que no han firmado",
  conversando: "Conversando",
  firmadas: "Firmadas y publicadas",
  cayeron: "Se cayeron",
  descartado: "Descartados",
} as const;
export type GrupoDuenos = keyof typeof GRUPOS_DUENOS;
export type ListaDuenos = EtapaDueno | GrupoDuenos;

const ABIERTOS: readonly string[] = ["nuevo", "contactado", "respondio", "visitada"];
const CONVERSANDO: readonly string[] = ["contactado", "respondio", "visitada"];
const FIRMADOS: readonly string[] = ["captado", "publicada"];

/** Lo que pide la dirección; si no dice nada o no se entiende, todos. */
export function listaPedida(pedida: string | null | undefined): ListaDuenos {
  if (esEtapaDueno(pedida)) return pedida;
  return pedida && Object.hasOwn(GRUPOS_DUENOS, pedida) ? (pedida as GrupoDuenos) : "todos";
}

export const nombreLista = (lista: ListaDuenos): string => (esEtapaDueno(lista) ? nombreEtapa(lista) : GRUPOS_DUENOS[lista]);

type ParaLista = Pick<DuenoVista, "estado" | "esDueno" | "creadoAt">;

/** Los de esa parte, con las mismas reglas que las cifras de arriba (`cifrasDuenos`): el número y la lista que abre siempre coinciden. */
export function enLaLista<T extends ParaLista>(duenos: readonly T[], lista: ListaDuenos, ahora: number, zona = "America/Costa_Rica"): T[] {
  const mes = lista === "mes" ? mesLocal(new Date(ahora).toISOString(), zona) : null;
  return duenos.filter((d) => {
    switch (lista) {
      case "todos":
        return d.estado !== "descartado";
      case "mes":
        return d.esDueno && mesLocal(d.creadoAt, zona) === mes;
      case "abiertos":
        return ABIERTOS.includes(d.estado);
      case "conversando":
        return CONVERSANDO.includes(d.estado);
      case "firmadas":
        return FIRMADOS.includes(d.estado);
      case "cayeron":
        return d.estado === "descartado" && d.esDueno;
      default:
        return d.estado === lista;
    }
  });
}

/**
 * De quiénes salen las opciones de los filtros: los mismos en todas las etapas, para que lo elegido siga puesto al pasar de una a otra, y los
 * descartados solo donde se ven. Si no, «Todos» ofrece una zona en la que no hay nadie.
 */
export function paraFiltrar<T extends ParaLista>(duenos: readonly T[], visibles: readonly T[]): T[] {
  const conDescartados = visibles.some((d) => d.estado === "descartado");
  return duenos.filter((d) => conDescartados || d.estado !== "descartado");
}

/** Donde se espera algo del dueño, primero el que más lleva en su etapa; en lo demás, lo último que se movió. */
export const ordenDeLista = (lista: ListaDuenos): "asc" | "desc" => (CONVERSANDO.includes(lista) || lista === "conversando" || lista === "captado" ? "asc" : "desc");

// --- Lo que dice cada uno ----------------------------------------------------------------------------------------

export const SIN_TITULO = "Casa sin título";

type ConNombre = Pick<DuenoVista, "nombre" | "titulo" | "esDueno">;
const suCasa = (d: ConNombre) => `«${(d.titulo?.trim() || SIN_TITULO).slice(0, 60).trimEnd()}»`;

/** "a Ana Mora"; sin nombre, "al dueño de «Casa en Escazú»": cada botón dice de quién es aunque haya cincuenta iguales. */
export const aQuien = (d: ConNombre): string => (d.nombre?.trim() ? `a ${d.nombre.trim()}` : d.esDueno ? `al dueño de ${suCasa(d)}` : `a quien publicó ${suCasa(d)}`);
export const deQuien = (d: ConNombre): string => (d.nombre?.trim() ? `de ${d.nombre.trim()}` : d.esDueno ? `del dueño de ${suCasa(d)}` : `de quien publicó ${suCasa(d)}`);

export const precioDueno = (d: Pick<DuenoVista, "precio" | "moneda" | "operacion">): string | null =>
  d.precio ? `${escribirPrecio(d.precio, d.moneda)}${d.operacion === "alquiler" ? " al mes" : ""}` : null;

/** "$1.354 por m²", solo en venta y con una medida creíble. */
export function porMetro(d: Pick<DuenoVista, "precio" | "moneda" | "m2" | "operacion">): string | null {
  if (d.operacion !== "venta" || !d.precio || !d.m2 || d.m2 < 20 || (d.moneda && d.moneda !== "USD" && d.moneda !== "CRC")) return null;
  const n = Math.round(d.precio / d.m2);
  return n >= 1 ? `${montoExacto(n, monedaDe(d.moneda))} por m²` : null;
}

/** "3 cuartos · 240 m²"; vacío si el anuncio no lo dice. */
export function medidasDueno(d: Pick<DuenoVista, "cuartos" | "m2">): string {
  return [d.cuartos ? `${d.cuartos} ${d.cuartos === 1 ? "cuarto" : "cuartos"}` : "", d.m2 ? `${miles(d.m2)} m²` : ""].filter(Boolean).join(" · ");
}

// --- Qué sigue ---------------------------------------------------------------------------------------------------

/** Desde cuántos días sin cambiar de etapa se dice que está quieto (los mismos que «A quién hablarle hoy» espera para escribir otra vez). */
export const DIAS_SIN_MOVIMIENTO = 5;

/** Los días que lleva quieto, si ya son muchos; null si va bien o ya terminó. */
export function quieto(d: Pick<DuenoVista, "estado" | "estadoAt">, ahora: number, zona?: string): number | null {
  if (d.estado === "publicada" || d.estado === "descartado") return null;
  const dias = diasQuieto(d.estadoAt, ahora, zona);
  return dias !== null && dias >= DIAS_SIN_MOVIMIENTO ? dias : null;
}

/**
 * La acción que toca con un dueño y la que le queda al lado. A quien se le escribió hace días y no contesta, lo primero es escribirle
 * otra vez; antes de eso, decir si ya respondió. Un descartado solo puede volver a donde estaba.
 */
export function queSigue(d: DuenoVista, ahora: number, zona?: string): { principal: AccionDueno; segunda: AccionDueno } {
  if (d.estado === "descartado") {
    const vuelve = d.caida ?? "nuevo";
    return { principal: { tipo: "etapa", texto: `Devolverlo a «${nombreEtapa(vuelve)}»`, estado: vuelve }, segunda: null };
  }
  const r = accionesDueno(d.estado, { url: d.url, telefono: d.telefono, propiedadId: d.propiedadId, mensaje: d.mensaje });
  if (d.estado === "contactado") {
    const wa = enlaceParaDueno(d.telefono, d.mensaje);
    const otraVez: AccionDueno = wa ? { tipo: "whatsapp", texto: "Escribirle otra vez", href: wa } : { tipo: "anuncio", texto: "Escribirle otra vez", href: d.url };
    return quieto(d, ahora, zona) === null ? { principal: r.principal, segunda: otraVez } : { principal: otraVez, segunda: r.principal };
  }
  // Las siguientes ya conversan: además de avanzar, lo que más se hace es escribirle.
  if (d.estado === "respondio" || d.estado === "visitada") {
    const wa = enlaceParaDueno(d.telefono, d.mensaje);
    return { principal: r.principal, segunda: wa ? { tipo: "whatsapp", texto: "Escribirle", href: wa } : null };
  }
  return r;
}

/** El mismo botón en el ancho de una columna. */
export function textoCorto(a: Exclude<AccionDueno, null>, estado: DuenoVista["estado"]): string {
  if (estado === "descartado") return "Devolverlo";
  if (a.tipo === "ver_casa") return "Ver la casa";
  if (a.tipo === "whatsapp" || a.tipo === "anuncio") return a.texto.endsWith("otra vez") ? a.texto : "Escribirle";
  return a.texto;
}

/** Las etapas a las que se puede mover, sin la que ya tiene. */
export const otrasEtapas = (estado: DuenoVista["estado"]) => ETAPAS_DUENO.filter((e) => e.clave !== estado);

/** Tras abrir WhatsApp o el anuncio, en qué etapas se pregunta «¿Le escribiste?»: en las demás ya se están hablando. */
export const seLePregunta = (estado: DuenoVista["estado"]): estado is "nuevo" | "contactado" => estado === "nuevo" || estado === "contactado";

/** Por qué se descarta a un dueño: para tocar en vez de escribir. */
export const MOTIVOS_DESCARTE = ["Pide demasiado", "Ya tiene corredor", "No quiere trabajar con corredores", "No contesta", "Ya se vendió", "No es lo que vendo"] as const;

// --- Si es el dueño, según la etapa ----------------------------------------------------------------------------

/** «Dueño muy probable»: lo dice completo donde no hay una columna con ese título. Después de escribirle ya no es lo que importa. */
export function dudaDeDueno(d: Pick<DuenoVista, "estado" | "puntaje" | "esDueno">): { texto: string; tono: ReturnType<typeof medidorConfianza>["tono"] } | null {
  if (d.estado !== "nuevo") return null;
  const { etiqueta, tono } = medidorConfianza(d.puntaje, d.esDueno);
  return { texto: /probable$/i.test(etiqueta) ? `Dueño ${etiqueta.toLowerCase()}` : etiqueta, tono };
}

/** Con quien ya contestó importa lo que sigue, no si es el dueño; con quien ya firmó, tampoco cómo escribirle. */
export function quePlegar(estado: DuenoVista["estado"]): { razones: boolean; mensajes: boolean } {
  const firmo = estado === "captado" || estado === "publicada";
  return { razones: firmo || estado === "respondio" || estado === "visitada", mensajes: firmo || estado === "descartado" };
}
