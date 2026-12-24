import { activa as sigueEnPie, faltaAnotar } from "../agenda/estado-visita";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { diasParaVencer, vigencia } from "../anuncios/vigencia";
import type { EstadoCita } from "../datos/tipos";
import { fechaCorta } from "../formato";
import { haceDias } from "../panel/atencion-reglas";
import { miles } from "../panel/formato-panel";
import { problemasDeCasa } from "../panel/herramientas-patty";
import { esCodigoDelSitio, type EstadoCasa } from "../sitio/casa-del-sitio";
import type { Cliente, FilaCasa, FilaVisita } from "./cartera";
import { casasDeOferta, leerDeCasa } from "./casas-historia";
import { textoPausa, type MarcaDeCasa } from "./casas-marcas";
import { DIAS_OFERTA_QUIETA, comoVaLaCasa, contraElPrecio, queSigueConLaCasa, situacionDeLaCasa, type Frase, type SigueCasa } from "./casas-reglas";
import { comisionEstimada, monedaDe, montoExacto, sumar, type Moneda, type Montos } from "./dinero";
import { mesLocal } from "./ganado";
import { ETAPAS, buscaVacia, encaja, telefonoBonito, type Etapa } from "./perfil";

// Cada casa con lo que se necesita saber de ella: cuánto lleva, cómo está de precio contra sus otras, quién la quiere, cuánto han
// ofrecido, qué visitas ha tenido, qué le falta, qué sigue y cómo va. Es la cuenta única de Mis casas, la ficha, Redes y el informe
// para el dueño: la misma casa nunca sale con un número en una pantalla y otro en otra. Puro; se lee en lib/panel/casas-datos.ts.
//
// Dólares y colones nunca se suman ni se comparan, y la renta de un mes nunca se mezcla con un precio de venta.

// --- Lo que se lee de la base --------------------------------------------------------------------------------

/** Una fila de `propiedades` con las fotos ya contadas (la lista entera pesa y aquí solo importa cuántas son). */
export interface FilaCasaCompleta extends FilaCasa {
  tipo: string;
  canton: string | null;
  habitaciones: number | null;
  banos: number | string | null;
  m2_construccion: number | string | null;
  m2_terreno: number | string | null;
  descripcion: string | null;
  url_e24: string | null;
  created_at: string;
  updated_at: string;
  fotos: number;
  mejoradas: number;
  portada: string | null;
}

export interface FilaAnuncio {
  id: string;
  propiedad_id: string | null;
  estado: string;
  url: string | null;
  referencia: string | null;
  publicado_en: string | null;
  vence_en: string | null;
}

export interface FilaDueno {
  id: string;
  propiedad_id: string | null;
  nombre_anunciante: string | null;
  telefono: string | null;
  notas: string | null;
  url: string | null;
  estado_contacto: string | null;
}

export interface FilaActividad {
  contacto_id: string;
  tipo: string;
  texto: string;
  created_at: string;
}

/** Un cliente de la cartera con el anuncio que lo trajo. */
export type ClienteConAnuncio = Cliente & { anuncio_id?: string | null };

export interface DatosCasas {
  casas: FilaCasaCompleta[];
  clientes: ClienteConAnuncio[];
  /** De la más nueva a la más vieja, también las canceladas. */
  visitas: FilaVisita[];
  anuncios: FilaAnuncio[];
  duenos: FilaDueno[];
  /** Los renglones de la Historia que hablan de una casa: ofertas, propuestas y reservas. */
  actividades: FilaActividad[];
  /** Pares "contacto:casa" que ya se propusieron o se descartaron; null si no se pudo leer. */
  propuestas?: { hechas: ReadonlySet<string>; descartadas: ReadonlySet<string> } | null;
  /** Por casa, por qué ya no se ofrece (casas-marcas.ts). */
  marcas?: ReadonlyMap<string, MarcaDeCasa> | null;
  comisionPct?: number | null;
  /** El corredor tiene sitio web conectado: se sugiere subir las casas que no están allá. */
  conSitio?: boolean;
  ahora: Date;
  zona: string;
}

// --- Lo que sale por casa --------------------------------------------------------------------------------------

export interface Oferta {
  clienteId: string;
  cliente: string;
  monto: number;
  moneda: Moneda;
  /** 92 = ofrece el 92 % del precio. null si la oferta y el precio están en monedas distintas o la casa no tiene precio. */
  pctDelPrecio: number | null;
  /** Cuándo la hizo; null si no quedó en la Historia. */
  desde: string | null;
  /** Falta contestarla o quedó quieta: toca hacer algo. */
  pendiente: boolean;
  /** "$460.000, 8 % menos que el precio". */
  texto: string;
}

export interface Interesado {
  id: string;
  /** Su nombre o, si no lo ha dicho, su teléfono. */
  nombre: string;
  etapa: Etapa;
  /** Días sin que pase nada con él. */
  quieto: number;
  oferta: Oferta | null;
}

export interface VisitaCorta {
  id: string | null;
  clienteId: string;
  cliente: string;
  inicio: string;
  confirmada: boolean;
}

export type SituacionAnuncio = "publicado" | "por_vencer" | "vencido" | "pausado" | "preparado" | "solo_enlace" | "ninguno";

export interface AnuncioDeCasa {
  /** "preparado": escrito y sin publicar. "solo_enlace": la ficha tiene enlace de Encuentra24, pero el anuncio no está en el panel. */
  situacion: SituacionAnuncio;
  id: string | null;
  /** Como está en la base; null si no hay anuncio. */
  estado: string | null;
  url: string | null;
  referencia: string | null;
  publicado_en: string | null;
  vence_en: string | null;
  /** Días publicado; null si no está puesto. */
  dias: number | null;
  /** Días para que venza (0 = hoy, negativo = ya venció); null si no aplica. */
  faltan: number | null;
  texto: string;
}

export interface CierreDeCasa {
  clienteId: string;
  cliente: string;
  precio: number | null;
  moneda: Moneda;
  comision: number | null;
  /** Cuándo cerró. */
  fecha: string;
  /** Cuánto bajó contra el precio de la ficha, en %: 4 = cerró 4 % por debajo; negativo, por encima. null si son monedas distintas. */
  rebaja: number | null;
  /** Días desde que entró al panel (o se publicó) hasta que cerró. */
  dias: number;
}

export interface ReservaDeCasa {
  /** null: está reservada y no se sabe quién la reservó. */
  clienteId: string | null;
  cliente: string | null;
  /** false: no se anotó quién; es el interesado que va más adelante. */
  anotada: boolean;
  desde: string | null;
  /** Hasta cuándo, AAAA-MM-DD. */
  hasta: string | null;
  vencida: boolean;
}

export interface Casa {
  id: string;
  codigo: string;
  titulo: string;
  tipo: string;
  operacion: "venta" | "alquiler";
  estado: EstadoCasa;
  zona: string | null;
  canton: string | null;
  precio: number | null;
  moneda: Moneda;
  habitaciones: number | null;
  banos: number | null;
  m2_construccion: number | null;
  m2_terreno: number | null;
  url_e24: string | null;
  created_at: string;
  updated_at: string;
  fotos: number;
  mejoradas: number;
  portada: string | null;
  /** Activa o reservada. */
  enOferta: boolean;
  /** Viene del sitio web (DP-XXXXXX): sus datos se cambian allá. */
  delSitio: boolean;
  /** Días publicada y desde cuándo (AAAA-MM-DD). `texto` dice de dónde sale la fecha: nunca se hace pasar por "en venta desde". */
  publicada: { dias: number; desde: string; fuente: "encuentra24" | "panel"; texto: string };
  /** Desde que entró al panel. En una cerrada, hasta el día del cierre. */
  enPanel: { dias: number; desde: string };
  porM2: {
    valor: number | null;
    base: "construccion" | "terreno";
    /** "$2.404 por m²"; null si falta el precio o la medida. */
    texto: string | null;
    comparacion: {
      /** La del medio de sus otras casas en oferta, del mismo tipo, operación y moneda. */
      mediana: number;
      cuantas: number;
      /** La zona si se comparó solo con las de su zona. */
      donde: string | null;
      /** 6 = 6 % arriba; −5 = 5 % abajo. */
      pct: number;
      /** Tan distinta que lo más probable es un dato mal escrito. */
      raro: boolean;
      /** "tus otras casas". */
      contra: string;
      texto: string;
    } | null;
    /** La comparación o por qué no hay: para el renglón chico debajo de la cifra. */
    nota: string;
  };
  /** Clientes activos que la quieren, del que va más adelante al que menos. Cada cliente cuenta en una sola casa. */
  interesados: Interesado[];
  /** Activos que la vieron o preguntaron por ella, pero hoy les interesa otra. */
  tambien: Interesado[];
  perdidos: { id: string; nombre: string; motivo: string | null }[];
  /** De mayor a menor, primero las que están en la moneda de la casa. */
  ofertas: Oferta[];
  /** La mejor en cada moneda. */
  mejoresOfertas: Oferta[];
  visitas: {
    hechas: number;
    hechas30: number;
    vienen: number;
    /** Ya pasaron y nadie dijo cómo salieron. */
    sinAnotar: number;
    noLlego: number;
    canceladas: number;
    proxima: VisitaCorta | null;
    /** La última hecha. */
    ultima: VisitaCorta | null;
    /** La más reciente de las que falta anotar. */
    porAnotar: VisitaCorta | null;
    texto: string;
  };
  /** Clientes que escribieron por WhatsApp desde sus anuncios (los que llaman o usan el formulario de Encuentra24 no se saben). */
  contactos: { total: number; dias30: number; texto: string | null };
  anuncio: AnuncioDeCasa;
  /** Solo si vino de Dueños directos; de las demás no hay dónde guardarlo. */
  dueno: { id: string; nombre: string | null; telefono: string | null; notas: string | null; url: string | null } | null;
  /** Lo que le falta a la ficha, de lo más importante a lo menos ("Sin fotos", "Sin precio"). */
  falta: string[];
  /** Lo que le ayudaría, sin ser una falta. */
  sugerencias: string[];
  /** Clientes activos a los que les sirve y que todavía no la tienen de interés ni la han visto. */
  sirve: { total: number; /** null si no se pudo leer a quién se le propuso. */ sinProponer: number | null };
  /** Cuándo fue lo último que hizo un cliente con ella: visitarla, ofertar o llegar preguntando. No cuenta lo que hace el corredor. */
  movimiento: { dias: number; ultimo: string | null; que: "visita" | "oferta" | "interesado" | null; texto: string };
  /** "fria" (en pantalla, «Quieta»): activa, más de 30 días, sin visitas en 30 días ni por venir y sin ofertas. */
  ritmo: "fria" | "se_mueve" | null;
  /** Lo que dejaría al precio de lista: el porcentaje del corredor o, en alquiler, un mes de renta. */
  comision: { monto: number; moneda: Moneda };
  reserva: ReservaDeCasa | null;
  cierre: CierreDeCasa | null;
  /** Por qué está pausada y desde cuándo (AAAA-MM-DD); los dos null si se pausó sin decirlo. null si no está pausada. */
  pausa: { motivo: string | null; desde: string | null } | null;
  /** Se vendió o se alquiló con otro corredor: no hay venta que anotar. */
  cerroOtro: { desde: string } | null;
  /** Una línea para la lista: "Visita mañana 10:00 a. m.", "Quieta: 36 días sin visitas". */
  situacion: Frase | null;
  /** Lo próximo que toca con ella; null si no hay nada pendiente. */
  sigue: SigueCasa | null;
  /** El diagnóstico en una frase; null si no hay nada que decir. */
  comoVa: Frase | null;
}

/** Lo que las reglas (casas-reglas.ts) leen de una casa: todo menos las frases que ellas mismas escriben. */
export type CasaSinFrases = Omit<Casa, "situacion" | "sigue" | "comoVa">;

// --- Reglas de las cifras ---------------------------------------------------------------------------------------

const DIA = 86_400_000;
/** Con menos parecidas, la del medio no dice nada. */
export const MIN_PARECIDAS = 3;
/** Una diferencia así de grande contra sus otras casas casi siempre es un precio o una medida mal escritos. */
const PCT_RARO = 40;
export const DIAS_FRIA = 30;
/** Un interesado que llegó hace menos de esto cuenta como nuevo. */
const DIAS_NUEVO = 14;

const OTRAS: Record<string, [string, string]> = {
  casa: ["otras", "casas"],
  apartamento: ["otros", "apartamentos"],
  lote: ["otros", "lotes"],
  local: ["otros", "locales"],
  oficina: ["otras", "oficinas"],
  finca: ["otras", "fincas"],
};
/** "tus otras 3 casas", "tus otros lotes". */
export function tusOtras(tipo: string, n?: number): string {
  const [otras, plural] = OTRAS[tipo] ?? ["otras", "propiedades"];
  return `tus ${otras}${n === undefined ? "" : ` ${n}`} ${plural}`;
}

const numero = (v: number | string | null | undefined): number | null => {
  const n = v === null || v === undefined || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
};
const positivo = (v: number | string | null | undefined): number | null => {
  const n = numero(v);
  return n !== null && n > 0 ? n : null;
};
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export const nombreCliente = (c: { nombre: string | null; telefono: string }) => c.nombre?.trim() || telefonoBonito(c.telefono);

export function agrupar<T>(lista: T[], clave: (x: T) => string | null | undefined): Map<string, T[]> {
  const grupos = new Map<string, T[]>();
  for (const x of lista) {
    const k = clave(x);
    if (!k) continue;
    const grupo = grupos.get(k);
    if (grupo) grupo.push(x);
    else grupos.set(k, [x]);
  }
  return grupos;
}

/** La del medio de una lista ordenada. */
const mediana = (o: number[]) => (o.length % 2 ? o[(o.length - 1) / 2]! : (o[o.length / 2 - 1]! + o[o.length / 2]!) / 2);

const esTerreno = (tipo: string) => tipo === "lote" || tipo === "finca";
export const metrosDe = (c: Pick<FilaCasaCompleta, "tipo" | "m2_construccion" | "m2_terreno">) => positivo(esTerreno(c.tipo) ? c.m2_terreno : c.m2_construccion);
const enOferta = (estado: string) => estado === "activa" || estado === "reservada";
const cerrada = (estado: string) => estado === "vendida" || estado === "alquilada";

/** "$2.404" y, si es una cifra chica (la renta por metro), "$19,31". */
export const montoPorMetro = (n: number, moneda: Moneda) => (n >= 100 ? montoExacto(Math.round(n), moneda) : `${moneda === "CRC" ? "₡" : "$"}${miles(n, 2)}`);

/** ¿Falta que ella haga algo con esta oferta? Con una visita o un recordatorio por delante ya hay plan. */
function ofertaPendiente(c: Cliente, desde: string | null): boolean {
  if (c.paso?.tipo === "contestar") return true;
  if (c.paso?.tipo === "visita" || c.recordatorio?.cuando === "futuro") return false;
  if (c.recordatorio) return true;
  // Al guardar la oferta también se mueve de etapa: unos minutos después sigue siendo el mismo momento.
  if (desde !== null && Date.parse(c.ultimoMovimiento) <= Date.parse(desde) + 5 * 60_000) return true;
  return c.quieto >= DIAS_OFERTA_QUIETA;
}

const ORDEN_ANUNCIO = ["activo", "vencido", "pausado", "borrador"];

function anuncioDe(suyos: FilaAnuncio[], urlFicha: string | null, hoy: string): AnuncioDeCasa {
  const vacio = { id: null, estado: null, url: null, referencia: null, publicado_en: null, vence_en: null, dias: null, faltan: null };
  const a = suyos
    .filter((x) => ORDEN_ANUNCIO.includes(x.estado))
    .sort((x, y) => ORDEN_ANUNCIO.indexOf(x.estado) - ORDEN_ANUNCIO.indexOf(y.estado) || (y.publicado_en ?? "").localeCompare(x.publicado_en ?? ""))[0];
  if (!a) return urlFicha ? { ...vacio, situacion: "solo_enlace", url: urlFicha, texto: "En Encuentra24, sin fecha anotada" } : { ...vacio, situacion: "ninguno", texto: "Sin anuncio" };
  const fila = { ...vacio, id: a.id, estado: a.estado, url: a.url, referencia: a.referencia, publicado_en: a.publicado_en?.slice(0, 10) ?? null, vence_en: a.vence_en?.slice(0, 10) ?? null };
  if (a.estado === "borrador") return { ...fila, situacion: "preparado", texto: "Escrito, sin publicar" };
  if (a.estado === "pausado") return { ...fila, situacion: "pausado", texto: "Anuncio pausado" };
  const v = vigencia(fila.vence_en, hoy);
  const puesto = { ...fila, dias: fila.publicado_en ? Math.max(0, diasEntreFechas(fila.publicado_en, hoy)) : null, faltan: fila.vence_en ? diasParaVencer(fila.vence_en, hoy) : null };
  // El cron pasa a "vencido" cada hora: si la fecha ya pasó, está vencido aunque la fila todavía diga activo.
  if (a.estado === "vencido" || v.tipo === "vencido") return { ...puesto, situacion: "vencido", texto: v.tipo === "vencido" ? v.texto : "Anuncio vencido" };
  return { ...puesto, situacion: v.tipo === "por_vencer" ? "por_vencer" : "publicado", texto: v.texto || "En Encuentra24" };
}

function textoContactos(total: number, dias30: number, a: AnuncioDeCasa, huboAnuncio: boolean): string | null {
  if (!huboAnuncio) return null;
  if (total > 0) {
    const base = `${plural(total, "escribió", "escribieron")} por WhatsApp desde el anuncio`;
    if (dias30 === total) return `${base} en los últimos 30 días`;
    return `${base}, ${dias30 === 0 ? "ninguno" : dias30} en los últimos 30 días`;
  }
  if (a.dias === null) return "Nadie escribió por WhatsApp desde el anuncio";
  return a.dias < DIAS_NUEVO ? `Nadie ha escrito todavía: lleva ${plural(a.dias, "día", "días")} publicado` : `Nadie ha escrito por WhatsApp desde el anuncio en ${a.dias} días`;
}

function textoVisitas(v: { hechas: number; vienen: number; sinAnotar: number; noLlego: number; canceladas: number }): string {
  const partes = [v.hechas && plural(v.hechas, "hecha", "hechas"), v.vienen && `${v.vienen} por venir`, v.sinAnotar && `${v.sinAnotar} sin anotar`].filter(Boolean);
  if (partes.length) return partes.join(" · ");
  const caidas = [v.noLlego && plural(v.noLlego, "no llegó", "no llegaron"), v.canceladas && plural(v.canceladas, "cancelada", "canceladas")].filter(Boolean);
  return caidas.length ? `Ninguna hecha (${caidas.join(", ")})` : "Sin visitas";
}

// --- La cuenta ----------------------------------------------------------------------------------------------------

export function armarCasas(d: DatosCasas): Casa[] {
  const { ahora, zona } = d;
  const t = ahora.getTime();
  const hoy = fechaIso(fechaLocal(ahora, zona));
  const diaDe = (iso: string) => fechaIso(fechaLocal(new Date(iso), zona));
  const hace30 = t - 30 * DIA;

  const clientes = new Map(d.clientes.map((c) => [c.id, c]));
  const nombres = new Map(d.clientes.map((c) => [c.id, nombreCliente(c)]));
  const anunciosDe = agrupar(d.anuncios, (a) => a.propiedad_id);
  const casaDelAnuncio = new Map(d.anuncios.map((a) => [a.id, a.propiedad_id]));
  const visitasDe = agrupar(d.visitas, (v) => v.propiedad_id);
  const duenosDe = agrupar(d.duenos, (x) => x.propiedad_id);
  const activos = d.clientes.filter((c) => c.activo);

  // En qué casa cuenta cada cliente: la anotada, la última que fue a ver o la del anuncio que lo trajo.
  const llegoPor = (c: ClienteConAnuncio) => (c.anuncio_id ? (casaDelAnuncio.get(c.anuncio_id) ?? null) : null);
  const clientesDe = agrupar(d.clientes, (c) => c.casa?.id ?? llegoPor(c));
  const llegaronPor = agrupar(d.clientes, llegoPor);
  const cierresDe = agrupar(d.clientes.filter((c) => c.etapa === "cerrado"), (c) => c.cierre_propiedad_id ?? c.propiedad_interes_id);

  // La Historia: ofertas por cliente y, por casa, las que se nombran por su título; propuestas y reservas por su código.
  const actividades = [...d.actividades].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const conTitulo = agrupar(d.casas, (c) => c.titulo.trim());
  const ofertasDeCliente = agrupar(actividades.filter((a) => a.tipo === "oferta"), (a) => a.contacto_id);
  const deQueCasas = (a: FilaActividad) => casasDeOferta(a.texto, conTitulo, clientes.get(a.contacto_id)?.propiedad_interes_id);
  const ultimaOfertaDe = new Map<string, string>();
  for (const a of actividades) if (a.tipo === "oferta") for (const id of deQueCasas(a)) if (!ultimaOfertaDe.has(id)) ultimaOfertaDe.set(id, a.created_at);
  const porCodigo = new Map(d.casas.map((c) => [c.codigo.toUpperCase(), c.id]));
  const hechas = new Set(d.propuestas?.hechas);
  const descartadas = new Set(d.propuestas?.descartadas);
  const reservas = new Map<string, { contacto_id: string; created_at: string; hasta: string | null }>();
  const soltaron = new Set<string>();
  for (const a of actividades) {
    const paso = leerDeCasa(a.texto);
    const casaId = paso && porCodigo.get(paso.codigo);
    if (!paso || !casaId) continue;
    const par = `${a.contacto_id}:${casaId}`;
    if (paso.que === "propuesta") hechas.add(par);
    else if (paso.que === "no_le_intereso") descartadas.add(par);
    else if (paso.que === "sin_reserva") soltaron.add(par);
    // Vienen de la más nueva a la más vieja: vale la última que alguien reservó y no soltó después.
    else if (paso.que === "reservo" && !reservas.has(casaId) && !soltaron.has(par)) reservas.set(casaId, { contacto_id: a.contacto_id, created_at: a.created_at, hasta: paso.hasta });
  }

  // Precio por metro de las que están en oferta, juntas las que se pueden comparar y ya ordenadas.
  const grupoDe = (c: FilaCasaCompleta) => `${c.operacion}|${monedaDe(c.moneda)}|${c.tipo}`;
  const porMetro = (c: FilaCasaCompleta) => {
    const [precio, m2] = [positivo(c.precio), metrosDe(c)];
    return precio !== null && m2 !== null ? precio / m2 : null;
  };
  const enTexto = (z: string | null) => z?.trim().toLowerCase() || null;
  const parecidas = agrupar(
    d.casas
      .filter((c) => enOferta(c.estado))
      .map((c) => ({ id: c.id, grupo: grupoDe(c), zona: enTexto(c.zona), valor: porMetro(c) ?? 0 }))
      .filter((c) => c.valor > 0)
      .sort((a, b) => a.valor - b.valor),
    (c) => c.grupo,
  );

  const buscan = activos.filter((c) => !buscaVacia(c.busca));

  return d.casas.map((c): Casa => {
    const estado = c.estado as EstadoCasa;
    const operacion = c.operacion === "alquiler" ? "alquiler" : "venta";
    const moneda = monedaDe(c.moneda);
    const precio = positivo(c.precio);
    const suyos = clientesDe.get(c.id) ?? [];
    const visitas = visitasDe.get(c.id) ?? [];
    const anuncios = anunciosDe.get(c.id) ?? [];
    const delSitio = esCodigoDelSitio(c.codigo);

    // --- Cierre y días ---
    const quien = cerrada(estado) ? (cierresDe.get(c.id) ?? []).sort((a, b) => Date.parse(b.cierre_at ?? b.etapa_at) - Date.parse(a.cierre_at ?? a.etapa_at))[0] : undefined;
    const fechaCierre = quien ? (quien.cierre_at ?? quien.etapa_at) : null;
    const hasta = fechaCierre ? diaDe(fechaCierre) : hoy;
    const contar = (desde: string) => Math.max(0, diasEntreFechas(desde, hasta));
    const entro = diaDe(c.created_at);
    const enPanel = { desde: entro, dias: contar(entro) };
    const anuncio = anuncioDe(anuncios, c.url_e24, hoy);
    const primera = anuncios.map((a) => a.publicado_en?.slice(0, 10) ?? "").filter(Boolean).sort()[0];
    const puesta = anuncio.situacion === "publicado" || anuncio.situacion === "por_vencer" || anuncio.situacion === "vencido";
    const publicada: Casa["publicada"] = primera
      ? {
          desde: primera,
          dias: contar(primera),
          fuente: "encuentra24",
          texto: puesta ? `En Encuentra24 desde el ${fechaCorta(primera)}` : `Se publicó el ${fechaCorta(primera)}; hoy no está en Encuentra24`,
        }
      : { ...enPanel, fuente: "panel", texto: delSitio ? `Llegó de tu sitio el ${fechaCorta(entro)}: allá puede llevar más` : `En el panel desde el ${fechaCorta(entro)}` };
    const precioCierre = quien ? positivo(quien.cierre_precio) : null;
    const cierre: CierreDeCasa | null =
      quien && fechaCierre
        ? {
            clienteId: quien.id,
            cliente: nombres.get(quien.id)!,
            precio: precioCierre,
            moneda: monedaDe(quien.cierre_moneda),
            comision: numero(quien.cierre_comision),
            fecha: fechaCierre,
            rebaja: precioCierre !== null && precio !== null && monedaDe(quien.cierre_moneda) === moneda ? Math.round((1 - precioCierre / precio) * 1000) / 10 : null,
            dias: Math.max(enPanel.dias, publicada.dias),
          }
        : null;

    // --- Precio por metro ---
    const base = esTerreno(c.tipo) ? "terreno" : "construccion";
    const valor = porMetro(c);
    const otras = (parecidas.get(grupoDe(c)) ?? []).filter((o) => o.id !== c.id);
    const deLaZona = otras.filter((o) => o.zona !== null && o.zona === enTexto(c.zona));
    const grupo = deLaZona.length >= MIN_PARECIDAS ? deLaZona : otras;
    let comparacion: Casa["porM2"]["comparacion"] = null;
    if (valor !== null && grupo.length >= MIN_PARECIDAS) {
      const medio = mediana(grupo.map((o) => o.valor));
      const pct = Math.round(100 * (valor / medio - 1));
      const donde = grupo === deLaZona ? c.zona : null;
      const cuales = `${tusOtras(c.tipo, grupo.length)} en ${operacion}${donde ? ` en ${donde}` : ""}`;
      const raro = Math.abs(pct) >= PCT_RARO;
      comparacion = {
        mediana: Math.round(medio * 100) / 100,
        cuantas: grupo.length,
        donde,
        pct,
        raro,
        contra: tusOtras(c.tipo),
        texto: `${pct === 0 ? "Igual que" : `${Math.abs(pct)} % ${pct > 0 ? "arriba" : "abajo"} de`} ${cuales}${raro ? ": revisa el precio o los metros" : ""}`,
      };
    }
    const sinMetros = base === "terreno" ? "Faltan los metros de terreno" : "Faltan los metros de construcción";
    const porM2: Casa["porM2"] = {
      valor: valor === null ? null : Math.round(valor * 100) / 100,
      base,
      texto: valor === null ? null : `${montoPorMetro(valor, moneda)} por m²${operacion === "alquiler" ? " al mes" : ""}`,
      comparacion,
      nota: precio === null ? "Falta el precio" : valor === null ? sinMetros : (comparacion?.texto ?? "No tienes con qué comparar todavía"),
    };

    // --- Quién la quiere y cuánto ofrecen ---
    const ofertaDe = (x: Cliente): Oferta | null => {
      const monto = positivo(x.oferta_monto);
      if (monto === null || x.propiedad_interes_id !== c.id) return null;
      const suMoneda = monedaDe(x.oferta_moneda);
      const lista = suMoneda === moneda ? precio : null;
      const contra = contraElPrecio(monto, lista);
      const deEsta = (ofertasDeCliente.get(x.id) ?? []).find((a) => deQueCasas(a).includes(c.id));
      const desde = deEsta?.created_at ?? null;
      return { clienteId: x.id, cliente: nombres.get(x.id)!, monto, moneda: suMoneda, pctDelPrecio: lista === null ? null : Math.round((monto / lista) * 1000) / 10, desde, pendiente: ofertaPendiente(x, desde), texto: `${montoExacto(monto, suMoneda)}${contra ? `, ${contra}` : ""}` };
    };
    const corto = (x: Cliente): Interesado => ({ id: x.id, nombre: nombres.get(x.id)!, etapa: x.etapa, quieto: x.quieto, oferta: ofertaDe(x) });
    const masAdelante = (a: Cliente, b: Cliente) => ETAPAS.indexOf(b.etapa) - ETAPAS.indexOf(a.etapa) || Date.parse(b.ultimoMovimiento) - Date.parse(a.ultimoMovimiento);
    const quieren = suyos.filter((x) => x.activo).sort(masAdelante);
    const yaCuentan = new Set(quieren.map((x) => x.id));
    const laConocen = new Set([...visitas.filter((v) => v.estado !== "cancelada").map((v) => v.contacto_id), ...(llegaronPor.get(c.id) ?? []).map((x) => x.id)]);
    const tambien = [...laConocen]
      .map((id) => clientes.get(id))
      .filter((x): x is ClienteConAnuncio => !!x && x.activo && !yaCuentan.has(x.id))
      .sort(masAdelante);
    const interesados = quieren.map(corto);
    const ofertas = interesados
      .flatMap((x) => (x.oferta ? [x.oferta] : []))
      .sort((a, b) => Number(b.moneda === moneda) - Number(a.moneda === moneda) || b.monto - a.monto);
    const mejoresOfertas = ofertas.filter((o, i) => ofertas.findIndex((x) => x.moneda === o.moneda) === i);

    // --- Visitas ---
    const cortaVisita = (v: FilaVisita | undefined): VisitaCorta | null =>
      v ? { id: v.id ?? null, clienteId: v.contacto_id, cliente: nombres.get(v.contacto_id) ?? "un cliente", inicio: v.inicio, confirmada: v.estado === "confirmada" } : null;
    const conFin = (v: FilaVisita) => ({ inicio: v.inicio, fin: v.fin ?? v.inicio, estado: v.estado as EstadoCita });
    const realizadas = visitas.filter((v) => v.estado === "realizada");
    const porAnotar = visitas.filter((v) => faltaAnotar(conFin(v), ahora));
    // La que está pasando ahora todavía cuenta como la que viene: si no, por una hora no saldría en ninguna parte.
    const vienen = visitas.filter((v) => sigueEnPie(v.estado as EstadoCita) && !faltaAnotar(conFin(v), ahora));
    const cuantas = {
      hechas: realizadas.length,
      hechas30: realizadas.filter((v) => Date.parse(v.inicio) >= hace30).length,
      vienen: vienen.length,
      sinAnotar: porAnotar.length,
      noLlego: visitas.filter((v) => v.estado === "no_asistio").length,
      canceladas: visitas.filter((v) => v.estado === "cancelada").length,
    };

    // --- Contactos que trajo el anuncio ---
    const llegaron = llegaronPor.get(c.id) ?? [];
    const contactos30 = llegaron.filter((x) => Date.parse(x.created_at) >= hace30).length;

    // --- A quién más le sirve ---
    const conPrecio = { operacion, tipo: c.tipo, precio, moneda, zona: c.zona, canton: c.canton, habitaciones: c.habitaciones };
    const candidatos = cerrada(estado) ? [] : buscan.filter((x) => !yaCuentan.has(x.id) && !laConocen.has(x.id) && !descartadas.has(`${x.id}:${c.id}`) && encaja(x.busca, conPrecio));

    // --- Movimiento: lo que hizo un cliente ---
    const llegadas = [...quieren, ...llegaron].map((x) => x.created_at);
    const nuevos = new Set([...quieren, ...llegaron].filter((x) => Date.parse(x.created_at) >= t - DIAS_NUEVO * DIA).map((x) => x.id)).size;
    const masNueva = (fechas: (string | undefined)[]) => fechas.filter((f): f is string => !!f).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    const eventos = (
      [
        ["visita", masNueva([realizadas[0]?.inicio, porAnotar[0]?.inicio])],
        ["oferta", masNueva([ultimaOfertaDe.get(c.id)])],
        ["interesado", masNueva(llegadas)],
      ] as const
    )
      .filter((e): e is readonly ["visita" | "oferta" | "interesado", string] => !!e[1])
      .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]));
    const [que, ultimo] = eventos[0] ?? [null, null];
    const quieta = ultimo ? contar(diaDe(ultimo)) : enPanel.dias;
    const ULTIMO = { visita: "Última visita", oferta: "Última oferta", interesado: "Último interesado" };
    const movimiento: Casa["movimiento"] = {
      dias: quieta,
      ultimo,
      que,
      texto: que ? `${ULTIMO[que]} ${haceDias(quieta)}` : quieta === 0 ? "Entró hoy" : `Nadie ha preguntado en ${plural(quieta, "día", "días")}`,
    };
    const vistaHacePoco = cuantas.hechas30 > 0 || porAnotar.some((v) => Date.parse(v.inicio) >= hace30);
    const ritmo: Casa["ritmo"] =
      enOferta(estado) && (vienen.length > 0 || ofertas.length > 0 || nuevos > 0) ? "se_mueve" : estado === "activa" && enPanel.dias > DIAS_FRIA && !vistaHacePoco ? "fria" : null;

    // --- Reserva ---
    const nota = reservas.get(c.id);
    const quienReservo = nota && clientes.get(nota.contacto_id);
    const elQueVaAdelante = quieren.find((x) => x.etapa === "negociando");
    const reserva: ReservaDeCasa | null =
      estado !== "reservada"
        ? null
        : nota && quienReservo
          ? { clienteId: quienReservo.id, cliente: nombres.get(quienReservo.id)!, anotada: true, desde: nota.created_at, hasta: nota.hasta, vencida: !!nota.hasta && nota.hasta < hoy }
          : { clienteId: elQueVaAdelante?.id ?? null, cliente: elQueVaAdelante ? nombres.get(elQueVaAdelante.id)! : null, anotada: false, desde: null, hasta: null, vencida: false };

    // --- Por qué ya no se ofrece ---
    // Una marca que no va con el estado de hoy es de antes: la casa cambió desde el sitio o desde el formulario.
    const marca = d.marcas?.get(c.id);
    const pausada = marca?.marca.startsWith("pausa.") ? marca : undefined;
    const pausa: Casa["pausa"] = estado === "inactiva" ? { motivo: pausada ? textoPausa(pausada.marca) : null, desde: pausada ? diaDe(pausada.desde) : null } : null;
    const cerroOtro: Casa["cerroOtro"] = cerrada(estado) && !cierre && marca?.marca === "cerro.otro_corredor" ? { desde: diaDe(marca.desde) } : null;

    // "Fotos sin mejorar" y "No está en el sitio" ayudan, pero no son algo que falte: se piden aparte.
    const paraRevisar = { id: c.id, codigo: c.codigo, titulo: c.titulo, estado, precio, zona: c.zona, descripcion: c.descripcion, fotos: c.fotos, mejoradas: c.mejoradas, habitaciones: c.habitaciones, tipo: c.tipo };
    const falta = problemasDeCasa({ ...paraRevisar, mejoradas: Math.max(1, c.mejoradas) }, false);
    const dueno = (duenosDe.get(c.id) ?? [])[0];

    const sinFrases: CasaSinFrases = {
      id: c.id,
      codigo: c.codigo,
      titulo: c.titulo,
      tipo: c.tipo,
      operacion,
      estado,
      zona: c.zona,
      canton: c.canton,
      precio,
      moneda,
      habitaciones: c.habitaciones,
      banos: numero(c.banos),
      m2_construccion: positivo(c.m2_construccion),
      m2_terreno: positivo(c.m2_terreno),
      url_e24: c.url_e24,
      created_at: c.created_at,
      updated_at: c.updated_at,
      fotos: c.fotos,
      mejoradas: c.mejoradas,
      portada: c.portada,
      enOferta: enOferta(estado),
      delSitio,
      publicada,
      enPanel,
      porM2,
      interesados,
      tambien: tambien.map(corto),
      perdidos: suyos.filter((x) => x.etapa === "perdido").map((x) => ({ id: x.id, nombre: nombres.get(x.id)!, motivo: x.motivo_perdida })),
      ofertas,
      mejoresOfertas,
      visitas: {
        ...cuantas,
        // `visitas` viene de la más nueva a la más vieja: la última de las que vienen es la más próxima.
        proxima: cortaVisita(vienen.at(-1)),
        ultima: cortaVisita(realizadas[0]),
        porAnotar: cortaVisita(porAnotar[0]),
        texto: textoVisitas(cuantas),
      },
      contactos: { total: llegaron.length, dias30: contactos30, texto: textoContactos(llegaron.length, contactos30, anuncio, primera !== undefined) },
      anuncio,
      dueno: dueno ? { id: dueno.id, nombre: dueno.nombre_anunciante, telefono: dueno.telefono, notas: dueno.notas, url: dueno.url } : null,
      falta,
      sugerencias: problemasDeCasa(paraRevisar, !!d.conSitio).filter((p) => !falta.includes(p)),
      sirve: { total: candidatos.length, sinProponer: d.propuestas === null ? null : candidatos.filter((x) => !hechas.has(`${x.id}:${c.id}`)).length },
      movimiento,
      ritmo,
      comision: { monto: comisionEstimada(precio ?? 0, d.comisionPct, operacion), moneda },
      reserva,
      cierre,
      pausa,
      cerroOtro,
    };
    const contexto = { ahora, zona, hoy, interesados: quieren, nuevos, ultimaOferta: ultimaOfertaDe.get(c.id) ?? null };
    return { ...sinFrases, situacion: situacionDeLaCasa(sinFrases, contexto), sigue: queSigueConLaCasa(sinFrases, contexto), comoVa: comoVaLaCasa(sinFrases, contexto) };
  });
}

// --- Los totales y la lista -------------------------------------------------------------------------------------------

/** Cerrada por ella y sin decir a quién ni en cuánto. La que cerró otro corredor no tiene nada que anotar. */
const faltaElCierre = (c: Casa) => cerrada(c.estado) && c.cierre === null && c.cerroOtro === null;

export type GrupoCasas = "oferta" | "fria" | "anuncio" | "falta" | "cierre" | "reserva";

/** Lo que pide atención en Mis casas. La cuenta y la lista salen de la misma regla: nunca dicen cosas distintas. */
export const GRUPOS_CASAS: { id: GrupoCasas; nombre: string; es: (c: Casa) => boolean }[] = [
  { id: "oferta", nombre: "Con oferta", es: (c) => c.enOferta && c.ofertas.length > 0 },
  { id: "fria", nombre: "Quietas", es: (c) => c.ritmo === "fria" },
  { id: "anuncio", nombre: "Sin anuncio o vencido", es: (c) => c.estado === "activa" && ["ninguno", "preparado", "pausado", "vencido"].includes(c.anuncio.situacion) },
  { id: "falta", nombre: "Les falta algo", es: (c) => c.enOferta && c.falta.length > 0 },
  { id: "reserva", nombre: "Reservadas sin saber por quién", es: (c) => c.reserva !== null && c.reserva.clienteId === null },
  { id: "cierre", nombre: "Falta anotar la venta", es: faltaElCierre },
];

export interface TotalesCasas {
  total: number;
  /** Activas y reservadas. */
  enOferta: number;
  activas: number;
  reservadas: number;
  pausadas: number;
  /** Vendidas y alquiladas, de siempre. */
  cerradas: number;
  /** Por la fecha del cierre anotado. */
  vendidasAnio: number;
  alquiladasAnio: number;
  /** Cerradas sin la venta anotada: no se sabe cuándo ni en cuánto, y por eso no entran en las de este año. */
  sinAnotar: number;
  /** Lo que suman los precios de las que están en oferta para vender, por moneda. */
  enVenta: Montos;
  /** Las rentas de un mes de las que están en oferta para alquilar. */
  enAlquiler: Montos;
  /** En oferta sin precio: no entran en las sumas. */
  sinPrecio: number;
  /** Lo que dejarían si se cierran todas al precio de lista. */
  comisionPosible: Montos;
  grupos: Record<GrupoCasas, number>;
}

export function totalesCasas(casas: Casa[], o: { ahora: Date; zona: string }): TotalesCasas {
  const ofrecidas = casas.filter((c) => c.enOferta);
  const anio = String(fechaLocal(o.ahora, o.zona).anio);
  const cerroEsteAnio = (estado: EstadoCasa) => casas.filter((c) => c.estado === estado && mesLocal(c.cierre?.fecha, o.zona)?.startsWith(anio)).length;
  const precios = (operacion: Casa["operacion"]) => sumar(ofrecidas.filter((c) => c.operacion === operacion).map((c) => ({ monto: c.precio ?? 0, moneda: c.moneda })));
  const cuantas = (estado: EstadoCasa) => casas.filter((c) => c.estado === estado).length;
  return {
    total: casas.length,
    enOferta: ofrecidas.length,
    activas: cuantas("activa"),
    reservadas: cuantas("reservada"),
    pausadas: cuantas("inactiva"),
    cerradas: cuantas("vendida") + cuantas("alquilada"),
    vendidasAnio: cerroEsteAnio("vendida"),
    alquiladasAnio: cerroEsteAnio("alquilada"),
    sinAnotar: casas.filter(faltaElCierre).length,
    enVenta: precios("venta"),
    enAlquiler: precios("alquiler"),
    sinPrecio: ofrecidas.filter((c) => c.precio === null).length,
    comisionPosible: sumar(ofrecidas.map((c) => c.comision)),
    grupos: Object.fromEntries(GRUPOS_CASAS.map((g) => [g.id, casas.filter(g.es).length])) as Record<GrupoCasas, number>,
  };
}

/** Lo que más importa primero: con oferta, la visita más cercana, las quietas (la que lleva más antes), las demás por fecha; al final pausadas y cerradas. */
export function ordenarPorImportancia(casas: Casa[]): Casa[] {
  const puesto = (c: Casa) => {
    if (cerrada(c.estado)) return 5;
    if (!c.enOferta) return 4;
    if (c.ofertas.length > 0) return 0;
    if (c.visitas.proxima) return 1;
    return c.ritmo === "fria" ? 2 : 3;
  };
  const fecha = (iso: string | undefined) => Date.parse(iso ?? "") || 0;
  return [...casas].sort((a, b) => {
    const p = puesto(a);
    if (p !== puesto(b)) return p - puesto(b);
    if (p === 1) return fecha(a.visitas.proxima?.inicio) - fecha(b.visitas.proxima?.inicio);
    if (p === 2) return b.movimiento.dias - a.movimiento.dias;
    if (p === 5) return fecha(b.cierre?.fecha) - fecha(a.cierre?.fecha);
    return fecha(b.created_at) - fecha(a.created_at);
  });
}
