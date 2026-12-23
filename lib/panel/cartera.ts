import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fechaIso, fechaLocal } from "../agenda/tiempo";
import { armarCartera, type Cliente, type FilaCasa, type FilaCliente, type FilaUltimo, type FilaVisita } from "../crm/cartera";
import type { Corredor } from "../datos/tipos";
import { todas } from "../datos/todas";
import { puedeEsperar, sinContestarPorChat } from "./bandeja";
import { estadoDe, type UltimoMensaje } from "./bandeja-reglas";

export interface Cartera {
  /** Del que se movió más recientemente al más quieto. */
  clientes: Cliente[];
  casas: Map<string, FilaCasa>;
  /** Todas sus visitas, de la más nueva a la más vieja (también las canceladas). */
  visitas: FilaVisita[];
}

/**
 * Todos los clientes del corredor con lo que cada pantalla necesita (lib/crm/cartera.ts), en una sola tanda de consultas y con su
 * sesión (RLS). Con `cache` de React: si la piden dos partes de la misma pantalla, se lee una vez.
 */
export const carteraDe = cache(async (supabase: SupabaseClient, corredor: Corredor, momento?: Date): Promise<Cartera> => {
  const ahora = momento ?? new Date();
  type Chat = { id: string; contacto_id: string; estado: string; control: string; ultimo_mensaje_cliente_at: string | null; mensajes: UltimoMensaje[] | null };
  // Todas las filas, no solo las primeras 1.000: de aquí salen lo ganado y las cuentas de Inicio, Clientes y Resultados.
  const [clientes, casas, visitas, chats, borradores] = await Promise.all([
    todas<FilaCliente>("cartera_clientes", (desde, hasta) =>
      supabase
        .from("contactos")
        .select(
          "id, nombre, telefono, etapa, etapa_at, created_at, busca, origen, seguimiento_fecha, seguimiento_nota, motivo_perdida, ultima_actividad_at, oferta_monto, oferta_moneda, propiedad_interes_id, cierre_propiedad_id, cierre_precio, cierre_comision, cierre_moneda, cierre_at",
        )
        .eq("corredor_id", corredor.id)
        .eq("es_corredor", false)
        .order("id")
        .range(desde, hasta),
    ),
    todas<FilaCasa>("cartera_casas", (desde, hasta) =>
      supabase.from("propiedades").select("id, titulo, codigo, zona, precio, moneda, operacion, estado").eq("corredor_id", corredor.id).order("id").range(desde, hasta),
    ),
    todas<FilaVisita>("cartera_visitas", (desde, hasta) =>
      supabase.from("citas").select("id, contacto_id, propiedad_id, inicio, fin, estado").eq("corredor_id", corredor.id).order("inicio", { ascending: false }).order("id").range(desde, hasta),
    ),
    // El último mensaje de verdad de cada chat (los borradores no cuentan).
    todas<Chat>("cartera_chats", (desde, hasta) =>
      supabase
        .from("conversaciones")
        .select("id, contacto_id, estado, control, ultimo_mensaje_cliente_at, contactos!inner(es_corredor), mensajes(created_at, direccion, tipo, estado_entrega)")
        .eq("corredor_id", corredor.id)
        .eq("contactos.es_corredor", false)
        .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
        .order("created_at", { referencedTable: "mensajes", ascending: false })
        .limit(1, { referencedTable: "mensajes" })
        .order("id")
        .range(desde, hasta),
    ),
    todas<{ conversacion_id: string }>("cartera_borradores", (desde, hasta) =>
      supabase.from("mensajes").select("conversacion_id").eq("corredor_id", corredor.id).eq("estado_borrador", "pendiente").order("id").range(desde, hasta),
    ),
  ]);
  const conBorrador = new Set(borradores.map((m) => m.conversacion_id));
  // Un «gracias» no espera respuesta: la misma regla de Chats e Inicio, para que las tres pantallas cuenten lo mismo.
  const dudosos = chats.filter((c) => c.estado === "abierta" && !conBorrador.has(c.id) && puedeEsperar(c.mensajes?.[0] ?? null));
  const esperan = await sinContestarPorChat(supabase, corredor.id, dudosos.map((c) => c.id));

  const lista = armarCartera({
    clientes,
    casas,
    visitas,
    chats: chats.map((c): FilaUltimo => {
      const ultimo = c.mensajes?.[0] ?? null;
      const estado = estadoDe({ estado: c.estado, control: c.control, conBorrador: conBorrador.has(c.id), ultimo, sinContestar: esperan.get(c.id) ?? null }, ahora);
      return {
        contacto_id: c.contacto_id,
        conversacion_id: c.id,
        ultimo,
        espera: estado === "hablar" || estado === "respuesta" || estado === "sin_contestar" ? estado : null,
        escribio: c.ultimo_mensaje_cliente_at ?? null,
      };
    }),
    comisionPct: corredor.comision_pct,
    hoy: fechaIso(fechaLocal(ahora, corredor.zona_horaria)),
    ahora,
  });
  return {
    clientes: lista.sort((a, b) => Date.parse(b.ultimoMovimiento) - Date.parse(a.ultimoMovimiento)),
    casas: new Map(casas.map((c) => [c.id, c])),
    visitas,
  };
});
