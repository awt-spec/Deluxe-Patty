import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Dependencias } from "../asistente/contexto";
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
  /** Las respuestas que la asistente dejó sin mandar, de la más nueva a la más vieja. */
  porMandar: PorMandar[];
}

/** El chat y lo que tiene por mandar, con la sesión del corredor (RLS). null si no es suyo o no es de un cliente. */
export async function leerChatPropio(supabase: SupabaseClient, corredorId: string, id: string): Promise<ChatPropio | null> {
  if (!esCodigo(id)) return null;
  const [chat, mensajes] = await Promise.all([
    supabase
      .from("conversaciones")
      .select("id, estado, control, contactos!inner(id, nombre, telefono, ultima_actividad_at, es_corredor)")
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
  const fila = chat.data as unknown as (Pick<ChatPropio, "id" | "estado" | "control"> & { contactos: Cliente | Cliente[] }) | null;
  const cliente = fila && uno(fila.contactos);
  if (!fila || !cliente || cliente.es_corredor) return null;
  return { id: fila.id, estado: fila.estado, control: fila.control, cliente, porMandar: (mensajes.data ?? []) as PorMandar[] };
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
    // Archivado: con lo que se le escribió vuelve a la lista.
    if (chat.estado !== "abierta") await deps.repo.actualizarConversacion(corredor.id, chat.id, { estado: "abierta", control: "corredor" });
  });

/** Para el aviso cuando el mensaje salió y la base falló después. */
export const NO_LO_MANDES_OTRA_VEZ = "No lo mandes otra vez: salió, pero algo no se guardó y puede que el chat no se vea al día.";
