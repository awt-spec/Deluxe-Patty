import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { activa, notaComoFue, notaRecordatorio, YA_ESTABA, yaTermino } from "../agenda/estado-visita";
import { conPunto, duracionTexto, etiquetaHorario, horaConArticulo } from "../agenda/formato";
import { mensajeVisita, yaSeLeConfirmo, type DatosMensaje, type QueDecir } from "../agenda/mensaje-visita";
import { OCUPADO } from "../agenda/revisar-hora";
import { fechaIso, fechaLocal, sumarDias } from "../agenda/tiempo";
import type { Dependencias } from "../asistente/procesar";
import type { TipoActividad } from "../crm/actividades";
import { avanzarEtapa, type Etapa } from "../crm/perfil";
import type { Corredor, EstadoCita } from "../datos/tipos";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { escribirComoCorredor } from "./acciones";
import { claveEnvio, reclamarEnvio } from "./una-vez";

// Visitas que el corredor maneja desde el panel: agendar una a mano, moverla, confirmarla, cancelarla, decir cómo salió y corregirla.
// Las escribe el backend (la acción ya comprobó con la sesión que son suyas) y cada consulta filtra por corredor_id. Si el corredor
// lo pide, se le avisa al cliente por WhatsApp con un texto armado por el código. Cada cambio devuelve también cómo deshacerlo
// (`vuelta`), salvo que el cliente ya lo sepa: eso no se deshace a escondidas.

type Fila = Record<string, unknown>;
interface Cambio {
  antes: Fila;
  quedo: Fila;
}

/** Lo que hace falta para deshacer un cambio: solo se repone lo que siga como el cambio lo dejó. */
export interface Vuelta {
  visita: string;
  cliente: string;
  /** `antes: null` = la visita no existía: deshacer la quita. */
  cita: { antes: Fila | null; quedo: Fila };
  /** Etapa, recordatorio y último movimiento del cliente: cada uno se repone por su lado. */
  delCliente: Cambio[];
  /** Los renglones que se anotaron en la Historia. */
  historia: string[];
  /** Marcas de "un toque, un envío" (una-vez.ts): se sueltan para poder volver a pedir lo mismo. */
  marcas: string[];
  /** Lo que deshacer no quita, para decirlo ("Juan Pérez sigue en tus clientes."). */
  queda?: string;
}

export type ResultadoVisita = { ok: true; aviso: string; id?: string; vuelta?: Vuelta } | { ok: false; motivo: string };

const NO_ESTA: ResultadoVisita = { ok: false, motivo: "No encontré la visita." };
const YA_CAMBIO: ResultadoVisita = { ok: false, motivo: "La visita ya cambió." };
const CHOCA = "23P01";

/** Falló algo de alrededor (la Historia, la etapa): la visita ya quedó, así que no se corta, pero se sabe. */
function falla(corredor: Corredor, que: string, codigo: string | undefined) {
  reportarFalla("error_visita", { corredorId: corredor.id, error: errorSeguro(new ErrorDatos(que, codigo, "")) });
}

// --- Leer -----------------------------------------------------------------------------------------

interface Cita {
  id: string;
  contacto_id: string;
  propiedad_id: string | null;
  inicio: string;
  fin: string;
  estado: EstadoCita;
  notas: string | null;
  recordatorio_enviado_at: string | null;
  calendario_sincronizado_at: string | null;
  /** Cambia con cada escritura de la cita: dos pedidos que la leyeron igual comparten la marca de "mover". */
  updated_at: string;
  casa: string | null;
  cliente: { ultima_actividad_at: string | null; seguimiento_fecha: string | null; seguimiento_nota: string | null } | null;
}

const uno = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

async function leerCita(db: SupabaseClient, corredor: Corredor, id: string): Promise<Cita | null> {
  const { data, error } = await db
    .from("citas")
    .select(
      "id, contacto_id, propiedad_id, inicio, fin, estado, notas, recordatorio_enviado_at, calendario_sincronizado_at, updated_at, propiedades(titulo), contactos(ultima_actividad_at, seguimiento_fecha, seguimiento_nota)",
    )
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new ErrorDatos("leer visita", error.code, "");
  if (!data) return null;
  const { propiedades, contactos, ...f } = data as unknown as Omit<Cita, "casa" | "cliente"> & { propiedades?: { titulo: string } | { titulo: string }[]; contactos?: Cita["cliente"] };
  return { ...f, casa: uno(propiedades)?.titulo ?? null, cliente: uno(contactos) };
}

// --- Avisarle al cliente --------------------------------------------------------------------------

interface Aviso {
  texto: string;
  /** El cliente ya lo sabe (o pudo enterarse). */
  avisado: boolean;
}

/** null si no se pudo leer lo que ya se le escribió: sin saberlo, se le podría repetir. */
async function yaConfirmado(db: SupabaseClient, corredor: Corredor, conversacionId: string, inicio: Date): Promise<boolean | null> {
  const { data, error } = await db
    .from("mensajes")
    .select("contenido")
    .eq("corredor_id", corredor.id)
    .eq("conversacion_id", conversacionId)
    .eq("direccion", "saliente")
    .eq("autor", "corredor")
    .order("created_at", { ascending: false })
    .limit(30);
  return error ? null : yaSeLeConfirmo((data ?? []).map((m) => String(m.contenido)), inicio, corredor.zona_horaria);
}

async function avisar(deps: Dependencias, db: SupabaseClient, corredor: Corredor, contactoId: string, que: QueDecir, d: Pick<DatosMensaje, "inicio" | "antes" | "casa">): Promise<Aviso> {
  try {
    const { data: conv, error } = await db
      .from("conversaciones")
      .select("id")
      .eq("corredor_id", corredor.id)
      .eq("contacto_id", contactoId)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const sinChat: Aviso = { texto: " No le pude avisar: no pude abrir su chat.", avisado: false };
    if (error) return sinChat;
    if (!conv) return { texto: " No le avisé: no tiene chat de WhatsApp.", avisado: false };
    // Nunca dos veces el mismo «Le confirmo».
    if (que === "confirmar" || que === "agendar_confirmada") {
      const ya = await yaConfirmado(db, corredor, conv.id as string, d.inicio);
      if (ya === null) return sinChat;
      if (ya) return { texto: " Ya se lo habías confirmado.", avisado: true };
    }
    // Sin quitarle el chat a la asistente: si pregunta «¿Le queda bien?», ella atiende el «sí» y confirma la visita.
    const r = await escribirComoCorredor(deps, corredor, conv.id as string, mensajeVisita(que, { ...d, zona: corredor.zona_horaria, quien: corredor.nombre_contacto }), { tomarControl: false });
    if (!r.ok) return { texto: ` No le pude avisar: ${r.motivo}`, avisado: false };
    return { texto: r.sinAnotar ? " Le avisé por WhatsApp, pero no quedó anotado en su chat." : " Le avisé por WhatsApp.", avisado: true };
  } catch (e) {
    // La visita ya quedó guardada: ni se corta ni se afirma que el mensaje salió.
    reportarFalla("error_visita_aviso", { corredorId: corredor.id, error: errorSeguro(e) });
    return { texto: " No sé si le llegó el aviso: míralo en su chat.", avisado: true };
  }
}

// --- Anotar y deshacer ----------------------------------------------------------------------------

/** Las mismas columnas, como estaban. */
const como = (quedo: Fila, estaba: object): Fila => Object.fromEntries(Object.keys(quedo).map((k) => [k, (estaba as Fila)[k] ?? null]));

/** Un renglón por escritura: la Historia se ordena por la hora en que se anotó. `movimiento`: el último del cliente hasta ahora. */
async function anotar(db: SupabaseClient, corredor: Corredor, contactoId: string, movimiento: string | null | undefined, renglones: [TipoActividad, string][]) {
  const ids: string[] = [];
  let ultimo: string | null = null;
  for (const [tipo, texto] of renglones) {
    const { data, error } = await db
      .from("actividades")
      .insert({ corredor_id: corredor.id, contacto_id: contactoId, tipo, texto: texto.slice(0, 500), autor: "corredor" })
      .select("id, created_at")
      .single();
    if (error || !data) falla(corredor, "anotar en la Historia", error?.code);
    else {
      ids.push(data.id as string);
      ultimo = data.created_at as string;
    }
  }
  // Anotar algo mueve solo el último movimiento del cliente (disparador de la base).
  const movio: Cambio | null = ultimo && movimiento !== undefined ? { antes: { ultima_actividad_at: movimiento }, quedo: { ultima_actividad_at: ultimo } } : null;
  return { ids, movio };
}

const hay = <T>(v: T | null): v is T => v !== null;

const esInstante = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:/.test(v);
/** La base devuelve las fechas con otro formato que el que se le escribió: se comparan como instantes. */
const sigueAsi = (quedo: Fila, fila: object) =>
  Object.entries(quedo).every(([k, v]) => {
    const ahora = (fila as Fila)[k] ?? null;
    return ahora === v || (esInstante(ahora) && esInstante(v) && Date.parse(ahora) === Date.parse(v));
  });

/** Deja la visita, la Historia y al cliente como estaban, salvo lo que alguien haya cambiado después. */
export async function deshacerCambio(db: SupabaseClient, corredor: Corredor, v: Vuelta): Promise<ResultadoVisita> {
  const cita = await leerCita(db, corredor, v.visita);
  if (!cita) return NO_ESTA;
  if (!sigueAsi(v.cita.quedo, cita)) return { ok: false, motivo: "Esa visita ya cambió: revísala antes de deshacer." };
  // Ya está en su Google Calendar: borrarla aquí dejaría el evento huérfano allá; cancelada, se quita de los dos.
  const soloCancelar = !v.cita.antes && cita.calendario_sincronizado_at !== null;
  const tabla = db.from("citas");
  const { data, error } = await (v.cita.antes || soloCancelar ? tabla.update(v.cita.antes ?? { estado: "cancelada" }) : tabla.delete())
    .eq("corredor_id", corredor.id)
    .eq("id", v.visita)
    .eq("estado", cita.estado)
    .eq("inicio", cita.inicio)
    .select("id");
  if (error?.code === CHOCA) return { ok: false, motivo: "A la hora de antes ya hay otra visita." };
  if (error) throw new ErrorDatos("deshacer visita", error.code, "");
  if (!data?.length) return YA_CAMBIO;

  if (v.historia.length) {
    const r = await db.from("actividades").delete().eq("corredor_id", corredor.id).eq("contacto_id", v.cliente).in("id", v.historia);
    if (r.error) falla(corredor, "deshacer Historia", r.error.code);
  }
  if (v.delCliente.length) {
    const { data: cliente } = await db
      .from("contactos")
      .select("etapa, etapa_at, seguimiento_fecha, seguimiento_nota, ultima_actividad_at")
      .eq("corredor_id", corredor.id)
      .eq("id", v.cliente)
      .maybeSingle();
    const reponer = Object.assign({}, ...v.delCliente.filter((c) => cliente && sigueAsi(c.quedo, cliente)).map((c) => c.antes)) as Fila;
    if (Object.keys(reponer).length) {
      const r = await db.from("contactos").update(reponer).eq("corredor_id", corredor.id).eq("id", v.cliente);
      if (r.error) falla(corredor, "deshacer cliente", r.error.code);
    }
  }
  if (v.marcas.length) {
    const r = await db.from("alertas").delete().in("clave", v.marcas);
    if (r.error) falla(corredor, "soltar el envío", r.error.code);
  }
  return { ok: true, aviso: [v.cita.antes ? "Listo, quedó como estaba." : "Listo, quité la visita.", v.queda].filter(Boolean).join(" ") };
}

// --- Agendar --------------------------------------------------------------------------------------

export async function crearVisita(
  deps: Dependencias,
  db: SupabaseClient,
  corredor: Corredor,
  v: {
    contactoId: string;
    propiedadId: string | null;
    inicio: Date;
    minutos: number;
    avisarCliente: boolean;
    notas?: string | null;
    /** El cliente ya dijo que sí: nace confirmada y el aviso es un «Le confirmo», no una propuesta. */
    confirmada?: boolean;
  },
): Promise<ResultadoVisita> {
  const [{ data: cliente }, { data: casa }] = await Promise.all([
    db.from("contactos").select("etapa, etapa_at, ultima_actividad_at").eq("corredor_id", corredor.id).eq("id", v.contactoId).maybeSingle(),
    v.propiedadId ? db.from("propiedades").select("titulo").eq("corredor_id", corredor.id).eq("id", v.propiedadId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!cliente) return { ok: false, motivo: "No encontré a ese cliente." };
  if (v.propiedadId && !casa) return { ok: false, motivo: "No encontré esa casa." };

  const quedo = {
    inicio: v.inicio.toISOString(),
    fin: new Date(v.inicio.getTime() + v.minutos * 60_000).toISOString(),
    estado: v.confirmada ? "confirmada" : "agendada",
    propiedad_id: v.propiedadId,
    notas: v.notas ?? null,
  };
  const { data: nueva, error } = await db
    .from("citas")
    .insert({ corredor_id: corredor.id, contacto_id: v.contactoId, conversacion_id: null, ...quedo })
    .select("id")
    .single();
  if (error?.code === CHOCA) return { ok: false, motivo: OCUPADO };
  if (error || !nueva) throw new ErrorDatos("agendar visita", error?.code, "");

  // Agendar una visita lo lleva a la etapa "visita" si todavía no estaba más adelante; a uno perdido o cerrado no lo toca.
  let etapa: Cambio | null = null;
  if (avanzarEtapa(cliente.etapa as Etapa, "visita")) {
    const pasa = { etapa: "visita", etapa_at: new Date().toISOString() };
    const r = await db.from("contactos").update(pasa).eq("corredor_id", corredor.id).eq("id", v.contactoId).eq("etapa", cliente.etapa);
    if (r.error) falla(corredor, "etapa al agendar", r.error.code);
    else etapa = { antes: como(pasa, cliente), quedo: pasa };
  }

  const cuando = etiquetaHorario(v.inicio, corredor.zona_horaria);
  const titulo = casa ? (casa.titulo as string) : null;
  const { ids, movio } = await anotar(db, corredor, v.contactoId, cliente.ultima_actividad_at as string | null, [
    ["visita", `Visita agendada${titulo ? ` a ${titulo}` : ""} para el ${cuando}${v.confirmada ? ", ya confirmada" : ""}`],
  ]);
  const aviso = v.avisarCliente
    ? await avisar(deps, db, corredor, v.contactoId, v.confirmada ? "agendar_confirmada" : "proponer", { inicio: v.inicio, casa: titulo })
    : SIN_AVISO;
  const id = nueva.id as string;
  return {
    ok: true,
    id,
    aviso: `Visita agendada.${aviso.texto}`,
    ...(aviso.avisado ? {} : { vuelta: { visita: id, cliente: v.contactoId, cita: { antes: null, quedo }, delCliente: [etapa, movio].filter(hay), historia: ids, marcas: [] } }),
  };
}

const SIN_AVISO: Aviso = { texto: "", avisado: false };

// --- Mover ----------------------------------------------------------------------------------------

export async function moverVisita(
  deps: Dependencias,
  db: SupabaseClient,
  corredor: Corredor,
  citaId: string,
  inicio: Date,
  avisarCliente: boolean,
): Promise<ResultadoVisita> {
  const cita = await leerCita(db, corredor, citaId);
  if (!cita) return NO_ESTA;
  if (!activa(cita.estado)) return { ok: false, motivo: yaTermino(cita.estado, "mover") };
  const antes = new Date(cita.inicio);
  // Moverla a la hora que ya tiene (un doble toque en "Mover la visita"): no hay cambio ni aviso nuevo al cliente.
  if (antes.getTime() === inicio.getTime()) return { ok: true, aviso: "La visita ya está a esa hora." };
  // Dos pantallas que mueven la misma visita a la misma hora a la vez (cada una con su código de formulario) leen la
  // hora vieja las dos: la marca es de la visita, de la versión leída y de la hora nueva, así solo una la mueve y avisa.
  const pedido = `${cita.updated_at ?? ""}\n${antes.toISOString()}\n${inicio.toISOString()}`;
  const turno = await reclamarEnvio(db, "mover_visita", corredor.id, cita.id, pedido);
  if (!turno.primero) return { ok: true, aviso: "La visita ya está a esa hora." };
  // Otra hora, otra respuesta: vuelve a quedar por confirmar y el recordatorio sale de nuevo.
  const quedo = {
    inicio: inicio.toISOString(),
    fin: new Date(inicio.getTime() + (Date.parse(cita.fin) - antes.getTime())).toISOString(),
    estado: "agendada",
    recordatorio_enviado_at: null,
  };
  // La restricción de la base impide que quede encima de otra visita.
  const { data, error } = await db.from("citas").update(quedo).eq("corredor_id", corredor.id).eq("id", citaId).in("estado", ["agendada", "confirmada"]).select("id");
  if (error || data?.length === 0) {
    await turno.soltar();
    return error ? { ok: false, motivo: error.code === CHOCA ? OCUPADO : "No se pudo mover la visita. Inténtalo de nuevo." } : YA_CAMBIO;
  }
  const zona = corredor.zona_horaria;
  const { ids, movio } = await anotar(db, corredor, cita.contacto_id, cita.cliente?.ultima_actividad_at, [
    ["visita", `Visita movida del ${etiquetaHorario(antes, zona)} al ${etiquetaHorario(inicio, zona)}`],
  ]);
  const aviso = avisarCliente ? await avisar(deps, db, corredor, cita.contacto_id, "mover", { inicio, antes, casa: cita.casa }) : SIN_AVISO;
  return {
    ok: true,
    aviso: `Visita movida.${cita.estado === "confirmada" ? " Quedó por confirmar." : ""}${aviso.texto}`,
    ...(aviso.avisado
      ? {}
      : {
          vuelta: {
            visita: cita.id,
            cliente: cita.contacto_id,
            cita: { antes: como(quedo, cita), quedo },
            delCliente: [movio].filter(hay),
            historia: ids,
            marcas: [claveEnvio("mover_visita", corredor.id, cita.id, pedido)],
          },
        }),
  };
}

// --- Confirmar, cancelar y decir cómo salió -------------------------------------------------------

/** Un recordatorio para mañana, "¿Qué le pareció la casa?", si no tenía otro puesto. */
async function ponerRecordatorio(db: SupabaseClient, corredor: Corredor, cita: Cita): Promise<Cambio | null> {
  const quedo = {
    seguimiento_fecha: fechaIso(sumarDias(fechaLocal(new Date(), corredor.zona_horaria), 1)),
    seguimiento_nota: notaRecordatorio(cita.casa),
  };
  const { data, error } = await db.from("contactos").update(quedo).eq("corredor_id", corredor.id).eq("id", cita.contacto_id).is("seguimiento_fecha", null).select("id");
  if (error) falla(corredor, "recordatorio de la visita", error.code);
  return data?.length ? { antes: { seguimiento_fecha: null, seguimiento_nota: cita.cliente?.seguimiento_nota ?? null }, quedo } : null;
}

/** Cambia el recordatorio que se puso solo al anotar "Se hizo". Uno que escribió el corredor no se toca. */
async function cambiarRecordatorio(db: SupabaseClient, corredor: Corredor, cita: Cita, quedo: Fila): Promise<Cambio | null> {
  const nota = notaRecordatorio(cita.casa);
  if (!cita.cliente?.seguimiento_fecha || cita.cliente.seguimiento_nota !== nota) return null;
  const { data, error } = await db.from("contactos").update(quedo).eq("corredor_id", corredor.id).eq("id", cita.contacto_id).eq("seguimiento_nota", nota).select("id");
  if (error) falla(corredor, "recordatorio de la visita", error.code);
  return data?.length ? { antes: como(quedo, cita.cliente), quedo } : null;
}

const CON_RECORDATORIO = " Te dejé un recordatorio para mañana: preguntarle qué le pareció.";

export async function cambiarVisita(
  deps: Dependencias,
  db: SupabaseClient,
  corredor: Corredor,
  citaId: string,
  estado: "confirmada" | "cancelada" | "realizada" | "no_asistio",
  avisarCliente: boolean,
  comoFue: string | null = null,
): Promise<ResultadoVisita> {
  const cita = await leerCita(db, corredor, citaId);
  if (!cita) return NO_ESTA;
  if (!activa(cita.estado)) return { ok: false, motivo: yaTermino(cita.estado, estado) };
  if (!(await deps.repo.cambiarEstadoCita(corredor.id, citaId, estado))) {
    // Un doble toque en "Confirmar y avisarle": la primera ya la confirmó y le avisó; esta no vuelve a escribirle.
    const { data: ahora } = await db.from("citas").select("estado").eq("corredor_id", corredor.id).eq("id", citaId).maybeSingle();
    if (ahora?.estado !== estado) return YA_CAMBIO;
    return { ok: true, aviso: estado === "confirmada" && !avisarCliente ? "Esa visita ya estaba confirmada." : YA_ESTABA[estado] };
  }
  const cuando = etiquetaHorario(new Date(cita.inicio), corredor.zona_horaria);
  const deLaCasa = cita.casa ? ` a ${cita.casa}` : "";
  // Una que se anota antes de su hora lleva la fecha: sin ella, lo que se cuenta se le pegaría a la última que sí empezó.
  const antesDeHora = Date.parse(cita.inicio) > Date.now();
  const historia = {
    confirmada: `Visita${deLaCasa} confirmada para el ${cuando}`,
    cancelada: `Visita${deLaCasa} del ${cuando} cancelada`,
    realizada: antesDeHora ? corregida(cita, cuando, "se hizo antes de esa hora") : `Fue a ver la casa${cita.casa ? ` ${cita.casa}` : ""}`,
    no_asistio: antesDeHora ? corregida(cita, cuando, "no llegó") : `No llegó a la visita${deLaCasa}`,
  }[estado];
  const { ids, movio } = await anotar(db, corredor, cita.contacto_id, cita.cliente?.ultima_actividad_at, [
    ["visita", historia],
    ...(comoFue ? ([["nota", notaComoFue(comoFue)]] as [TipoActividad, string][]) : []),
  ]);
  const recordatorio = estado === "realizada" ? await ponerRecordatorio(db, corredor, cita) : null;
  // Que se hizo o que no llegó lo sabe el cliente: no hay qué escribirle.
  const que = estado === "confirmada" ? "confirmar" : estado === "cancelada" ? "cancelar" : null;
  const aviso = avisarCliente && que ? await avisar(deps, db, corredor, cita.contacto_id, que, { inicio: new Date(cita.inicio), casa: cita.casa }) : SIN_AVISO;
  const listo = { confirmada: "Visita confirmada.", cancelada: "Visita cancelada.", realizada: "Listo, la visita quedó hecha.", no_asistio: "Anotado: no llegó." };
  return {
    ok: true,
    aviso: `${listo[estado]}${aviso.texto}${recordatorio ? CON_RECORDATORIO : ""}`,
    ...(aviso.avisado
      ? {}
      : {
          vuelta: {
            visita: cita.id,
            cliente: cita.contacto_id,
            cita: { antes: { estado: cita.estado }, quedo: { estado } },
            delCliente: [recordatorio, movio].filter(hay),
            historia: ids,
            marcas: [],
          },
        }),
  };
}

/** El renglón que dice de cuál visita se habla: por su fecha se vuelve a encontrar lo que se contó de ella. */
const corregida = (cita: Cita, cuando: string, que: string) => `Visita${cita.casa ? ` a ${cita.casa}` : ""} del ${cuando}, corregida: ${que}`;

const EN_QUE_QUEDO: Record<EstadoCita, string> = {
  agendada: "sigue en pie, por confirmar",
  confirmada: "sigue en pie",
  cancelada: "se canceló",
  realizada: "se hizo",
  no_asistio: "no llegó",
};

/** Cambiar un resultado equivocado. Deja rastro en la Historia; la etapa del cliente no se toca y al cliente no se le escribe. */
export async function corregirVisita(db: SupabaseClient, corredor: Corredor, citaId: string, estado: EstadoCita, comoFue: string | null): Promise<ResultadoVisita> {
  const cita = await leerCita(db, corredor, citaId);
  if (!cita) return NO_ESTA;
  if (activa(cita.estado)) return { ok: false, motivo: "Esa visita todavía no tiene resultado que corregir." };
  const mismo = cita.estado === estado;
  if (mismo && !comoFue) return { ok: true, aviso: "Ya estaba así." };
  if (!mismo) {
    const { data, error } = await db.from("citas").update({ estado }).eq("corredor_id", corredor.id).eq("id", cita.id).eq("estado", cita.estado).select("id");
    if (error?.code === CHOCA) return { ok: false, motivo: "A esa hora ya hay otra visita: agéndala en otra hora." };
    if (error) throw new ErrorDatos("corregir visita", error.code, "");
    if (!data?.length) return YA_CAMBIO;
  }
  // El renglón sale siempre, también si solo se cuenta cómo fue: dice de cuál visita es, por si después tuvo otra.
  const que = !mismo ? `${EN_QUE_QUEDO[estado]} (antes decía «${EN_QUE_QUEDO[cita.estado]}»)` : estado === "realizada" ? "se contó cómo fue" : `${EN_QUE_QUEDO[estado]} (se contó por qué)`;
  const { ids, movio } = await anotar(db, corredor, cita.contacto_id, cita.cliente?.ultima_actividad_at, [
    ["visita", corregida(cita, etiquetaHorario(new Date(cita.inicio), corredor.zona_horaria), que)],
    ...(comoFue ? ([["nota", notaComoFue(comoFue)]] as [TipoActividad, string][]) : []),
  ]);
  const puesto = !mismo && estado === "realizada" ? await ponerRecordatorio(db, corredor, cita) : null;
  const quitado = !mismo && cita.estado === "realizada" ? await cambiarRecordatorio(db, corredor, cita, { seguimiento_fecha: null, seguimiento_nota: null }) : null;
  const aviso = mismo
    ? "Anotado en su Historia."
    : [
        `Corregido: ${EN_QUE_QUEDO[estado]}.`,
        puesto ? CON_RECORDATORIO : "",
        quitado ? " Quité el recordatorio de preguntarle qué le pareció." : "",
        activa(estado) ? " Al cliente no le escribí." : "",
      ].join("");
  return {
    ok: true,
    aviso,
    vuelta: { visita: cita.id, cliente: cita.contacto_id, cita: { antes: { estado: cita.estado }, quedo: { estado } }, delCliente: [puesto, quitado, movio].filter(hay), historia: ids, marcas: [] },
  };
}

// --- La nota, la casa y la duración ----------------------------------------------------------------

/** Lo que no viene no se toca. La casa ya la comprobó la acción; `id: null` la quita. */
export interface Detalle {
  notas?: string | null;
  casa?: { id: string; titulo: string } | { id: null; titulo: null };
  minutos?: number;
}

export async function guardarDetalle(db: SupabaseClient, corredor: Corredor, citaId: string, d: Detalle): Promise<ResultadoVisita> {
  const cita = await leerCita(db, corredor, citaId);
  if (!cita) return NO_ESTA;
  const inicio = new Date(cita.inicio);
  const fin = d.minutos === undefined ? new Date(cita.fin) : new Date(inicio.getTime() + d.minutos * 60_000);
  const cambia = {
    casa: d.casa !== undefined && d.casa.id !== cita.propiedad_id,
    dura: fin.getTime() !== Date.parse(cita.fin),
    nota: d.notas !== undefined && d.notas !== cita.notas,
  };
  const quedo: Fila = {
    ...(cambia.casa ? { propiedad_id: d.casa!.id } : {}),
    ...(cambia.dura ? { fin: fin.toISOString() } : {}),
    ...(cambia.nota ? { notas: d.notas } : {}),
  };
  if (Object.keys(quedo).length === 0) return { ok: true, aviso: "No había nada que cambiar." };
  // Con la hora leída: si otra pestaña la movió, la duración ya no saldría de ese inicio.
  const { data, error } = await db.from("citas").update(quedo).eq("corredor_id", corredor.id).eq("id", cita.id).eq("inicio", cita.inicio).select("id");
  if (error?.code === CHOCA) return { ok: false, motivo: OCUPADO };
  if (error) throw new ErrorDatos("guardar visita", error.code, "");
  if (!data?.length) return YA_CAMBIO;

  const zona = corredor.zona_horaria;
  const titulo = d.casa?.titulo ?? null;
  const { ids, movio } = await anotar(
    db,
    corredor,
    cita.contacto_id,
    cita.cliente?.ultima_actividad_at,
    cambia.casa ? [["visita", `La visita del ${etiquetaHorario(inicio, zona)} ${titulo ? `ahora es a ${titulo}` : "quedó sin casa"}${cita.casa ? ` (antes, ${cita.casa})` : ""}`]] : [],
  );
  // El recordatorio que se puso solo nombra la casa: que no le pregunten al cliente por la que no era.
  const recordatorio = cambia.casa ? await cambiarRecordatorio(db, corredor, cita, { seguimiento_nota: notaRecordatorio(titulo) }) : null;
  const aviso = [
    cambia.casa ? (titulo ? `Ahora es para ver ${titulo}.` : "La visita quedó sin casa.") : null,
    cambia.dura ? conPunto(`Ahora dura ${duracionTexto(d.minutos!)}: termina a ${horaConArticulo(fin, zona)}`) : null,
    cambia.nota ? (d.notas ? "Nota guardada." : "Nota quitada.") : null,
    cambia.casa && activa(cita.estado) && inicio.getTime() > Date.now() ? "Al cliente no le escribí." : null,
  ].filter(Boolean);
  return {
    ok: true,
    aviso: aviso.join(" "),
    vuelta: { visita: cita.id, cliente: cita.contacto_id, cita: { antes: como(quedo, cita), quedo }, delCliente: [recordatorio, movio].filter(hay), historia: ids, marcas: [] },
  };
}
