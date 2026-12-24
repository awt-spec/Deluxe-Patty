import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DatosLista, MasDelCliente } from "@/lib/crm/lista-clientes";
import { origenCon } from "@/lib/crm/perfil";
import { todas } from "@/lib/datos/todas";
import type { Corredor } from "@/lib/datos/tipos";
import { carteraDe } from "@/lib/panel/cartera";
import { delSitioWeb } from "@/lib/panel/del-sitio";

// Lo que la lista de Clientes necesita, con la sesión de la corredora (RLS): la cartera y, de cada uno, su correo, sus notas, lo último
// que se escribieron y lo último que se anotó. Todo a la vez y todas las filas.

/** Lo que la agenda anota sola con «visita» (agendada, movida, cancelada, no llegó) no es verse con él: eso sale de las visitas hechas. */
export const VISITA_DE_AGENDA = "^(la visita|visita|no lleg|fue a ver)";

export async function datosDeLaLista(supabase: SupabaseClient, corredor: Corredor, ahora: Date): Promise<DatosLista> {
  type Ficha = { id: string; email: string | null; notas: string | null; actividades: { tipo: string; created_at: string }[] | null };
  type Chat = { contacto_id: string; ultimo_mensaje_cliente_at: string | null; mensajes: { created_at: string; direccion: string; autor: string }[] | null };
  const [cartera, fichas, chats, enOferta, delSitio] = await Promise.all([
    carteraDe(supabase, corredor, ahora),
    todas<Ficha>("lista_clientes", (desde, hasta) =>
      supabase
        .from("contactos")
        .select("id, email, notas, actividades(tipo, created_at)")
        .eq("corredor_id", corredor.id)
        .eq("es_corredor", false)
        .or(`tipo.in.(llamada,mensaje,correo),and(tipo.eq.visita,texto.not.imatch."${VISITA_DE_AGENDA}")`, { referencedTable: "actividades" })
        .order("created_at", { referencedTable: "actividades", ascending: false })
        .limit(1, { referencedTable: "actividades" })
        .order("id")
        .range(desde, hasta),
    ),
    // Lo último que se escribieron de verdad: lo que espera el visto bueno todavía no salió.
    todas<Chat>("lista_chats", (desde, hasta) =>
      supabase
        .from("conversaciones")
        .select("contacto_id, ultimo_mensaje_cliente_at, mensajes(created_at, direccion, autor)")
        .eq("corredor_id", corredor.id)
        .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
        .order("created_at", { referencedTable: "mensajes", ascending: false })
        .limit(1, { referencedTable: "mensajes" })
        .order("id")
        .range(desde, hasta),
    ),
    todas<DatosLista["enOferta"][number]>("lista_casas", (desde, hasta) =>
      supabase.from("propiedades").select("id, operacion, tipo, precio, moneda, zona, canton, habitaciones").eq("corredor_id", corredor.id).eq("estado", "activa").order("id").range(desde, hasta),
    ),
    delSitioWeb(supabase, corredor.id),
  ]);
  const clientes = cartera.clientes.map((c) => ({ ...c, origen: origenCon(c.origen, delSitio.has(c.id)) }));
  const chatDe = new Map(chats.map((c) => [c.contacto_id, c]));
  const mas = new Map<string, MasDelCliente>(
    fichas.map((f) => {
      const chat = chatDe.get(f.id);
      const m = chat?.mensajes?.[0];
      const a = f.actividades?.[0];
      return [
        f.id,
        {
          email: f.email,
          notas: f.notas,
          mensaje: m ? { cuando: m.created_at, de: m.direccion === "entrante" ? "cliente" : m.autor === "corredor" ? "corredor" : "asistente" } : null,
          anotado: a ? { cuando: a.created_at, tipo: a.tipo } : null,
          escribio: chat?.ultimo_mensaje_cliente_at ?? null,
        },
      ];
    }),
  );
  return { ...cartera, clientes, mas, enOferta, ahora, zona: corredor.zona_horaria, asistente: corredor.nombre_asistente ?? "Patty" };
}
