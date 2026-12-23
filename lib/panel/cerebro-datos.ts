import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Corredor } from "../datos/tipos";
import { ErrorDatos } from "../monitoreo/errores";
import { esDePrueba } from "../simulador/calificar";
import type { MensajeSimulado } from "../simulador/estado";
import { preguntasParaRepetir, type PreguntaDeVerdad } from "../simulador/preguntas";
import type { ClienteDePrueba } from "../simulador/simulador";
import { PREFIJO_UBICACION } from "../sitio/ubicacion";
import {
  contarPatty,
  enBreve,
  esIntencion,
  hechosDe,
  porDia,
  preguntasDe,
  rangoCerebro,
  type CitaDePatty,
  type Hecho,
  type MensajeConTexto,
  type MensajeLeido,
  type PeriodoCerebro,
  type PersonaChat,
} from "./cerebro-cifras";
import { CORRECCIONES_EN_USO, huecosDeCasas, repartirSaber, type CasaDelSaber, type FilaConocimiento } from "./cerebro-saber";
import { queTanCompleta, type CuentasCerebro } from "./cerebro-vistas";
import { cuantosEn, enTramo } from "./periodos";
import { datosPuesta } from "./puesta";

// Lo que muestra el Cerebro de IA, leído con la sesión del corredor (RLS) y siempre por su corredor_id. Las cuentas están en
// cerebro-cifras.ts y cerebro-saber.ts. Si algo no se puede leer se lanza: una pantalla en cero se leería como "no hizo nada".

const DIA = 24 * 60 * 60_000;
/** La base entrega hasta 1.000 filas por pedido. */
const TANDA = 1000;
const MAX_MENSAJES = 10_000;

type Respuesta = { data: unknown; error: { code?: string; message: string } | null };

const uno = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

function filas<T>(r: Respuesta, que: string): T[] {
  if (r.error) throw new ErrorDatos(`cerebro (${que})`, r.error.code, r.error.message);
  return (r.data ?? []) as T[];
}

/** Pide de mil en mil hasta que se acaben. */
export async function porTandas<T>(pedir: (desde: number, hasta: number) => PromiseLike<Respuesta>, que: string, maximo = MAX_MENSAJES): Promise<T[]> {
  const todas: T[] = [];
  while (todas.length < maximo) {
    const tanda = filas<T>(await pedir(todas.length, todas.length + TANDA - 1), que);
    todas.push(...tanda);
    if (tanda.length < TANDA) break;
  }
  return todas;
}

const LIGERO = "id, conversacion_id, created_at, direccion, autor, intencion, estado_borrador, estado_entrega";
type ConChat = { conversaciones: { contactos: PersonaChat | PersonaChat[] | null } | null };
const personaDe = (c: ConChat["conversaciones"]) => uno(c?.contactos);

/**
 * Los mensajes con clientes: lo que se escribe con el propio corredor no cuenta, ni la respuesta que se retiró sola porque el cliente
 * volvió a escribir (lib/asistente/contexto.ts): esa el corredor no la vio, y saldría como que no la quiso mandar.
 */
const mensajes = (supabase: SupabaseClient, corredorId: string, columnas: string, desde: Date, hasta: Date) =>
  supabase
    .from("mensajes")
    .select(columnas)
    .eq("corredor_id", corredorId)
    .eq("conversaciones.contactos.es_corredor", false)
    .or("estado_borrador.is.null,estado_borrador.neq.descartado,wa_message_id.is.null")
    .gte("created_at", desde.toISOString())
    .lt("created_at", hasta.toISOString());

const leerLigeros = (supabase: SupabaseClient, corredorId: string, desde: Date, hasta: Date) =>
  porTandas<MensajeLeido>(
    (a, b) => mensajes(supabase, corredorId, `${LIGERO}, conversaciones!inner(contactos!inner(es_corredor))`, desde, hasta).order("created_at").order("id").range(a, b),
    "mensajes",
  );

const CON_TEXTO = `${LIGERO}, tipo, contenido, conversaciones!inner(contactos!inner(nombre, telefono, es_corredor))`;
const conCliente = (lista: (Omit<MensajeConTexto, "cliente"> & ConChat)[]): MensajeConTexto[] => lista.map(({ conversaciones, ...m }) => ({ ...m, cliente: personaDe(conversaciones) }));

/** Las visitas que salieron de un chat: las que agenda el corredor a mano no son trabajo de la asistente. */
async function leerCitas(supabase: SupabaseClient, corredorId: string, desde: Date): Promise<CitaDePatty[]> {
  type Fila = Omit<CitaDePatty, "cliente" | "casa"> & { contactos: PersonaChat | PersonaChat[] | null; propiedades: { titulo: string } | { titulo: string }[] | null };
  const lista = await porTandas<Fila>(
    (a, b) =>
      supabase
        .from("citas")
        .select("id, created_at, inicio, estado, conversacion_id, contactos(nombre, telefono), propiedades(titulo)")
        .eq("corredor_id", corredorId)
        .not("conversacion_id", "is", null)
        .gte("created_at", desde.toISOString())
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    "visitas",
  );
  return lista.map(({ contactos, propiedades, ...c }) => ({ ...c, cliente: uno(contactos), casa: uno(propiedades)?.titulo ?? null }));
}

const COLUMNAS_SABER = "id, tema, respuesta, estado, origen, veces, created_at, updated_at, conversacion_id, conversaciones(contactos(nombre, telefono))";
const conPersona = (lista: (Omit<FilaConocimiento, "cliente"> & ConChat)[]): FilaConocimiento[] => lista.map(({ conversaciones, ...k }) => ({ ...k, cliente: personaDe(conversaciones) }));

type FilaCasa = CasaDelSaber & { tipo: string; estado: string; precio: number | null; habitaciones: number | null; descripcion: string | null; fotos: unknown };

/** Todas las casas (una pregunta de zona puede ser de una pausada) y lo que les falta a las que están en oferta. */
async function leerCasas(supabase: SupabaseClient, corredorId: string) {
  const casas = await porTandas<FilaCasa>(
    (a, b) => supabase.from("propiedades").select("id, codigo, titulo, zona, tipo, estado, precio, habitaciones, descripcion, fotos").eq("corredor_id", corredorId).order("created_at", { ascending: false }).order("id").range(a, b),
    "casas",
  );
  return { casas, huecos: huecosDeCasas(casas.map(({ fotos, ...c }) => ({ ...c, fotos: Array.isArray(fotos) ? fotos.length : 0, mejoradas: 0 }))) };
}

const cuantas = async (pedido: PromiseLike<{ count: number | null; error: Respuesta["error"] }>, que: string) => {
  const { count, error } = await pedido;
  if (error) throw new ErrorDatos(`cerebro (${que})`, error.code, error.message);
  return count ?? 0;
};
const contarDe = (supabase: SupabaseClient, tabla: string, corredorId: string) => supabase.from(tabla).select("id", { count: "exact", head: true }).eq("corredor_id", corredorId);

/** Lo que dice la cabecera en las cuatro pestañas; las preguntas son las mismas del menú, la campana y el Inicio. */
export async function cuentasCerebro(supabase: SupabaseClient, corredorId: string): Promise<CuentasCerebro> {
  const [sabe, preguntas] = await Promise.all([
    cuantas(contarDe(supabase, "conocimiento", corredorId).eq("estado", "activo"), "lo que sabe"),
    cuantas(contarDe(supabase, "conocimiento", corredorId).eq("estado", "pendiente"), "preguntas"),
  ]);
  return { sabe, preguntas };
}

/** Cuántos mensajes hacia atrás se leen con su texto para armar «Lo último que hizo». */
const PARA_LO_ULTIMO = 60;

/** Lo último que contestó y salió tal como lo escribió: así suena hoy. */
export async function comoSuena(supabase: SupabaseClient, corredorId: string, ahora = new Date()): Promise<Hecho[]> {
  const tramo = { desde: new Date(ahora.getTime() - 30 * DIA), hasta: ahora };
  const leidos = await mensajes(supabase, corredorId, CON_TEXTO, tramo.desde, tramo.hasta).order("created_at", { ascending: false }).limit(PARA_LO_ULTIMO);
  const textos = conCliente(filas(leidos, "cómo contesta")).filter((m) => m.direccion === "entrante" || m.tipo === "texto");
  return hechosDe(textos, [], tramo)
    .filter((h) => h.contesto && h.que !== "corregida" && h.dijo)
    .slice(0, 2);
}

/** Resumen: qué hizo en el periodo contra el anterior, lo último, las preguntas para el corredor y qué tan completa está. */
export async function datosResumen(supabase: SupabaseClient, corredor: Corredor, periodo: PeriodoCerebro, ahora = new Date()) {
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const rango = rangoCerebro(periodo, ahora, zona);
  // Un día antes, para saber desde cuándo esperaba quien recibió la primera respuesta del tramo.
  const desde = new Date(rango.antes.desde.getTime() - DIA);
  const [ligeros, ultimos, citas, pendientes, { casas, huecos }, sabe, puesta] = await Promise.all([
    leerLigeros(supabase, corredor.id, desde, rango.hasta),
    mensajes(supabase, corredor.id, CON_TEXTO, new Date(rango.desde.getTime() - DIA), rango.hasta).order("created_at", { ascending: false }).limit(PARA_LO_ULTIMO),
    leerCitas(supabase, corredor.id, rango.antes.desde),
    supabase.from("conocimiento").select(COLUMNAS_SABER).eq("corredor_id", corredor.id).eq("estado", "pendiente").order("created_at", { ascending: false }).limit(TANDA),
    leerCasas(supabase, corredor.id),
    cuantas(contarDe(supabase, "conocimiento", corredor.id).eq("estado", "activo"), "lo que sabe"),
    datosPuesta(supabase, corredor),
  ]);
  const { preguntas } = repartirSaber(conPersona(filas(pendientes, "preguntas")), casas);
  const recientes = conCliente(filas(ultimos, "lo último"));
  return {
    zona,
    rango,
    actual: contarPatty(ligeros, rango),
    antes: contarPatty(ligeros, rango.antes),
    visitas: { actual: cuantosEn(citas, rango, (c) => c.created_at), antes: cuantosEn(citas, rango.antes, (c) => c.created_at) },
    dias: porDia(ligeros, rango, zona),
    preguntan: preguntasDe(ligeros, rango),
    ultimos: hechosDe(recientes, citas, rango),
    preguntas,
    sabe,
    completa: queTanCompleta({ puesta, sabe, casasConHuecos: huecos.length }),
  };
}

/** Lo que le preguntaron: cada mensaje de un cliente que ella entendió, y qué pasó después. */
export interface Preguntaron {
  id: string;
  de: string;
  cuando: string;
  conversacionId: string;
  cliente: PersonaChat | null;
  /** Lo que dijo, en una línea. */
  texto: string;
}

/** Las listas que abren las cifras del Resumen, completas. */
export async function datosActividad(supabase: SupabaseClient, corredor: Corredor, periodo: PeriodoCerebro, ahora = new Date()): Promise<{ zona: string; hechos: Hecho[]; preguntaron: Preguntaron[] }> {
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const rango = rangoCerebro(periodo, ahora, zona);
  const [leidos, citas] = await Promise.all([
    porTandas<Omit<MensajeConTexto, "cliente"> & ConChat>(
      (a, b) => mensajes(supabase, corredor.id, CON_TEXTO, new Date(rango.desde.getTime() - DIA), rango.hasta).order("created_at").order("id").range(a, b),
      "lo que hizo",
    ),
    leerCitas(supabase, corredor.id, rango.desde),
  ]);
  const lista = conCliente(leidos);
  return {
    zona,
    hechos: hechosDe(lista, citas, rango),
    preguntaron: lista
      .filter((m) => m.direccion === "entrante" && esIntencion(m.intencion) && enTramo(m.created_at, rango))
      .map((m) => ({ id: m.id, de: m.intencion!, cuando: m.created_at, conversacionId: m.conversacion_id, cliente: m.cliente, texto: enBreve(m) }))
      .reverse(),
  };
}

export interface Franja {
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
}

/** Enseñarle: lo que sabe, lo olvidado, las preguntas y lo que falta de las casas. */
export async function datosSaber(supabase: SupabaseClient, corredorId: string) {
  const [guardado, { casas, huecos }, franjas, correcciones] = await Promise.all([
    porTandas<Omit<FilaConocimiento, "cliente"> & ConChat>(
      (a, b) => supabase.from("conocimiento").select(COLUMNAS_SABER).eq("corredor_id", corredorId).order("updated_at", { ascending: false }).order("id").range(a, b),
      "lo que sabe",
    ),
    leerCasas(supabase, corredorId),
    supabase.from("horarios_visitas").select("dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredorId).order("dia_semana").limit(100),
    cuantas(contarDe(supabase, "correcciones", corredorId), "correcciones"),
  ]);
  return {
    ...repartirSaber(conPersona(guardado), casas),
    huecos,
    casas: casas.filter((c) => c.estado === "activa" || c.estado === "reservada").map(({ id, codigo, titulo }) => ({ id, codigo, titulo })),
    franjas: filas<Franja>(franjas, "horario"),
    correcciones,
  };
}

/** El mapa: lo que sabe, lo que pregunta y las correcciones que está usando. */
export async function datosMapa(supabase: SupabaseClient, corredorId: string) {
  const [saber, correcciones] = await Promise.all([
    datosSaber(supabase, corredorId),
    supabase.from("correcciones").select("corregido").eq("corredor_id", corredorId).order("created_at", { ascending: false }).limit(CORRECCIONES_EN_USO),
  ]);
  return { ...saber, correcciones: filas<{ corregido: string }>(correcciones, "correcciones").map((c) => c.corregido) };
}

export interface CorreccionLeida {
  id: string;
  original: string;
  corregido: string;
  created_at: string;
  /** El chat de donde salió; null si se corrigió en Probarla o ya no está. */
  conversacionId: string | null;
  cliente: PersonaChat | null;
  /** La escribió calificando una prueba. */
  dePrueba: boolean;
}

/** Las correcciones, de la más nueva a la más vieja, con el chat de cada una. */
export async function leerCorrecciones(supabase: SupabaseClient, corredorId: string): Promise<CorreccionLeida[]> {
  const [correcciones, corregidos] = await Promise.all([
    porTandas<Omit<CorreccionLeida, "conversacionId" | "cliente" | "dePrueba"> & { mensaje_id: string }>(
      (a, b) => supabase.from("correcciones").select("id, mensaje_id, original, corregido, created_at").eq("corredor_id", corredorId).order("created_at", { ascending: false }).order("id").range(a, b),
      "correcciones",
      TANDA,
    ),
    porTandas<{ id: string; conversacion_id: string } & ConChat>(
      (a, b) =>
        supabase
          .from("mensajes")
          .select("id, conversacion_id, conversaciones(contactos(nombre, telefono))")
          .eq("corredor_id", corredorId)
          .eq("estado_borrador", "corregido")
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      "mensajes corregidos",
      TANDA,
    ),
  ]);
  const chat = new Map(corregidos.map((m) => [m.id, m]));
  return correcciones.map(({ mensaje_id, ...c }) => {
    const m = chat.get(mensaje_id);
    return { ...c, conversacionId: m?.conversacion_id ?? null, cliente: m ? personaDe(m.conversaciones) : null, dePrueba: !m && esDePrueba(mensaje_id) };
  });
}

export interface CasaDeProbar {
  id: string;
  codigo: string;
  titulo: string;
  zona: string | null;
  foto: string | null;
}

export interface ClienteDeProbar {
  id: string;
  nombre: string | null;
  telefono: string;
  conversacionId: string;
  escribio: string | null;
}

const CLIENTES_DE_PROBAR = 200;
const MENSAJES_PARA_REPETIR = 200;

/** Probarla: las casas y los clientes para elegir, y preguntas de verdad para repetir. */
export async function datosProbarla(supabase: SupabaseClient, corredorId: string, ahora = new Date()): Promise<{ casas: CasaDeProbar[]; clientes: ClienteDeProbar[]; preguntas: PreguntaDeVerdad[] }> {
  type FilaChat = { id: string; ultimo_mensaje_cliente_at: string | null; contactos: (PersonaChat & { id: string }) | (PersonaChat & { id: string })[] | null };
  const [casas, chats, leidos, dudas] = await Promise.all([
    // Las mismas que se le dan al contestar: activas y reservadas.
    porTandas<CasaDeProbar>(
      (a, b) =>
        supabase
          .from("propiedades")
          .select("id, codigo, titulo, zona, foto:fotos->0->>url")
          .eq("corredor_id", corredorId)
          .in("estado", ["activa", "reservada"])
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      "casas",
    ),
    supabase
      .from("conversaciones")
      .select("id, ultimo_mensaje_cliente_at, contactos!inner(id, nombre, telefono, es_corredor)")
      .eq("corredor_id", corredorId)
      .eq("contactos.es_corredor", false)
      .order("ultimo_mensaje_cliente_at", { ascending: false, nullsFirst: false })
      .limit(CLIENTES_DE_PROBAR),
    mensajes(supabase, corredorId, "contenido, intencion, conversaciones!inner(contactos!inner(es_corredor))", new Date(ahora.getTime() - 60 * DIA), ahora)
      .eq("direccion", "entrante")
      .in("intencion", ["consulta_propiedad", "agendar_visita", "pasar_a_corredor"])
      .order("created_at", { ascending: false })
      .limit(MENSAJES_PARA_REPETIR),
    supabase.from("conocimiento").select("tema").eq("corredor_id", corredorId).eq("estado", "pendiente").order("created_at", { ascending: false }).limit(20),
  ]);
  const clientes = new Map<string, ClienteDeProbar>();
  for (const c of filas<FilaChat>(chats, "clientes")) {
    const persona = uno(c.contactos);
    if (persona && !clientes.has(persona.id)) clientes.set(persona.id, { id: persona.id, nombre: persona.nombre, telefono: persona.telefono, conversacionId: c.id, escribio: c.ultimo_mensaje_cliente_at });
  }
  return {
    casas,
    clientes: [...clientes.values()],
    preguntas: preguntasParaRepetir(
      filas<{ contenido: string | null; intencion: string | null }>(leidos, "preguntas de clientes").map((m) => ({ texto: m.contenido ?? "", intencion: m.intencion })),
      filas<{ tema: string }>(dudas, "lo que no supo")
        .map((d) => d.tema)
        .filter((tema) => !tema.startsWith(PREFIJO_UBICACION)),
    ),
  };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Lo que se le da de historial al contestar (lib/asistente/procesar.ts). */
const LO_QUE_RECUERDA = 20;

/** Lo que la asistente ya sabe de un cliente, para probar como si escribiera él; null si no es de este corredor. */
export async function clienteDePrueba(supabase: SupabaseClient, corredorId: string, id: string, ahora = new Date()): Promise<ClienteDePrueba | null> {
  if (!UUID.test(id)) return null;
  const [contacto] = filas<{ nombre: string | null }>(
    await supabase.from("contactos").select("nombre").eq("corredor_id", corredorId).eq("id", id).eq("es_corredor", false).limit(1),
    "cliente",
  );
  if (!contacto) return null;
  const [chats, citas] = await Promise.all([
    supabase.from("conversaciones").select("id").eq("corredor_id", corredorId).eq("contacto_id", id).order("ultimo_mensaje_cliente_at", { ascending: false, nullsFirst: false }).limit(1),
    supabase
      .from("citas")
      .select("inicio, fin, estado, propiedad_id")
      .eq("corredor_id", corredorId)
      .eq("contacto_id", id)
      .in("estado", ["agendada", "confirmada"])
      .gte("inicio", ahora.toISOString())
      .order("inicio")
      .limit(10),
  ]);
  const [chat] = filas<{ id: string }>(chats, "chat del cliente");
  const hablado = chat
    ? await supabase
        .from("mensajes")
        .select("direccion, autor, contenido, estado_borrador")
        .eq("corredor_id", corredorId)
        .eq("conversacion_id", chat.id)
        .order("created_at", { ascending: false })
        .limit(LO_QUE_RECUERDA)
    : { data: [], error: null };
  return {
    nombre: contacto.nombre,
    historial: filas<Omit<MensajeSimulado, "contenido"> & { contenido: string | null; estado_borrador: string | null }>(hablado, "lo que hablaron")
      // Lo que no se le mandó no lo leyó.
      .filter((m) => m.contenido && m.estado_borrador !== "pendiente" && m.estado_borrador !== "descartado")
      .map((m) => ({ direccion: m.direccion, autor: m.autor, contenido: m.contenido! }))
      .reverse(),
    citas: filas<ClienteDePrueba["citas"][number]>(citas, "visitas del cliente"),
  };
}
