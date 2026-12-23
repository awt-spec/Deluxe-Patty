import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Franja } from "../agenda/disponibilidad";
import { COMO_FUE } from "../agenda/estado-visita";
import { etiquetaHorario } from "../agenda/formato";
import { rutaDelDia, type Parada, type RutaDelDia } from "../agenda/ruta";
import { aUtc, fechaDeIso, fechaIso, fechaLocal, semanaDe, sumarDias } from "../agenda/tiempo";
import type { TipoActividad } from "../crm/actividades";
import { tituloDeVisita } from "../crm/casas-historia";
import type { Moneda } from "../crm/dinero";
import type { Busca, Etapa } from "../crm/perfil";
import { todas } from "../datos/todas";
import type { Corredor, EstadoCita, Foto } from "../datos/tipos";
import { fotosPropias } from "../fotos/origen";
import { ErrorDatos } from "../monitoreo/errores";

export { resumenMes, type ResumenMes } from "../agenda/resumen-mes";

// Lo que leen las pantallas de la agenda, con la sesión del corredor (RLS). Salen las visitas de todos los estados: una que se hizo,
// se canceló o a la que no llegaron también es del día, y si desaparece parece que nunca se agendó.

export interface VisitaAnterior {
  id: string;
  inicio: string;
  estado: EstadoCita;
  /** El título de la casa. */
  casa: string | null;
  comoFue: string | null;
}

export interface VisitaAgenda {
  id: string;
  inicio: string;
  fin: string;
  estado: EstadoCita;
  notas: string | null;
  cliente: { id: string; nombre: string | null; telefono: string; etapa: Etapa; busca: Busca; notas: string | null; oferta_monto: number | null; oferta_moneda: Moneda };
  casa: {
    id: string;
    codigo: string;
    titulo: string;
    operacion: "venta" | "alquiler";
    precio: number | null;
    moneda: Moneda;
    habitaciones: number | null;
    banos: number | null;
    zona: string | null;
    canton: string | null;
    estado: string;
    portada: string | null;
  } | null;
  /** Su chat más reciente (/panel/conversaciones/<id>), aunque la visita no haya salido de ahí. */
  chat: string | null;
  /** Lo que el corredor contó de esta visita. */
  comoFue: string | null;
  /** Las otras visitas de este cliente antes de esta, la más reciente primero. */
  antes: VisitaAnterior[];
}

export interface Apartado {
  id: string;
  inicio: string;
  fin: string;
  motivo: string | null;
}

export interface Agenda {
  visitas: VisitaAgenda[];
  apartado: Apartado[];
  horarios: Franja[];
}

/** Un renglón de la Historia del cliente. */
export interface Renglon {
  tipo: TipoActividad;
  texto: string;
  autor: "corredor" | "asistente";
  cuando: string;
}

const DIA = 24 * 60 * 60_000;
/** Más viejas que esto ya no son "por hacer": se ven en la lista de visitas. */
const DIAS_POR_ANOTAR = 30;
/** Más separados que esto, dos renglones de la Historia no se anotaron juntos. */
const JUNTOS_MS = 60_000;

// --- Leer visitas ---------------------------------------------------------------------------------

interface Anotado {
  texto: string;
  created_at: string;
}
type OtraVisita = Pick<VisitaAgenda, "id" | "inicio" | "estado"> & { propiedades: { titulo: string } | null };
interface Fila extends Omit<VisitaAgenda, "cliente" | "casa" | "chat" | "comoFue" | "antes"> {
  conversacion_id: string | null;
  contactos: Omit<VisitaAgenda["cliente"], "busca"> & {
    busca: Busca | null;
    conversaciones: { id: string }[];
    visitas: OtraVisita[];
    comentarios: Anotado[];
    renglones: Anotado[];
    historia?: (Anotado & Pick<Renglon, "tipo" | "autor">)[];
  };
  propiedades: (Omit<NonNullable<VisitaAgenda["casa"]>, "portada"> & { portada: Foto | null }) | null;
}

const HISTORIA = ", historia:actividades(tipo, texto, autor, created_at)";
// De las fotos solo la primera: enteras, un mes de visitas pesa un megabyte. Siempre se guardan en su orden (ordenarFotos).
const columnas = (historia = "") =>
  `id, inicio, fin, estado, notas, conversacion_id,
   contactos(id, nombre, telefono, etapa, busca, notas, oferta_monto, oferta_moneda, conversaciones(id),
     visitas:citas(id, inicio, estado, propiedades(titulo)), comentarios:actividades(texto, created_at), renglones:actividades(texto, created_at)${historia}),
   propiedades(id, codigo, titulo, operacion, precio, moneda, habitaciones, banos, zona, canton, estado, portada:fotos->0)`.replace(/\s+/g, " ");

const citas = (supabase: SupabaseClient, corredor: Corredor, historia?: string) =>
  supabase
    .from("citas")
    .select(columnas(historia))
    .eq("corredor_id", corredor.id)
    .like("contactos.comentarios.texto", `${COMO_FUE}%`)
    .eq("contactos.renglones.tipo", "visita")
    .order("updated_at", { referencedTable: "contactos.conversaciones", ascending: false })
    .limit(1, { referencedTable: "contactos.conversaciones" });

const elMasNuevo = <T>(filas: T[], cuando: (f: T) => string) => [...filas].sort((a, b) => Date.parse(cuando(b)) - Date.parse(cuando(a)));

/**
 * De cuál visita habla un comentario, que en la Historia no lo dice: de la que nombra el renglón que se anotó con él («Fue a ver la
 * casa…», por su fecha o por su casa) y, si no hay renglón, de la última que ya había empezado.
 */
function deCual(comentario: Anotado, visitas: OtraVisita[], renglones: Anotado[], zona: string): OtraVisita | undefined {
  const t = Date.parse(comentario.created_at);
  const junto = elMasNuevo(renglones, (r) => r.created_at).find((r) => Date.parse(r.created_at) <= t);
  const renglon = junto && t - Date.parse(junto.created_at) <= JUNTOS_MS ? junto.texto : null;
  const porFecha = renglon ? visitas.find((v) => renglon.includes(etiquetaHorario(new Date(v.inicio), zona))) : undefined;
  if (porFecha) return porFecha;
  const seCancelo = renglon?.endsWith(" cancelada") ?? false;
  const empezadas = elMasNuevo(visitas, (v) => v.inicio).filter((v) => Date.parse(v.inicio) <= t && (v.estado === "cancelada") === seCancelo);
  const titulo = renglon && tituloDeVisita(renglon);
  return (renglon ? empezadas.find((v) => (v.propiedades?.titulo ?? null) === titulo) : undefined) ?? empezadas[0];
}

function aVisita({ conversacion_id, contactos, propiedades, ...v }: Fila, corredor: Corredor): VisitaAgenda {
  const { conversaciones, visitas, comentarios, renglones, historia: _, busca, ...cliente } = contactos;
  // Del más viejo al más nuevo: si se contó dos veces de la misma, queda lo último.
  const dicho = new Map(
    elMasNuevo(comentarios, (x) => x.created_at)
      .reverse()
      .map((x) => [deCual(x, visitas, renglones, corredor.zona_horaria)?.id, x.texto.slice(COMO_FUE.length)]),
  );
  // En la demo las fotos no son de su carpeta (igual que en sus casas y sus anuncios).
  const [foto] = propiedades?.portada ? (corredor.activo === false ? [propiedades.portada] : fotosPropias([propiedades.portada], corredor.id)) : [];
  return {
    ...v,
    cliente: { ...cliente, busca: busca ?? {} },
    casa: propiedades && { ...propiedades, portada: foto ? (foto.mejorada_url ?? foto.url) : null },
    chat: conversaciones[0]?.id ?? conversacion_id,
    comoFue: dicho.get(v.id) ?? null,
    antes: elMasNuevo(visitas, (o) => o.inicio)
      .filter((o) => Date.parse(o.inicio) < Date.parse(v.inicio))
      .map((o) => ({ id: o.id, inicio: o.inicio, estado: o.estado, casa: o.propiedades?.titulo ?? null, comoFue: dicho.get(o.id) ?? null })),
  };
}

function dia(fecha: string) {
  const f = fechaDeIso(fecha);
  if (!f) throw new Error("La fecha no existe");
  return f;
}

// --- Lo que piden las pantallas -------------------------------------------------------------------

/** `desde` y `hasta`: días del corredor (AAAA-MM-DD), los dos incluidos. Trae lo que toque esos días, también lo que cruza la medianoche. */
export async function leerAgenda(supabase: SupabaseClient, corredor: Corredor, desde: string, hasta: string): Promise<Agenda> {
  const zona = corredor.zona_horaria;
  const [inicio, fin] = [aUtc(dia(desde), 0, zona).toISOString(), aUtc(sumarDias(dia(hasta), 1), 0, zona).toISOString()];
  const [visitas, apartado, horarios] = await Promise.all([
    todas<Fila>("leerAgenda", (a, b) => citas(supabase, corredor).lt("inicio", fin).gt("fin", inicio).order("inicio").order("id").range(a, b)),
    todas<Apartado>("leerAgenda (apartado)", (a, b) =>
      supabase.from("bloqueos_agenda").select("id, inicio, fin, motivo").eq("corredor_id", corredor.id).lt("inicio", fin).gt("fin", inicio).order("inicio").order("id").range(a, b),
    ),
    todas<Franja>("leerAgenda (horario)", (a, b) =>
      supabase.from("horarios_visitas").select("dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredor.id).order("dia_semana").order("hora_inicio").order("id").range(a, b),
    ),
  ]);
  return { visitas: visitas.map((v) => aVisita(v, corredor)), apartado, horarios };
}

export interface MiDia extends Omit<Agenda, "visitas"> {
  ruta: RutaDelDia<VisitaAgenda>;
  /** De lunes a domingo; `visitas`, sin las canceladas. */
  semana: { fecha: string; visitas: number }[];
  /** De cualquier día: ya terminaron y no dicen cómo salieron. La más reciente primero. */
  porAnotar: VisitaAgenda[];
}

/** El día con su ruta, la semana en que cae (para la tira de días), lo apartado de esa semana y lo que falta anotar. */
export async function leerMiDia(supabase: SupabaseClient, corredor: Corredor, fecha: string, ahora = new Date()): Promise<MiDia> {
  const semana = semanaDe(fecha);
  const [agenda, sinAnotar] = await Promise.all([
    leerAgenda(supabase, corredor, semana[0]!, semana[6]!),
    citas(supabase, corredor)
      .in("estado", ["agendada", "confirmada"])
      .lte("fin", ahora.toISOString())
      .gt("fin", new Date(ahora.getTime() - DIAS_POR_ANOTAR * DIA).toISOString())
      .order("inicio", { ascending: false })
      .limit(50),
  ]);
  if (sinAnotar.error) throw new ErrorDatos("leerMiDia (por anotar)", sinAnotar.error.code, "");
  const { visitas, apartado, horarios } = agenda;
  const cuando = visitas.filter((v) => v.estado !== "cancelada").map((v) => fechaIso(fechaLocal(new Date(v.inicio), corredor.zona_horaria)));
  return {
    ruta: rutaDelDia({ fecha, corredor, ahora, ...agenda }),
    semana: semana.map((f) => ({ fecha: f, visitas: cuando.filter((c) => c === f).length })),
    porAnotar: (sinAnotar.data as unknown as Fila[]).map((v) => aVisita(v, corredor)),
    apartado,
    horarios,
  };
}

/** Una visita con su salida y lo último que pasó con ese cliente. null si no existe o es de otro corredor. */
export async function leerVisita(
  supabase: SupabaseClient,
  corredor: Corredor,
  id: string,
  ahora = new Date(),
): Promise<{ visita: VisitaAgenda; /** null si se canceló o no llegó: ya no está en la ruta. */ parada: Parada<VisitaAgenda> | null; historia: Renglon[] } | null> {
  const { data, error } = await citas(supabase, corredor, HISTORIA)
    .eq("id", id)
    .order("created_at", { referencedTable: "contactos.historia", ascending: false })
    .limit(5, { referencedTable: "contactos.historia" })
    .maybeSingle();
  if (error) throw new ErrorDatos("leerVisita", error.code, "");
  if (!data) return null;
  const fila = data as unknown as Fila;
  const fecha = fechaIso(fechaLocal(new Date(fila.inicio), corredor.zona_horaria));
  const agenda = await leerAgenda(supabase, corredor, fecha, fecha);
  return {
    visita: aVisita(fila, corredor),
    parada: rutaDelDia({ fecha, corredor, ahora, ...agenda }).paradas.find((p) => p.visita.id === id) ?? null,
    historia: (fila.contactos.historia ?? []).map(({ created_at, ...r }) => ({ ...r, cuando: created_at })),
  };
}
