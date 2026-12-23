import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fechaIso, fechaLocal } from "../agenda/tiempo";
import { armarCartera, type Cliente, type FilaCasa, type FilaCliente, type FilaUltimo, type FilaVisita } from "../crm/cartera";
import type { Corredor } from "../datos/tipos";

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
  const [clientes, casas, visitas, chats] = await Promise.all([
    supabase
      .from("contactos")
      .select(
        "id, nombre, telefono, etapa, etapa_at, created_at, busca, origen, seguimiento_fecha, seguimiento_nota, motivo_perdida, ultima_actividad_at, oferta_monto, oferta_moneda, propiedad_interes_id, cierre_propiedad_id, cierre_precio, cierre_comision, cierre_moneda, cierre_at",
      )
      .eq("corredor_id", corredor.id)
      .eq("es_corredor", false)
      .order("updated_at", { ascending: false })
      .limit(1000),
    supabase.from("propiedades").select("id, titulo, codigo, zona, precio, moneda, operacion, estado").eq("corredor_id", corredor.id).limit(1000),
    supabase
      .from("citas")
      .select("contacto_id, propiedad_id, inicio, estado")
      .eq("corredor_id", corredor.id)
      .order("inicio", { ascending: false })
      .limit(1000),
    // El último mensaje de verdad de cada chat (los borradores no cuentan).
    supabase
      .from("conversaciones")
      .select("id, contacto_id, contactos!inner(es_corredor), mensajes(created_at, direccion)")
      .eq("corredor_id", corredor.id)
      .eq("contactos.es_corredor", false)
      .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
      .order("updated_at", { ascending: false })
      .order("created_at", { referencedTable: "mensajes", ascending: false })
      .limit(1, { referencedTable: "mensajes" })
      .limit(1000),
  ]);
  const fallo = clientes.error ?? casas.error ?? visitas.error ?? chats.error;
  if (fallo) throw fallo;

  const lista = armarCartera({
    clientes: (clientes.data ?? []) as unknown as FilaCliente[],
    casas: (casas.data ?? []) as FilaCasa[],
    visitas: (visitas.data ?? []) as FilaVisita[],
    chats: (chats.data ?? []).map((c) => ({
      contacto_id: c.contacto_id as string,
      conversacion_id: c.id as string,
      ultimo: ((c.mensajes ?? []) as NonNullable<FilaUltimo["ultimo"]>[])[0] ?? null,
    })),
    comisionPct: corredor.comision_pct,
    hoy: fechaIso(fechaLocal(ahora, corredor.zona_horaria)),
    ahora,
  });
  return {
    clientes: lista.sort((a, b) => Date.parse(b.ultimoMovimiento) - Date.parse(a.ultimoMovimiento)),
    casas: new Map(((casas.data ?? []) as FilaCasa[]).map((c) => [c.id, c])),
    visitas: (visitas.data ?? []) as FilaVisita[],
  };
});
