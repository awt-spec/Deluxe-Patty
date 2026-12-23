import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TipoActividad } from "../crm/actividades";
import { monedaDe, type Moneda } from "../crm/dinero";
import type { Busca, Etapa } from "../crm/perfil";
import type { AccionPendiente, Corredor, Foto } from "../datos/tipos";
import { ErrorDatos } from "../monitoreo/errores";
import {
  cuerpoDe,
  entregaDe,
  escribioDespues,
  fueAtendido,
  huellaDe,
  impedimentoDe,
  pasaSinConfirmar,
  quePasaAlEnviar,
  quienContesta,
  sinContestarDe,
  tocaVisita,
  ventanaDe,
  type Autor,
  type ContextoAccion,
  type Cuerpo,
  type Entrega,
  type EstadoBorrador,
  type FilaMensaje,
  type QuienContesta,
  type VentanaChat,
} from "./chat-reglas";
import { ordenarFotos } from "./formularios";

// Todo lo que necesita la pantalla de un chat con un cliente, en una sola tanda de consultas y con la sesión del corredor (RLS). Las
// tarjetas de Revisar se leen con la misma función (`leerChats`), así las dos dicen lo mismo del mismo cliente.

/** Los que trae el chat al abrirse y cada tanda de «Ver anteriores». */
export const MENSAJES_POR_TANDA = 50;
/** Los que se miran para saber si hay algo nuevo: más atrás ya no cambia nada que importe. */
const MENSAJES_HUELLA = 15;

export interface MensajeChat {
  id: string;
  autor: Autor;
  cuando: string;
  cuerpo: Cuerpo;
  /** null si no se mandó, si lo escribió el cliente o si no se sabe. */
  entrega: Entrega | null;
  /** Una respuesta de la asistente que no salió. */
  descartado: boolean;
  /** El corredor la cambió antes de mandarla. */
  corregido: boolean;
}

export interface PropuestaChat {
  /** Para el campo `mensaje` de `aprobar` y `descartar`. */
  mensaje: string;
  texto: string;
  cuando: string;
  /** "También agenda su visita a … el …"; null si solo sale el mensaje. Si ella la está corrigiendo, `pasaCon`. */
  pasa: string | null;
  /** Si agenda o mueve una visita: la hora que el mensaje le confirma y qué va a pasar si ya no se la confirma. */
  visita: { inicio: string; zona: string; siNo: string } | null;
  /** Por qué ya no se puede mandar tal cual; null si se puede. */
  impedimento: string | null;
  /** Lo que entendió la asistente: "quiere agendar una visita". */
  entendio: string | null;
  /** El cliente escribió después (`despues`) y ella no lo tomó en cuenta: mandarla pide confirmar. */
  vieja: boolean;
  despues: MensajeChat[];
  /**
   * La propuesta de antes, si tocaba una visita y se retiró sola cuando llegó esta: que un "gracias" no se lleve por delante una
   * visita. `usarAnterior` la trae de vuelta.
   */
  anterior: { mensaje: string; texto: string; pasa: string } | null;
}

export interface Chat {
  id: string;
  cliente: { id: string; nombre: string | null; telefono: string; email: string | null; etapa: Etapa; origen: string | null; busca: Busca; notas: string | null };
  quien: { valor: QuienContesta; dice: string };
  ventana: VentanaChat;
  /** Del más viejo al más nuevo. La respuesta por aprobar va aparte, en `propuesta`. */
  mensajes: MensajeChat[];
  hayMas: boolean;
  /** Con qué pedir los anteriores (`mensajesAntes`); null si no hay más. */
  antes: string | null;
  propuesta: PropuestaChat | null;
  /** Lo que escribió el cliente y nadie ha contestado. */
  sinContestar: { cuantos: number; desde: string } | null;
  proximaVisita: { id: string; inicio: string; fin: string; confirmada: boolean; casa: string | null; zona: string | null } | null;
  /** La casa que le interesa. */
  casa: { id: string; titulo: string; codigo: string; zona: string | null; precio: number | null; moneda: Moneda; operacion: string; estado: string; foto: string | null } | null;
  /** Lo que ofreció por esa casa. */
  oferta: { monto: number; moneda: Moneda } | null;
  recordatorio: { fecha: string; nota: string | null } | null;
  /** Lo último de su Historia (notas, visitas, ofertas, etapas), de lo más nuevo a lo más viejo. */
  historia: { id: string; tipo: TipoActividad; texto: string; autor: "corredor" | "asistente"; cuando: string }[];
  /** Para saber si hay algo nuevo sin volver a leer todo: se compara con la que contesta `huellasDe`. */
  huella: string;
}

const ES_CODIGO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esCodigo = (v: unknown): v is string => typeof v === "string" && ES_CODIGO.test(v);

/** Lo que viene de otra tabla: según la relación, la base lo manda suelto o en una lista. */
export type Embebido<T> = T | T[] | null;
export const uno = <T,>(v: Embebido<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

type FilaHilo = Required<FilaMensaje> & { accion: AccionPendiente | null; intencion: string | null };

const COLUMNAS_MENSAJE = "id, direccion, autor, tipo, contenido, created_at, estado_borrador, estado_entrega, accion, intencion";

/** Qué quiso el cliente, en palabras, según lo clasificó la asistente. */
const ENTENDIO: Record<string, string> = {
  consulta_propiedad: "pregunta por una propiedad",
  agendar_visita: "quiere agendar una visita",
  pasar_a_corredor: "quiere hablar contigo",
  otro: "un saludo o comentario",
};

export function mensajeDe(m: Pick<FilaHilo, "id" | "autor" | "direccion" | "tipo" | "contenido" | "created_at"> & { estado_borrador?: EstadoBorrador | null; estado_entrega: Entrega | null }): MensajeChat {
  return {
    id: m.id,
    autor: m.autor,
    cuando: m.created_at,
    cuerpo: cuerpoDe(m),
    entrega: entregaDe(m),
    descartado: m.estado_borrador === "descartado",
    corregido: m.estado_borrador === "corregido",
  };
}

const corta = (t: string) => createHash("sha256").update(t).digest("base64url").slice(0, 16);
const cursorDe = (m: Pick<FilaHilo, "created_at" | "id"> | undefined): string | null => (m ? `${m.created_at}|${m.id}` : null);

/** Con qué casa y qué cita tiene que ver cada acción pendiente, para decirlo con nombre. Consulta solo si hay alguna. */
export async function contextosDe(
  supabase: SupabaseClient,
  corredor: Pick<Corredor, "id" | "zona_horaria">,
  acciones: (AccionPendiente | null)[],
): Promise<(a: AccionPendiente) => ContextoAccion> {
  const casas = new Set<string>();
  const citas = new Set<string>();
  for (const a of acciones) {
    if (a?.tipo === "crear_cita") {
      if (a.propiedad_id) casas.add(a.propiedad_id);
      if (a.reemplaza_cita_id) citas.add(a.reemplaza_cita_id);
    } else if (a) citas.add(a.cita_id);
  }
  const nada = Promise.resolve({ data: [], error: null });
  const [deCasas, deCitas] = await Promise.all([
    casas.size ? supabase.from("propiedades").select("id, titulo").eq("corredor_id", corredor.id).in("id", [...casas]) : nada,
    citas.size ? supabase.from("citas").select("id, inicio, propiedades(titulo)").eq("corredor_id", corredor.id).in("id", [...citas]) : nada,
  ]);
  const error = deCasas.error ?? deCitas.error;
  if (error) throw new ErrorDatos("leer_visita_de_la_respuesta", error.code, "");
  const titulos = new Map((deCasas.data as { id: string; titulo: string }[]).map((c) => [c.id, c.titulo]));
  const fechas = new Map((deCitas.data as unknown as { id: string; inicio: string; propiedades: Embebido<{ titulo: string }> }[]).map((c) => [c.id, c]));
  return (a) => {
    const cita = fechas.get((a.tipo === "crear_cita" ? a.reemplaza_cita_id : a.cita_id) ?? "");
    const casa = (a.tipo === "crear_cita" && titulos.get(a.propiedad_id ?? "")) || (cita ? uno(cita.propiedades)?.titulo : null);
    return { zona: corredor.zona_horaria, casa: casa ?? null, cita: cita?.inicio ?? null };
  };
}

/** La última propuesta retirada desde que se le contestó por última vez, si tocaba una visita que todavía se puede hacer. */
function anteriorConVisita(hilo: FilaHilo[], propuesta: FilaHilo, ahora: Date): FilaHilo | null {
  if (propuesta.accion) return null;
  for (const m of hilo) {
    if (m.direccion === "entrante") continue;
    if (m.estado_borrador !== "descartado") return null;
    if (!m.accion || Date.parse(m.created_at) >= Date.parse(propuesta.created_at)) continue;
    return tocaVisita(m.accion, ahora) ? m : null;
  }
  return null;
}

const alReves = (a: Pick<FilaHilo, "created_at" | "id">, b: Pick<FilaHilo, "created_at" | "id">) =>
  Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? 1 : -1);

/**
 * Los chats pedidos con todo lo de su cliente, en una consulta (las respuestas por aprobar van aparte de lo que ya se dijo), y otra solo
 * si alguna de esas respuestas toca una visita. Los que no son del corredor, o no son de un cliente, no vienen.
 */
export async function leerChats(
  supabase: SupabaseClient,
  corredor: Corredor,
  ids: string[],
  { mensajes = MENSAJES_POR_TANDA, historia = 30, ahora = new Date() }: { mensajes?: number; historia?: number; ahora?: Date } = {},
): Promise<Chat[]> {
  if (ids.length === 0) return [];
  // Los mensajes van dos veces y las dos con sobrenombre: si una no lo lleva, la base no aplica ni sus filtros ni su límite.
  const { data, error } = await supabase
    .from("conversaciones")
    .select(
      `id, estado, control, ultimo_mensaje_cliente_at,
       contactos!inner(id, nombre, telefono, email, origen, etapa, busca, notas, es_corredor, seguimiento_fecha, seguimiento_nota, oferta_monto, oferta_moneda,
         propiedades!contactos_propiedad_interes_fk(id, titulo, codigo, zona, precio, moneda, operacion, estado, fotos),
         citas(id, inicio, fin, estado, propiedades(titulo, zona)),
         actividades(id, tipo, texto, autor, created_at)),
       hilo:mensajes(${COLUMNAS_MENSAJE}),
       propuestas:mensajes(${COLUMNAS_MENSAJE})`,
    )
    .eq("corredor_id", corredor.id)
    .in("id", ids)
    .eq("contactos.es_corredor", false)
    .or("estado_borrador.is.null,estado_borrador.neq.pendiente", { referencedTable: "hilo" })
    .order("created_at", { referencedTable: "hilo", ascending: false })
    .order("id", { referencedTable: "hilo", ascending: false })
    // Uno de más para saber si hay anteriores.
    .limit(mensajes + 1, { referencedTable: "hilo" })
    .eq("propuestas.estado_borrador", "pendiente")
    .order("created_at", { referencedTable: "propuestas", ascending: false })
    .order("id", { referencedTable: "propuestas", ascending: false })
    .limit(MENSAJES_HUELLA, { referencedTable: "propuestas" })
    .in("contactos.citas.estado", ["agendada", "confirmada"])
    .gte("contactos.citas.fin", ahora.toISOString())
    .order("inicio", { referencedTable: "contactos.citas" })
    .limit(1, { referencedTable: "contactos.citas" })
    .order("created_at", { referencedTable: "contactos.actividades", ascending: false })
    .limit(historia, { referencedTable: "contactos.actividades" });
  if (error) throw new ErrorDatos("leer_chats", error.code, "");

  type FilaCasaChat = Omit<NonNullable<Chat["casa"]>, "precio" | "moneda" | "foto"> & { precio: number | string | null; moneda: string | null; fotos: Foto[] | null };
  type FilaCliente = Omit<Chat["cliente"], "busca"> & {
    busca: Busca | null;
    seguimiento_fecha: string | null;
    seguimiento_nota: string | null;
    oferta_monto: number | string | null;
    oferta_moneda: string | null;
    propiedades: Embebido<FilaCasaChat>;
    citas: { id: string; inicio: string; fin: string; estado: string; propiedades: Embebido<{ titulo: string; zona: string | null }> }[];
    actividades: { id: string; tipo: TipoActividad; texto: string; autor: "corredor" | "asistente"; created_at: string }[];
  };
  type Fila = { id: string; estado: string; control: string; ultimo_mensaje_cliente_at: string | null; contactos: Embebido<FilaCliente>; hilo: FilaHilo[]; propuestas: FilaHilo[] };
  const filas = (data ?? []) as unknown as Fila[];

  const conAnterior = filas.map((f) => {
    const propuesta = f.propuestas[0] ?? null;
    return { f, propuesta, anterior: propuesta ? anteriorConVisita(f.hilo, propuesta, ahora) : null };
  });
  const contexto = await contextosDe(supabase, corredor, conAnterior.flatMap((x) => [x.propuesta?.accion ?? null, x.anterior?.accion ?? null]));

  return conAnterior.flatMap(({ f, propuesta, anterior }): Chat[] => {
    const cliente = uno(f.contactos);
    if (!cliente) return [];
    const { propiedades, citas, actividades, seguimiento_fecha, seguimiento_nota, oferta_monto, oferta_moneda } = cliente;
    const ventana = ventanaDe(f.ultimo_mensaje_cliente_at, ahora, corredor.zona_horaria);
    const vistos = f.hilo.slice(0, mensajes);
    const hayMas = f.hilo.length > mensajes;
    const casa = uno(propiedades);
    const cita = citas[0];
    const despues = propuesta ? escribioDespues(propuesta.created_at, vistos) : [];
    const loQueDijo = propuesta ? vistos.find((m) => m.direccion === "entrante" && m.intencion && Date.parse(m.created_at) <= Date.parse(propuesta.created_at)) : undefined;
    return [
      {
        id: f.id,
        cliente: {
          id: cliente.id,
          nombre: cliente.nombre,
          telefono: cliente.telefono,
          email: cliente.email,
          etapa: cliente.etapa,
          origen: cliente.origen,
          busca: cliente.busca ?? {},
          notas: cliente.notas,
        },
        quien: quienContesta({ estado: f.estado, control: f.control, abierta: ventana.abierta }, corredor),
        ventana,
        mensajes: vistos.map(mensajeDe).reverse(),
        hayMas,
        antes: hayMas ? cursorDe(vistos.at(-1)) : null,
        propuesta: propuesta && {
          mensaje: propuesta.id,
          texto: propuesta.contenido ?? "",
          cuando: propuesta.created_at,
          pasa: propuesta.accion ? quePasaAlEnviar(propuesta.accion, contexto(propuesta.accion)) : null,
          visita:
            propuesta.accion?.tipo === "crear_cita"
              ? { inicio: propuesta.accion.inicio, zona: corredor.zona_horaria, siNo: pasaSinConfirmar(propuesta.accion, corredor.zona_horaria) }
              : null,
          impedimento: impedimentoDe(propuesta.accion, ventana, ahora),
          entendio: ENTENDIO[loQueDijo?.intencion ?? ""] ?? null,
          vieja: despues.length > 0,
          despues: despues.map(mensajeDe),
          anterior: anterior?.accion
            ? { mensaje: anterior.id, texto: anterior.contenido ?? "", pasa: quePasaAlEnviar(anterior.accion, contexto(anterior.accion)) ?? "" }
            : null,
        },
        sinContestar: sinContestarDe(vistos, actividades.find(fueAtendido)?.created_at ?? null, [corredor.nombre, corredor.nombre_asistente]),
        proximaVisita: cita
          ? { id: cita.id, inicio: cita.inicio, fin: cita.fin, confirmada: cita.estado === "confirmada", casa: uno(cita.propiedades)?.titulo ?? null, zona: uno(cita.propiedades)?.zona ?? null }
          : null,
        casa: casa && {
          id: casa.id,
          titulo: casa.titulo,
          codigo: casa.codigo,
          zona: casa.zona,
          precio: casa.precio === null ? null : Number(casa.precio),
          moneda: monedaDe(casa.moneda),
          operacion: casa.operacion,
          estado: casa.estado,
          foto: ordenarFotos(casa.fotos ?? [])[0]?.url ?? null,
        },
        oferta: Number(oferta_monto) > 0 ? { monto: Number(oferta_monto), moneda: monedaDe(oferta_moneda) } : null,
        recordatorio: seguimiento_fecha ? { fecha: seguimiento_fecha, nota: seguimiento_nota } : null,
        historia: actividades.map((a) => ({ id: a.id, tipo: a.tipo, texto: a.texto, autor: a.autor, cuando: a.created_at })),
        huella: corta(huellaDe(f, [...f.hilo, ...f.propuestas].sort(alReves).slice(0, MENSAJES_HUELLA))),
      },
    ];
  });
}

/** Un chat con un cliente, listo para la pantalla. null si no existe, no es suyo o no es de un cliente (la página contesta 404). */
export async function chatDe(supabase: SupabaseClient, corredor: Corredor, id: string, ahora = new Date()): Promise<Chat | null> {
  return esCodigo(id) ? ((await leerChats(supabase, corredor, [id], { ahora }))[0] ?? null) : null;
}

/** «Ver anteriores»: la tanda de antes de `antes` (el que trajo `chatDe` o la tanda pasada), del más viejo al más nuevo. */
export async function mensajesAntes(
  supabase: SupabaseClient,
  corredorId: string,
  conversacionId: string,
  antes: string,
  limite = MENSAJES_POR_TANDA,
): Promise<{ mensajes: MensajeChat[]; hayMas: boolean; antes: string | null }> {
  const [cuando = "", id] = antes.split("|");
  if (!esCodigo(conversacionId) || !esCodigo(id) || !/^[\d:.T+Z-]{20,40}$/.test(cuando) || Number.isNaN(Date.parse(cuando))) return { mensajes: [], hayMas: false, antes: null };
  const { data, error } = await supabase
    .from("mensajes")
    .select("id, direccion, autor, tipo, contenido, created_at, estado_borrador, estado_entrega")
    .eq("corredor_id", corredorId)
    .eq("conversacion_id", conversacionId)
    .or("estado_borrador.is.null,estado_borrador.neq.pendiente")
    .or(`created_at.lt."${cuando}",and(created_at.eq."${cuando}",id.lt.${id})`)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limite + 1);
  if (error) throw new ErrorDatos("leer_mensajes_anteriores", error.code, "");
  const filas = (data ?? []) as Required<FilaMensaje>[];
  const vistos = filas.slice(0, limite);
  const hayMas = filas.length > limite;
  return { mensajes: vistos.map(mensajeDe).reverse(), hayMas, antes: hayMas ? cursorDe(vistos.at(-1)) : null };
}

/**
 * Dos marcas cortas que cambian cuando hay algo nuevo: en ese chat y en la lista de chats. Son pocas filas y sin textos, para poder
 * preguntarlo cada 10 o 15 segundos.
 */
export async function huellasDe(supabase: SupabaseClient, corredorId: string, conversacionId: string | null): Promise<{ chat: string | null; lista: string }> {
  type Fila = { id: string; estado: string; control: string; mensajes: { id: string; estado_borrador: string | null; estado_entrega: string | null }[] };
  const [chat, lista] = await Promise.all([
    esCodigo(conversacionId)
      ? supabase
          .from("conversaciones")
          .select("id, estado, control, mensajes(id, estado_borrador, estado_entrega)")
          .eq("corredor_id", corredorId)
          .eq("id", conversacionId)
          .order("created_at", { referencedTable: "mensajes", ascending: false })
          .order("id", { referencedTable: "mensajes", ascending: false })
          .limit(MENSAJES_HUELLA, { referencedTable: "mensajes" })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("conversaciones")
      .select("id, estado, control, contactos!inner(es_corredor), mensajes(id, estado_borrador, estado_entrega)")
      .eq("corredor_id", corredorId)
      .eq("contactos.es_corredor", false)
      .order("updated_at", { ascending: false })
      .limit(20)
      .order("created_at", { referencedTable: "mensajes", ascending: false })
      .limit(1, { referencedTable: "mensajes" }),
  ]);
  const error = chat.error ?? lista.error;
  if (error) throw new ErrorDatos("leer_huellas_de_chats", error.code, "");
  const suyo = (chat.data as unknown as Fila[])[0];
  return {
    chat: suyo ? corta(huellaDe(suyo, suyo.mensajes)) : null,
    lista: corta(((lista.data ?? []) as unknown as Fila[]).map((c) => `${c.id}:${huellaDe(c, c.mensajes)}`).join("/")),
  };
}
