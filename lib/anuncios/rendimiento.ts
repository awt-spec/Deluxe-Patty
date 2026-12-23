import { diasEntreFechas } from "../agenda/tiempo";
import { monedaDe, sumar, type Montos } from "../crm/dinero";
import type { AnuncioResumen } from "../datos/tipos";
import { comoSeCerro } from "./casa-cerrada";
import { quienEscribio, type LlegadaPorEnlace } from "./llegadas";
import { conSuFecha, vigencia, type VigenciaAnuncio } from "./vigencia";

// Cómo va cada anuncio de Encuentra24, armado por código: la tabla, las cifras del mes y una frase de qué hacer con cada uno.
// Solo cuenta quien escribió por el enlace de WhatsApp del anuncio; quien llama o usa el formulario de Encuentra24 no se sabe.

/** Faltando estos días o menos para vencer, ya hay que renovarlo. */
export const DIAS_POR_VENCER = 7;
/** Hasta aquí es "recién publicado". */
const DIAS_NUEVO = 7;
/** Sin que escriba nadie en estos días, conviene cambiarlo. */
export const DIAS_SIN_CONTACTOS = 14;
const VISITAS_SIN_OFERTA = 3;
/** Las que siguen en pie o ya se hicieron. */
export const VISITA_CUENTA = ["agendada", "confirmada", "realizada"];

export interface AnuncioGuardado {
  id: string;
  referencia: string;
  titulo: string | null;
  url: string | null;
  estado: AnuncioResumen["estado"];
  publicado_en: string | null;
  vence_en: string | null;
  propiedad_id: string | null;
}

export interface CasaDeAnuncio {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  operacion: string;
  precio: number | null;
  moneda: string | null;
  url_e24: string | null;
  /** Su primera foto (la mejorada, si la hay). */
  portada: string | null;
}

export interface ClienteDeAnuncio {
  id: string;
  /** El anuncio que lo trajo (el primero por el que escribió). */
  anuncio_id: string | null;
  etapa: string;
  created_at: string;
  cierre_comision: number | null;
  cierre_moneda: string | null;
  cierre_at: string | null;
}

export interface DatosRendimiento<C extends ClienteDeAnuncio> {
  /** Todos, también los que ya quitó: lo que dejaron sigue contando. */
  anuncios: AnuncioGuardado[];
  casas: CasaDeAnuncio[];
  clientes: C[];
  llegadas: LlegadaPorEnlace[];
  visitas: { contacto_id: string; propiedad_id: string | null; estado: string }[];
  /** El día del corredor ("2026-12-23") y desde cuándo son "los últimos 30 días". */
  hoy: string;
  desde: Date;
}

export interface Diagnostico {
  tipo:
    | "quitar"
    | "no_publicar"
    | "vencido"
    | "por_publicar"
    | "pausado"
    | "casa_pausada"
    | "va_bien"
    | "reciente"
    | "esperando"
    | "nadie_escribe"
    | "sin_nuevos"
    | "poco"
    | "sin_visitas"
    | "sin_ofertas"
    | "sigue";
  texto: string;
  tono: "verde" | "ambar" | "rojo" | "gris";
}

export interface RendimientoAnuncio<C extends ClienteDeAnuncio = ClienteDeAnuncio> {
  id: string;
  referencia: string;
  /** El título del anuncio; si no tiene, el de la casa o la referencia. */
  nombre: string;
  url: string | null;
  estado: AnuncioGuardado["estado"];
  casa: CasaDeAnuncio | null;
  /** Días desde que se publicó; null si no se sabe o todavía no se publica. */
  dias: number | null;
  escribieron: number;
  escribieron30: number;
  conVisita: number;
  /** Lo que sigue cuenta solo en el anuncio que trajo al cliente: un cierre no se cuenta dos veces. */
  negociando: number;
  cerraron: number;
  comision: Montos;
  vence_en: string | null;
  vigencia: VigenciaAnuncio;
  diagnostico: Diagnostico;
  /** Los que escribieron por él. */
  clientes: C[];
}

/** De los últimos 30 días, menos `publicados` (los que están en Encuentra24 ahora). */
export interface CifrasAnuncios {
  publicados: number;
  /** Personas distintas: quien escribió por dos anuncios cuenta una vez. */
  escribieron: number;
  /** De esas, las que tienen visita a la casa del anuncio. */
  conVisita: number;
  /** Clientes que trajo un anuncio y cerraron en estos días, con su comisión. */
  cierres: number;
  comision: Montos;
}

export interface Rendimiento<C extends ClienteDeAnuncio> {
  /** Lo urgente primero y después los que más clientes traen. */
  anuncios: RendimientoAnuncio<C>[];
  quitados: RendimientoAnuncio<C>[];
  cifras: CifrasAnuncios;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const comisiones = (clientes: ClienteDeAnuncio[]) => sumar(clientes.map((c) => ({ monto: c.cierre_comision ?? 0, moneda: monedaDe(c.cierre_moneda) })));

/** Qué hacer con el anuncio, en una frase. Con pocos datos no se saca una conclusión. */
export function diagnosticoAnuncio(a: Omit<RendimientoAnuncio, "diagnostico" | "clientes">): Diagnostico {
  const cerrada = comoSeCerro(a.casa?.estado);
  if (cerrada && a.estado === "borrador") return { tipo: "no_publicar", texto: `Esta casa ya ${cerrada}: no publiques este anuncio`, tono: "gris" };
  if (cerrada) return { tipo: "quitar", texto: `Esta casa ya ${cerrada}: quita el anuncio de Encuentra24`, tono: "rojo" };
  if (a.estado === "borrador") return { tipo: "por_publicar", texto: "Falta publicarlo: todavía nadie lo ve", tono: "gris" };
  if (a.estado === "vencido") return { tipo: "vencido", texto: "Está vencido: nadie lo ve hasta que lo renueves", tono: "rojo" };
  if (a.estado === "pausado") return { tipo: "pausado", texto: "Está pausado: nadie lo ve hasta que lo reactives", tono: "gris" };
  if (a.casa?.estado === "inactiva") return { tipo: "casa_pausada", texto: "La casa está pausada en Mis casas y el anuncio sigue publicado", tono: "ambar" };

  if (a.negociando) return { tipo: "va_bien", texto: `Va bien: ${plural(a.negociando, "cliente está", "clientes están")} negociando`, tono: "verde" };
  if (a.cerraron) return { tipo: "va_bien", texto: `Va bien: ya dejó ${plural(a.cerraron, "cierre", "cierres")}`, tono: "verde" };
  if (a.dias !== null && a.dias < DIAS_NUEVO) return { tipo: "reciente", texto: "Recién publicado: dale unos días", tono: "gris" };
  if (!a.escribieron) {
    if (a.dias === null) return { tipo: "esperando", texto: "Todavía no escribe nadie por este anuncio", tono: "gris" };
    if (a.dias < DIAS_SIN_CONTACTOS) return { tipo: "esperando", texto: "Todavía no escribe nadie: dale dos semanas antes de cambiarlo", tono: "gris" };
    return { tipo: "nadie_escribe", texto: "Nadie escribe: cambia la primera foto o el título", tono: "ambar" };
  }
  if (!a.escribieron30) return { tipo: "sin_nuevos", texto: "Hace un mes que no escribe nadie: cambia la primera foto o el título", tono: "ambar" };
  if (a.escribieron <= 2) {
    return { tipo: "poco", texto: `${a.escribieron === 1 ? "Escribió 1 cliente" : "Escribieron 2 clientes"}: todavía es poco para sacar conclusiones`, tono: "gris" };
  }
  if (!a.conVisita) return { tipo: "sin_visitas", texto: "Escriben y no visitan: revisa el precio y qué tan rápido se contesta", tono: "ambar" };
  if (a.conVisita >= VISITAS_SIN_OFERTA) return { tipo: "sin_ofertas", texto: "Visitan y no ofrecen: revisa el precio", tono: "ambar" };
  return { tipo: "sigue", texto: "Escriben y visitan: pregúntales qué les pareció", tono: "verde" };
}

export const porVencer = (a: Pick<RendimientoAnuncio, "estado" | "vigencia">) => a.estado === "activo" && a.vigencia.dias !== null && a.vigencia.dias <= DIAS_POR_VENCER;

/** Lugar en la tabla: lo que pide algo hoy, los publicados y al final los que están quietos. */
function lugar(a: RendimientoAnuncio): number {
  if (a.diagnostico.tipo === "quitar") return 0;
  if (a.estado === "vencido") return 1;
  if (porVencer(a)) return 2;
  if (a.diagnostico.tipo === "por_publicar") return 3;
  return a.estado === "activo" ? 4 : 5;
}

export function rendimientoAnuncios<C extends ClienteDeAnuncio>(d: DatosRendimiento<C>): Rendimiento<C> {
  const casas = new Map(d.casas.map((c) => [c.id, c]));
  const escribieron = quienEscribio(d.anuncios, d.clientes, d.llegadas, d.desde);
  const visitaron = new Set(d.visitas.filter((v) => VISITA_CUENTA.includes(v.estado)).map((v) => `${v.contacto_id} ${v.propiedad_id}`));
  const ultimos = new Set<string>();
  const ultimosConVisita = new Set<string>();

  const filas = d.anuncios.map((a): RendimientoAnuncio<C> => {
    const casa = casas.get(a.propiedad_id ?? "") ?? null;
    const suyos = escribieron.get(a.id)!;
    const clientes = d.clientes.filter((c) => suyos.todos.has(c.id));
    const conVisita = clientes.filter((c) => visitaron.has(`${c.id} ${a.propiedad_id}`));
    for (const id of suyos.ultimos) ultimos.add(id);
    for (const c of conVisita) if (suyos.ultimos.has(c.id)) ultimosConVisita.add(c.id);
    const traidos = clientes.filter((c) => c.anuncio_id === a.id);
    const cerraron = traidos.filter((c) => c.etapa === "cerrado");
    // La tarea que marca los vencidos corre cada hora: si la fecha ya pasó, está vencido aunque la fila todavía diga activo.
    const estado = a.estado === "activo" ? conSuFecha(a.estado, a.vence_en, d.hoy) : a.estado;
    const fila = {
      id: a.id,
      referencia: a.referencia,
      nombre: a.titulo ?? casa?.titulo ?? `Anuncio ref. ${a.referencia}`,
      url: a.url,
      estado,
      casa,
      dias: a.publicado_en && estado !== "borrador" ? Math.max(0, diasEntreFechas(a.publicado_en.slice(0, 10), d.hoy)) : null,
      escribieron: clientes.length,
      escribieron30: suyos.ultimos.size,
      conVisita: conVisita.length,
      negociando: traidos.filter((c) => c.etapa === "negociando").length,
      cerraron: cerraron.length,
      comision: comisiones(cerraron),
      vence_en: a.vence_en,
      vigencia: vigencia(a.vence_en, d.hoy),
    };
    return { ...fila, diagnostico: diagnosticoAnuncio(fila), clientes };
  });

  const cierres = d.clientes.filter((c) => c.anuncio_id && c.etapa === "cerrado" && c.cierre_at && Date.parse(c.cierre_at) >= d.desde.getTime());
  return {
    anuncios: filas
      .filter((a) => a.estado !== "eliminado")
      .sort((a, b) => lugar(a) - lugar(b) || b.escribieron30 - a.escribieron30 || b.escribieron - a.escribieron || a.nombre.localeCompare(b.nombre, "es")),
    quitados: filas.filter((a) => a.estado === "eliminado"),
    cifras: {
      publicados: filas.filter((a) => a.estado === "activo").length,
      escribieron: ultimos.size,
      conVisita: ultimosConVisita.size,
      cierres: cierres.length,
      comision: comisiones(cierres),
    },
  };
}
