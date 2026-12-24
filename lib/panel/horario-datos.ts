import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { zonaConocida } from "../agenda/zonas";
import type { Corredor } from "../datos/tipos";
import { errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import type { Franja } from "./formularios";
import type { RatoApartado } from "./horario-reglas";
import { comoSeLlama } from "./visita-reglas";

// Lo que se lee para Mi horario (sus tres partes), con la sesión de quien vende. Lo que no se pudo leer llega como null: la pantalla lo
// dice en su lugar y lo demás sigue sirviendo.

/** Una visita en pie, para ver si cae en un rato apartado. */
export interface VisitaEnPie {
  id: string;
  inicio: string;
  fin: string;
  quien: string;
}

export interface MiHorario {
  franjas: Franja[] | null;
  apartado: RatoApartado[] | null;
  visitas: VisitaEnPie[] | null;
}

export async function leerMiHorario(supabase: SupabaseClient, corredor: Pick<Corredor, "id">, ahora: Date): Promise<MiHorario> {
  const desde = ahora.toISOString();
  const [franjas, apartado, visitas] = await Promise.all([
    supabase.from("horarios_visitas").select("dia_semana, hora_inicio, hora_fin").eq("corredor_id", corredor.id).order("hora_inicio").limit(100),
    supabase.from("bloqueos_agenda").select("id, inicio, fin, motivo").eq("corredor_id", corredor.id).gt("fin", desde).order("inicio").limit(400),
    supabase.from("citas").select("id, inicio, fin, contactos(nombre, telefono)").eq("corredor_id", corredor.id).in("estado", ["agendada", "confirmada"]).gt("fin", desde).order("inicio").limit(300),
  ]);
  const o = <T>(que: string, { data, error }: { data: unknown; error: unknown }): T[] | null => {
    if (!error) return (data ?? []) as T[];
    reportarFalla(`error_horario_${que}`, { corredorId: corredor.id, error: errorSeguro(error) });
    return null;
  };
  type Cliente = { nombre: string | null; telefono: string };
  return {
    franjas: o<Franja>("franjas", franjas),
    apartado: o<RatoApartado>("apartado", apartado),
    visitas:
      o<{ id: string; inicio: string; fin: string; contactos: Cliente | Cliente[] | null }>("visitas", visitas)?.map(({ contactos, ...v }) => {
        const c = Array.isArray(contactos) ? contactos[0] : contactos;
        return { ...v, quien: c ? comoSeLlama(c) : "un cliente" };
      }) ?? null,
  };
}

/** Las zonas donde más casas tiene, para dar un ejemplo de camino que le suene. */
export async function zonasDeSusCasas(supabase: SupabaseClient, corredor: Pick<Corredor, "id">): Promise<string[]> {
  const { data, error } = await supabase.from("propiedades").select("zona, canton").eq("corredor_id", corredor.id).eq("estado", "activa").limit(300);
  if (error) {
    reportarFalla("error_horario_zonas", { corredorId: corredor.id, error: errorSeguro(error) });
    return [];
  }
  const casas = new Map<string, number>();
  for (const { zona, canton } of (data ?? []) as { zona: string | null; canton: string | null }[]) {
    const z = [zona, canton].find((x) => zonaConocida(x));
    if (z) casas.set(z, (casas.get(z) ?? 0) + 1);
  }
  return [...casas].sort((a, b) => b[1] - a[1]).map(([z]) => z);
}
