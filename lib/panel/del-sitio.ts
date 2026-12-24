import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todas } from "../datos/todas";

/**
 * Quiénes llegaron por el sitio web, o solo si `contactoId` llegó por ahí. La base no guarda «vino del sitio web»: lo dicen la visita que
 * pidió ahí (lib/sitio/publico.ts) y el mensaje que arma el botón de WhatsApp de cada casa del sitio. Con `origenCon` se dice igual en
 * la lista de Clientes, en la ficha y en Resultados.
 */
export async function delSitioWeb(supabase: SupabaseClient, corredorId: string, contactoId?: string): Promise<Set<string>> {
  const [pidieron, escribieron] = await Promise.all([
    todas<{ contacto_id: string }>("sitio_visitas", (desde, hasta) => {
      const q = supabase.from("actividades").select("contacto_id").eq("corredor_id", corredorId).ilike("texto", "Pidió la visita desde el sitio web%");
      return (contactoId ? q.eq("contacto_id", contactoId) : q).order("id").range(desde, hasta);
    }),
    todas<{ conversaciones: { contacto_id: string } }>("sitio_mensajes", (desde, hasta) => {
      const q = supabase.from("mensajes").select("conversaciones!inner(contacto_id)").eq("corredor_id", corredorId).eq("direccion", "entrante").ilike("contenido", "%que vi en su sitio web%");
      return (contactoId ? q.eq("conversaciones.contacto_id", contactoId) : q).order("id").range(desde, hasta);
    }),
  ]);
  return new Set([...pidieron.map((a) => a.contacto_id), ...escribieron.map((m) => m.conversaciones.contacto_id)]);
}
