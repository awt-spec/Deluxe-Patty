import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dependencias } from "../asistente/contexto";
import type { TipoActividad } from "../crm/actividades";
import type { AccionPendiente, Conversacion, Corredor } from "../datos/tipos";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { esCodigo, uno } from "./chat";
import { tocaVisita } from "./chat-reglas";

// Contestarle a un cliente resuelve lo que ese chat tenía esperando: la respuesta que propuso la asistente ya no hace falta y quien quería
// hablar con el corredor deja de esperar. Lo usan el chat, sus archivos y notas de voz, y mandarle una casa.

export interface PorMandar {
  id: string;
  contenido: string;
  accion: AccionPendiente | null;
  created_at: string;
}

export interface ChatPropio extends Pick<Conversacion, "id" | "estado" | "control"> {
  cliente: { id: string; nombre: string | null; telefono: string; ultima_actividad_at: string | null };
  /** Cuándo escribió por última vez: desde ahí cuentan las 24 horas de WhatsApp. */
  ultimo_mensaje_cliente_at: string | null;
  /** Las respuestas que la asistente dejó sin mandar, de la más nueva a la más vieja. */
  porMandar: PorMandar[];
}

/** El chat y lo que tiene por mandar, con la sesión del corredor (RLS). null si no es suyo o no es de un cliente. */
export async function leerChatPropio(supabase: SupabaseClient, corredorId: string, id: string): Promise<ChatPropio | null> {
  if (!esCodigo(id)) return null;
  const [chat, mensajes] = await Promise.all([
    supabase
      .from("conversaciones")
      .select("id, estado, control, ultimo_mensaje_cliente_at, contactos!inner(id, nombre, telefono, ultima_actividad_at, es_corredor)")
      .eq("corredor_id", corredorId)
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("mensajes")
      .select("id, contenido, accion, created_at")
      .eq("corredor_id", corredorId)
      .eq("conversacion_id", id)
      .eq("estado_borrador", "pendiente")
      .order("created_at", { ascending: false }),
  ]);
  const error = chat.error ?? mensajes.error;
  if (error) throw new ErrorDatos("leer el chat", error.code, "");
  type Cliente = ChatPropio["cliente"] & { es_corredor: boolean };
  const fila = chat.data as unknown as (Omit<ChatPropio, "cliente" | "porMandar"> & { contactos: Cliente | Cliente[] }) | null;
  const cliente = fila && uno(fila.contactos);
  if (!fila || !cliente || cliente.es_corredor) return null;
  const { id: suId, estado, control, ultimo_mensaje_cliente_at } = fila;
  return { id: suId, estado, control, ultimo_mensaje_cliente_at, cliente, porMandar: (mensajes.data ?? []) as PorMandar[] };
}

/** De lo que está por mandar, lo primero que toca una visita que todavía se puede hacer: quitarlo pide preguntar antes. */
export const conVisita = (chat: ChatPropio, ahora: Date) => chat.porMandar.find((p): p is PorMandar & { accion: AccionPendiente } => tocaVisita(p.accion, ahora)) ?? null;

/** Las quita de la fila sin mandarlas. No cuentan como corrección: no estaban mal, ya no hacen falta. */
export async function retirar(deps: Dependencias, corredorId: string, propuestas: Pick<PorMandar, "id">[]) {
  for (const p of propuestas) await deps.repo.resolverBorrador(corredorId, p.id, { estado_borrador: "descartado" });
}

/**
 * Lo que falta por guardar cuando el mensaje ya salió: si falla se registra y no se lanza, porque decir que no salió haría que lo mande
 * dos veces. false si algo no se guardó.
 */
export async function sinCortar(corredorId: string, hacer: () => Promise<unknown>): Promise<boolean> {
  try {
    await hacer();
    return true;
  } catch (error) {
    reportarFalla("error_resolver_chat", { corredorId, error: errorSeguro(error) });
    return false;
  }
}

/**
 * Ya se le contestó: se retira lo que estaba por mandar (`chat` se leyó antes de mandarle) y el chat sale de la fila, en manos del
 * corredor. `dejarVisitas`: las respuestas que tocan una visita se quedan, porque no se le preguntó. false si algo no se guardó.
 */
export const yaSeLeContesto = (deps: Dependencias, corredor: Corredor, chat: ChatPropio, { dejarVisitas = false, ahora = new Date() } = {}): Promise<boolean> =>
  sinCortar(corredor.id, async () => {
    await retirar(deps, corredor.id, dejarVisitas ? chat.porMandar.filter((p) => !tocaVisita(p.accion, ahora)) : chat.porMandar);
    // Quien quería hablar con el corredor ya habló con él. Uno archivado vuelve a la lista con quien lo llevaba (o con quien le escribió).
    if (chat.estado !== "abierta") await deps.repo.actualizarConversacion(corredor.id, chat.id, { estado: "abierta", ...(chat.estado === "escalada" && { control: "corredor" }) });
  });

/**
 * Quita de la Historia un renglón que el corredor acaba de dejar y le devuelve al cliente el último movimiento que tenía, si no ha habido
 * otro. `empieza`: así no se borra otra cosa con un formulario armado a mano.
 */
export async function quitarDeHistoria(admin: SupabaseClient, corredorId: string, contactoId: string, renglon: { id: string; tipo: TipoActividad; empieza: string }, movimiento: string): Promise<void> {
  const { data, error } = await admin
    .from("actividades")
    .delete()
    .eq("corredor_id", corredorId)
    .eq("contacto_id", contactoId)
    .eq("id", renglon.id)
    .eq("tipo", renglon.tipo)
    .eq("autor", "corredor")
    .like("texto", `${renglon.empieza}%`)
    .select("created_at")
    .maybeSingle();
  if (error) throw new ErrorDatos("quitar_de_la_historia", error.code, "");
  if (!data) return;
  const { error: alMover } = await admin
    .from("contactos")
    .update({ ultima_actividad_at: Number.isNaN(Date.parse(movimiento)) ? null : movimiento })
    .eq("corredor_id", corredorId)
    .eq("id", contactoId)
    .eq("ultima_actividad_at", data.created_at);
  if (alMover) throw new ErrorDatos("devolver_ultimo_movimiento", alMover.code, "");
}

/** Para el aviso cuando el mensaje salió y la base falló después. */
export const NO_LO_MANDES_OTRA_VEZ = "No lo mandes otra vez: salió, pero algo no se guardó y puede que el chat no se vea al día.";
