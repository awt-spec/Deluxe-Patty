import { aUtc, fechaLocal, sumarDias } from "../agenda/tiempo";
import { precio } from "../formato";
import { enCasillas, type Casilla } from "../panel/periodos";
import { comoSeCerro } from "./casa-cerrada";
import { quienEscribio, type LlegadaPorEnlace } from "./llegadas";
import { porVencer, VISITA_CUENTA, type CasaDeAnuncio, type ClienteDeAnuncio, type Diagnostico, type RendimientoAnuncio } from "./rendimiento";
import { DIAS_AVISO_VENCIMIENTO, diaEnPalabras, PLAZOS_RENOVAR, renovacion } from "./vigencia";

// Lo que la pantalla de Anuncios y la página de cada uno deciden con lo que ya calculó `rendimientoAnuncios`: qué filtro se ve, el
// resumen de arriba, qué se puede hacer con cada anuncio, quién está detrás de cada cifra y de qué casas preparar otro. Puro.

type Estado = RendimientoAnuncio["estado"];
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Los filtros de la lista, como van en la dirección (`?estado=`). */
export const VISTAS = [
  { id: "todos", nombre: "Todos", estado: null },
  { id: "publicados", nombre: "Publicados", estado: "activo" },
  { id: "por-publicar", nombre: "Por publicar", estado: "borrador" },
  { id: "vencidos", nombre: "Vencidos", estado: "vencido" },
  { id: "pausados", nombre: "Pausados", estado: "pausado" },
] as const;
export type Vista = (typeof VISTAS)[number];

/** El de la dirección, o todos si no viene o no existe. */
export const leerVista = (v: string | string[] | undefined): Vista => VISTAS.find((x) => x.id === v) ?? VISTAS[0];
export const enVista = <A extends { estado: Estado }>(anuncios: A[], v: Vista): A[] => (v.estado ? anuncios.filter((a) => a.estado === v.estado) : anuncios);

/** ["6 publicados", "1 vencido", "1 vence en 2 días"]: cuántos hay y lo que apura. */
export function resumenAnuncios(anuncios: Pick<RendimientoAnuncio, "estado" | "vigencia">[]): string[] {
  const n = (e: Estado) => anuncios.filter((a) => a.estado === e).length;
  const pronto = anuncios.filter((a) => a.estado === "activo" && a.vigencia.tipo === "por_vencer");
  return [
    n("activo") ? cuantos(n("activo"), "publicado", "publicados") : "ninguno publicado",
    n("vencido") && cuantos(n("vencido"), "vencido", "vencidos"),
    pronto.length === 1 && `1 ${pronto[0]!.vigencia.texto.toLowerCase()}`,
    pronto.length > 1 && `${pronto.length} vencen en ${DIAS_AVISO_VENCIMIENTO} días o menos`,
    n("borrador") && `${n("borrador")} por publicar`,
  ].filter((x) => typeof x === "string");
}

export const ESTADO_ANUNCIO: Record<Estado, { nombre: string; tono: "verde" | "azul" | "rojo" | "gris" }> = {
  activo: { nombre: "Publicado", tono: "verde" },
  borrador: { nombre: "Por publicar", tono: "azul" },
  vencido: { nombre: "Vencido", tono: "rojo" },
  pausado: { nombre: "Pausado", tono: "gris" },
  eliminado: { nombre: "Quitado", tono: "gris" },
};

/** Lo de la columna "Vence": ámbar con 3 días o menos y rojo si ya pasó. Uno pausado o sin publicar no corre prisa: dice eso. */
export function cuandoVence(a: Pick<RendimientoAnuncio, "estado" | "vigencia">): { texto: string; tono: "ambar" | "rojo" | null } {
  if (a.estado === "vencido") return { texto: a.vigencia.tipo === "vencido" ? a.vigencia.texto : "Vencido", tono: "rojo" };
  if (a.estado === "activo") return { texto: a.vigencia.texto || "Sin fecha", tono: a.vigencia.tipo === "por_vencer" ? "ambar" : null };
  return { texto: a.estado === "borrador" ? "Sin publicar" : ESTADO_ANUNCIO[a.estado].nombre, tono: null };
}

/** "Publicado hace 40 días"; null si no se sabe. */
export function publicadoHace(dias: number | null): string | null {
  if (dias === null) return null;
  return dias === 0 ? "Publicado hoy" : dias === 1 ? "Publicado ayer" : `Publicado hace ${dias} días`;
}

/** "$350.000", "$2.500 al mes"; null si la casa no tiene precio. */
export function precioDe(casa: Pick<CasaDeAnuncio, "precio" | "moneda" | "operacion">): string | null {
  return casa.precio ? precio(Number(casa.precio), casa.moneda) + (casa.operacion === "alquiler" ? " al mes" : "") : null;
}

/** "5 escribieron · 2 con visita": cómo va, en la línea que cabe en el teléfono. */
export function resumenCorto(a: Pick<RendimientoAnuncio, "estado" | "escribieron" | "conVisita">): string {
  if (a.estado === "borrador") return "Todavía nadie lo ve";
  if (!a.escribieron) return "Nadie ha escrito";
  return [`${a.escribieron} ${a.escribieron === 1 ? "escribió" : "escribieron"}`, a.conVisita > 0 && `${a.conVisita} con visita`].filter(Boolean).join(" · ");
}

/** El que se descartó sin publicarse lleva esta dirección en lugar de la suya (`quitarAnuncio`): no hay anuncio que abrir. */
const PORTADA_E24 = "https://www.encuentra24.com/costa-rica-es";
export const direccionDe = (a: Pick<RendimientoAnuncio, "url">): string | null => (a.url?.startsWith("https://") && a.url !== PORTADA_E24 ? a.url : null);

/** false: se descartó sin publicarse. La fecha manda: el de la demo se publicó y tampoco tiene dirección propia. */
export const seLlegoAPublicar = (a: Pick<RendimientoAnuncio, "url" | "dias">): boolean => a.dias !== null || direccionDe(a) !== null;

export type AccionAnuncio = "publicar" | "renovar" | "reactivar" | "pausar" | "fecha" | "preparar" | "abrir" | "quitar" | "descartar";
type ParaActuar = Pick<RendimientoAnuncio, "estado" | "casa" | "url">;
const enOferta = (casa: Pick<CasaDeAnuncio, "estado"> | null) => casa?.estado === "activa" || casa?.estado === "reservada";

/** Lo que se puede hacer con un anuncio, en el orden del menú. De una casa vendida o alquilada no se ofrece volver a mostrarla. */
export function accionesDe(a: ParaActuar): AccionAnuncio[] {
  if (a.estado === "eliminado") return [];
  const cerrada = comoSeCerro(a.casa?.estado) !== null;
  // Preparar un texto pide una casa en oferta (`prepararDesdeExtension`).
  const preparar: AccionAnuncio[] = enOferta(a.casa) ? ["preparar"] : [];
  const abrir: AccionAnuncio[] = direccionDe(a) ? ["abrir"] : [];
  if (a.estado === "borrador") return [...(cerrada || !a.casa ? [] : (["publicar"] as const)), ...preparar, "descartar"];
  if (cerrada) return ["quitar", ...(a.estado === "activo" ? (["pausar"] as const) : []), ...abrir];
  const suyas: Record<typeof a.estado, AccionAnuncio[]> = {
    activo: ["renovar", "fecha", "pausar"],
    vencido: ["renovar", "fecha"],
    pausado: ["reactivar", "renovar", "fecha"],
  };
  return [...suyas[a.estado], ...preparar, ...abrir, "quitar"];
}

const PIDE: Partial<Record<Diagnostico["tipo"], AccionAnuncio>> = {
  quitar: "quitar",
  no_publicar: "descartar",
  por_publicar: "publicar",
  vencido: "renovar",
  pausado: "reactivar",
  casa_pausada: "pausar",
};

/**
 * La del botón: la que pide su diagnóstico o, si no pide nada, renovarlo cuando ya le quedan pocos días. De una casa en pausa no se
 * pide mostrarla: queda en el menú.
 */
export function accionPrincipal(a: ParaActuar & Pick<RendimientoAnuncio, "diagnostico" | "vigencia">): AccionAnuncio | null {
  const pide = PIDE[a.diagnostico.tipo] ?? (porVencer(a) ? "renovar" : null);
  if (!pide || !accionesDe(a).includes(pide)) return null;
  const laMuestra = pide === "publicar" || pide === "renovar" || pide === "reactivar";
  return laMuestra && a.casa && !enOferta(a.casa) ? null : pide;
}

/** Cada plazo de «Ya lo renové» con la fecha en que quedaría, contando desde hoy. */
export const plazosDeRenovar = (hoy: string) => PLAZOS_RENOVAR.map((dias) => ({ dias, fecha: diaEnPalabras(renovacion(null, hoy, dias).fecha, hoy) }));

/** Las cifras del mes que se abren, como van en la dirección (`?lista=`). */
export const LISTAS = ["escribieron", "visitas", "cierres"] as const;
export type ListaCifra = (typeof LISTAS)[number];
export const leerLista = (v: string | string[] | undefined): ListaCifra | null => LISTAS.find((x) => x === v) ?? null;

export interface VisitaDeAnuncio {
  contacto_id: string;
  propiedad_id: string | null;
  estado: string;
  inicio: string;
}

export interface PersonaDeCifra<C extends ClienteDeAnuncio> {
  cliente: C;
  /** Por cuáles cuenta. */
  anuncios: RendimientoAnuncio<C>[];
  /** Cuándo escribió, para cuándo es (o fue) su visita o cuándo cerró. */
  cuando: string;
}

/**
 * Quiénes son los de una cifra del mes (`CifrasAnuncios`): se cuentan igual que allá, así la lista siempre trae los que la cifra dice.
 * `anuncios`: todos, también los que ya quitó.
 */
export function personasDe<C extends ClienteDeAnuncio>(
  lista: ListaCifra,
  d: { anuncios: RendimientoAnuncio<C>[]; llegadas: LlegadaPorEnlace[]; visitas: VisitaDeAnuncio[]; desde: Date },
): PersonaDeCifra<C>[] {
  const clientes = [...new Map(d.anuncios.flatMap((a) => a.clientes.map((c) => [c.id, c] as const))).values()];
  const escribieron = quienEscribio(d.anuncios, clientes, d.llegadas, d.desde);
  const personas = new Map<string, PersonaDeCifra<C>>();
  /** Cuándo pasó lo que cuenta la cifra por ese anuncio; null si por ese no cuenta. */
  const cuando = (c: C, a: RendimientoAnuncio<C>): string | null => {
    if (lista === "cierres") return c.anuncio_id === a.id && c.etapa === "cerrado" && c.cierre_at && Date.parse(c.cierre_at) >= d.desde.getTime() ? c.cierre_at : null;
    if (!escribieron.get(a.id)!.ultimos.has(c.id)) return null;
    if (lista === "visitas") {
      return masReciente(d.visitas.filter((v) => v.contacto_id === c.id && v.propiedad_id === a.casa?.id && VISITA_CUENTA.includes(v.estado)).map((v) => v.inicio));
    }
    const suyas = d.llegadas.filter((l) => l.contacto_id === c.id && l.referencia === a.referencia).map((l) => l.created_at);
    return masReciente(c.anuncio_id === a.id ? [c.created_at, ...suyas] : suyas);
  };
  for (const a of d.anuncios) {
    for (const cliente of a.clientes) {
      const fecha = cuando(cliente, a);
      if (!fecha) continue;
      const ya = personas.get(cliente.id);
      if (ya) personas.set(cliente.id, { ...ya, anuncios: [...ya.anuncios, a], cuando: masReciente([ya.cuando, fecha])! });
      else personas.set(cliente.id, { cliente, anuncios: [a], cuando: fecha });
    }
  }
  return [...personas.values()].sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
}

/** Las cifras de un anuncio que abren a sus clientes, como van en la dirección (`?ver=`). */
export const VER_CLIENTES = ["visitas", "negociando", "cerraron"] as const;
export type VerClientes = (typeof VER_CLIENTES)[number];
export const leerVer = (v: string | string[] | undefined): VerClientes | null => VER_CLIENTES.find((x) => x === v) ?? null;

/**
 * Los clientes que escribieron por un anuncio, primero el de contacto más reciente, con su última visita a la casa. `ver`: solo los que
 * cuenta esa cifra (las mismas reglas de `rendimientoAnuncios`).
 */
export function clientesDelAnuncio<C extends ClienteDeAnuncio & { ultima_actividad_at: string | null }>(
  a: Pick<RendimientoAnuncio<C>, "id" | "casa" | "clientes">,
  visitas: VisitaDeAnuncio[],
  ver: VerClientes | null,
): { cliente: C; ultimoContacto: string; visita: VisitaDeAnuncio | null }[] {
  const suya = (c: C) => visitas.filter((v) => v.contacto_id === c.id && v.propiedad_id === a.casa?.id).reduce<VisitaDeAnuncio | null>((x, v) => (x && Date.parse(x.inicio) >= Date.parse(v.inicio) ? x : v), null);
  const etapa = ver === "negociando" ? "negociando" : ver === "cerraron" ? "cerrado" : null;
  return a.clientes
    .map((cliente) => ({ cliente, ultimoContacto: cliente.ultima_actividad_at ?? cliente.created_at, visita: suya(cliente) }))
    .filter((x) => (ver === "visitas" ? x.visita !== null : !etapa || (x.cliente.etapa === etapa && x.cliente.anuncio_id === a.id)))
    .sort((x, y) => Date.parse(y.ultimoContacto) - Date.parse(x.ultimoContacto));
}

const masReciente = (fechas: string[]): string | null => fechas.reduce<string | null>((x, f) => (x === null || Date.parse(f) > Date.parse(x) ? f : x), null);

/** Con menos, una gráfica por semana no dice nada. */
export const CLIENTES_PARA_GRAFICA = 8;
const SEMANAS = 12;

/** Las últimas 12 semanas, de lunes a lunes; la última es la de hoy, sin terminar. */
export function tramoSemanas(ahora: Date, zona: string): { desde: Date; hasta: Date } {
  const hoy = fechaLocal(ahora, zona);
  return { desde: aUtc(sumarDias(hoy, -((hoy.diaSemana + 6) % 7) - 7 * (SEMANAS - 1)), 0, zona), hasta: ahora };
}

/** Cuántos escribieron por el anuncio cada semana: cada cliente cuenta una vez, el día en que llegó por él. */
export function escribieronPorSemana(a: Pick<RendimientoAnuncio, "id" | "referencia" | "clientes">, llegadas: LlegadaPorEnlace[], ahora: Date, zona: string): Casilla[] {
  const fechas = a.clientes.map((c) => {
    if (c.anuncio_id === a.id) return c.created_at;
    return llegadas.filter((l) => l.contacto_id === c.id && l.referencia === a.referencia).reduce<string | null>((x, l) => (x === null || Date.parse(l.created_at) < Date.parse(x) ? l.created_at : x), null);
  });
  return enCasillas(fechas.map((cuando) => ({ cuando })), tramoSemanas(ahora, zona), zona).casillas;
}

export interface CasaParaPreparar {
  id: string;
  nombre: string;
  /** "DLX-1 · Venta · $350.000". */
  detalle: string;
  foto: string | null;
  grupo: string;
  /** `texto`: ya tiene uno por publicar, que se reescribe. `publicado`: ya está en Encuentra24 y ese no cambia. */
  tiene: "nada" | "texto" | "publicado";
}

const GRUPOS = { nada: "Sin anuncio", texto: "Con texto por publicar", publicado: "Ya tienen anuncio" } as const;

/** Las casas en oferta, primero las que no tienen anuncio. */
export function casasParaPreparar(casas: CasaDeAnuncio[], anuncios: Pick<RendimientoAnuncio, "estado" | "casa">[]): CasaParaPreparar[] {
  const suyos = (id: string) => anuncios.filter((a) => a.casa?.id === id && a.estado !== "eliminado");
  const orden = Object.keys(GRUPOS);
  return casas
    .filter(enOferta)
    .map((c): CasaParaPreparar => {
      const estados = suyos(c.id).map((a) => a.estado);
      // El enlace de su ficha dice que ya está allá, aunque el anuncio no se haya hecho aquí.
      const tiene = estados.includes("borrador") ? "texto" : estados.length || c.url_e24 ? "publicado" : "nada";
      const detalle = [c.codigo, c.operacion === "alquiler" ? "Alquiler" : "Venta", precioDe(c), c.estado === "reservada" ? "Reservada" : null];
      return { id: c.id, nombre: c.titulo, detalle: detalle.filter(Boolean).join(" · "), foto: c.portada, grupo: GRUPOS[tiene], tiene };
    })
    .sort((a, b) => orden.indexOf(a.tiene) - orden.indexOf(b.tiene) || a.nombre.localeCompare(b.nombre, "es"));
}
