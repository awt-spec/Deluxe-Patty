import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Corredor } from "../datos/tipos";
import { errorSeguro } from "../monitoreo/errores";
import { atencionDe } from "./atencion";

/**
 * Cuántas respuestas esperan el visto bueno en Revisar, de la misma lista que el menú, la campana y Cerebro de IA: una por cliente, sin
 * los que pidieron hablar con el corredor ni los chats archivados. El menú ya la pidió en esta carga: no se vuelve a leer la base.
 * `undefined` si no se pudo leer: no es lo mismo que «ninguna».
 */
export async function respuestasPorAprobar(supabase: SupabaseClient, corredor: Corredor): Promise<number | undefined> {
  try {
    return (await atencionDe(supabase, corredor)).filter((a) => a.tipo === "respuesta").length;
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_leer_ajustes", que: "por_revisar", corredorId: corredor.id, error: errorSeguro(e) }));
    return undefined;
  }
}
