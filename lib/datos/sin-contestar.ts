import type { SupabaseClient } from "@supabase/supabase-js";
import { ErrorDatos } from "../monitoreo/errores";
import { GRACIA_MS, vistaDe, type ChatEnLista, type UltimoMensaje } from "../panel/bandeja-reglas";
import { sinContestarDe, type FilaMensaje } from "../panel/chat-reglas";

// Quién escribió y nadie le ha contestado: una sola cuenta para los chats, la campana, Inicio, Clientes y el plan de la mañana. No lleva
// `server-only` porque también la usa el repositorio, que corre en el worker.

type Embebido<T> = T | T[] | null;
const uno = <T,>(v: Embebido<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const DIA = 24 * 60 * 60_000;

/** Los códigos van en la dirección de la consulta, y una con cientos no pasa. */
export const enTandas = (ids: string[], de = 100): string[][] => Array.from({ length: Math.ceil(ids.length / de) }, (_, i) => ids.slice(i * de, (i + 1) * de));

/** Si lo último lo dijo ella (y le llegó), ya se sabe que el cliente no espera: solo se miran más atrás los demás. */
export const puedeEsperar = (ultimo: Pick<UltimoMensaje, "direccion" | "tipo" | "estado_entrega"> | null): boolean =>
  !!ultimo && (ultimo.direccion === "entrante" || ultimo.tipo === "plantilla" || ultimo.estado_entrega === "fallido");

/**
 * Cuántos mensajes del cliente siguen sin contestar en cada chat y desde cuándo. Los que no esperan nada, o solo se despidieron, no
 * vienen (`sinContestarDe`).
 */
export async function sinContestarPorChat(
  supabase: SupabaseClient,
  corredorId: string,
  ids: string[],
): Promise<Map<string, NonNullable<ChatEnLista["sinContestar"]>>> {
  const leidas = await Promise.all(
    enTandas(ids).map((tanda) =>
      supabase
        .from("conversaciones")
        .select(
          "id, corredores(nombre, nombre_asistente), contactos!inner(actividades(tipo, autor, created_at)), mensajes(direccion, tipo, contenido, estado_borrador, estado_entrega, created_at)",
        )
        .eq("corredor_id", corredorId)
        .in("id", tanda)
        .order("created_at", { referencedTable: "mensajes", ascending: false })
        .limit(30, { referencedTable: "mensajes" })
        // Lo que anota al llamarlo o escribirle por fuera (`fueAtendido`).
        .eq("contactos.actividades.autor", "corredor")
        .in("contactos.actividades.tipo", ["llamada", "mensaje", "otro"])
        .order("created_at", { referencedTable: "contactos.actividades", ascending: false })
        .limit(1, { referencedTable: "contactos.actividades" }),
    ),
  );
  type Fila = {
    id: string;
    corredores: Embebido<{ nombre: string | null; nombre_asistente: string | null }>;
    contactos: Embebido<{ actividades: { created_at: string }[] }>;
    mensajes: Pick<Required<FilaMensaje>, "direccion" | "tipo" | "contenido" | "estado_borrador" | "estado_entrega" | "created_at">[];
  };
  const esperan = new Map<string, NonNullable<ChatEnLista["sinContestar"]>>();
  for (const { data, error } of leidas) {
    if (error) throw new ErrorDatos("leer_sin_contestar", error.code, "");
    for (const c of (data ?? []) as unknown as Fila[]) {
      const ella = uno(c.corredores);
      const espera = sinContestarDe(c.mensajes, uno(c.contactos)?.actividades[0]?.created_at ?? null, [ella?.nombre, ella?.nombre_asistente]);
      if (espera) esperan.set(c.id, espera);
    }
  }
  return esperan;
}

export interface SinContestar {
  conversacionId: string;
  cliente: { nombre: string | null; telefono: string };
  /** Lo último que dijo, en una línea; null si lo último no fue suyo (una respuesta que no le llegó). */
  dijo: string | null;
  cuantos: number;
  desde: string;
}

/**
 * Los que escribieron en las últimas dos semanas y siguen sin respuesta, lo más reciente primero. No trae a quien pidió hablar con el
 * corredor (chat escalado). Primero se mira de quién es el último mensaje y solo esos se leen más atrás.
 */
export async function losSinContestar(supabase: SupabaseClient, corredorId: string, ahora: Date): Promise<SinContestar[]> {
  const { data, error } = await supabase
    .from("conversaciones")
    .select("id, contactos!inner(nombre, telefono, es_corredor), mensajes(contenido, direccion, autor, tipo, created_at, estado_entrega)")
    .eq("corredor_id", corredorId)
    .eq("estado", "abierta")
    .eq("contactos.es_corredor", false)
    .gte("ultimo_mensaje_cliente_at", new Date(ahora.getTime() - 14 * DIA).toISOString())
    .lt("ultimo_mensaje_cliente_at", new Date(ahora.getTime() - GRACIA_MS).toISOString())
    .or("estado_borrador.is.null,estado_borrador.in.(aprobado,corregido)", { referencedTable: "mensajes" })
    .order("ultimo_mensaje_cliente_at", { ascending: false })
    .order("created_at", { referencedTable: "mensajes", ascending: false })
    .limit(1, { referencedTable: "mensajes" })
    // Todos los de esas dos semanas (hasta lo que la base da de una vez): con menos, los que más llevan esperando eran los primeros en faltar.
    .limit(1000);
  if (error) throw new ErrorDatos("leer_sin_contestar", error.code, "");
  type Fila = { id: string; contactos: Embebido<SinContestar["cliente"]>; mensajes: UltimoMensaje[] };
  const dudosos = ((data ?? []) as unknown as Fila[]).filter((c) => puedeEsperar(c.mensajes[0] ?? null));
  const esperan = await sinContestarPorChat(supabase, corredorId, dudosos.map((c) => c.id));
  return dudosos.flatMap((c) => {
    const espera = esperan.get(c.id);
    const ultimo = c.mensajes[0]!;
    return espera ? [{ conversacionId: c.id, cliente: uno(c.contactos)!, dijo: ultimo.direccion === "entrante" ? vistaDe(ultimo) : null, ...espera }] : [];
  });
}
