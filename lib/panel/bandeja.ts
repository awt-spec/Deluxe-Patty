import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Etapa } from "../crm/perfil";
import { estadoDe, silencioDe, vistaDe, type ChatEnLista, type UltimoMensaje } from "./bandeja-reglas";

const DIA = 24 * 60 * 60_000;
type Contacto = { id: string; nombre: string | null; telefono: string; etapa: Etapa };

/**
 * Los chats con clientes, del más reciente al más viejo, cada uno con su último mensaje de verdad (los borradores no cuentan)
 * en la misma consulta: así ninguno queda sin vista previa por viejo que sea. Con la sesión del corredor (RLS).
 */
export async function bandejaDe(
  supabase: SupabaseClient,
  corredorId: string,
  { limite = 200, cerrados = false, ahora = new Date() }: { limite?: number; cerrados?: boolean; ahora?: Date } = {},
): Promise<ChatEnLista[]> {
  let consulta = supabase
    .from("conversaciones")
    .select(
      "id, estado, control, updated_at, ultimo_mensaje_cliente_at, contactos!inner(id, nombre, telefono, etapa, es_corredor), mensajes(contenido, direccion, autor, tipo, created_at, estado_entrega)",
    )
    .eq("corredor_id", corredorId)
    .eq("contactos.es_corredor", false)
    .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
    .order("updated_at", { ascending: false })
    .order("created_at", { referencedTable: "mensajes", ascending: false })
    .limit(1, { referencedTable: "mensajes" })
    .limit(limite);
  if (!cerrados) consulta = consulta.neq("estado", "cerrada");
  const [chats, borradores] = await Promise.all([
    consulta,
    supabase.from("mensajes").select("conversacion_id").eq("corredor_id", corredorId).eq("estado_borrador", "pendiente"),
  ]);
  const error = chats.error ?? borradores.error;
  if (error) throw error;
  const conBorrador = new Set((borradores.data ?? []).map((b) => b.conversacion_id as string));

  return (chats.data ?? [])
    .map((c): ChatEnLista => {
      const contacto = c.contactos as unknown as Contacto | Contacto[];
      const ultimo = ((c.mensajes ?? []) as UltimoMensaje[])[0] ?? null;
      const delCliente = c.ultimo_mensaje_cliente_at as string | null;
      return {
        id: c.id as string,
        contacto: Array.isArray(contacto) ? contacto[0]! : contacto,
        estado: estadoDe({ estado: c.estado as string, control: c.control as string, conBorrador: conBorrador.has(c.id as string), ultimo }, ahora),
        ultimo,
        vista: vistaDe(ultimo),
        cuando: ultimo?.created_at ?? (c.updated_at as string),
        abierto: !!delCliente && ahora.getTime() - Date.parse(delCliente) < DIA,
        silencio: silencioDe(ultimo, ahora),
      };
    })
    .sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
}
