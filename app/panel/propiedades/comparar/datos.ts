import type { SupabaseClient } from "@supabase/supabase-js";
import type { Busca } from "@/lib/crm/perfil";
import { ErrorDatos } from "@/lib/monitoreo/errores";

// Lo que la comparación lee además de la lista de casas: sus comodidades y qué busca el cliente. Con la sesión del corredor.

/** Las comodidades de esas casas (la lista no las trae). */
export async function comodidadesDe(supabase: SupabaseClient, corredorId: string, casas: string[]): Promise<Map<string, string[]>> {
  if (!casas.length) return new Map();
  const { data, error } = await supabase.from("propiedades").select("id, amenidades").eq("corredor_id", corredorId).in("id", casas);
  if (error) throw new ErrorDatos("comodidades_para_comparar", error.code, "");
  return new Map((data as { id: string; amenidades: string[] | null }[]).map((f) => [f.id, f.amenidades ?? []]));
}

export interface ClienteQueCompara {
  id: string;
  nombre: string | null;
  telefono: string;
  busca: Busca;
}
export async function clienteQueCompara(supabase: SupabaseClient, corredorId: string, id: string | null): Promise<ClienteQueCompara | null> {
  if (!id) return null;
  const { data, error } = await supabase.from("contactos").select("id, nombre, telefono, busca").eq("corredor_id", corredorId).eq("id", id).eq("es_corredor", false).maybeSingle();
  if (error) throw new ErrorDatos("cliente_para_comparar", error.code, "");
  const cliente = data as (Omit<ClienteQueCompara, "busca"> & { busca: Busca | null }) | null;
  return cliente && { ...cliente, busca: cliente.busca ?? {} };
}
