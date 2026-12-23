import type { SupabaseClient } from "@supabase/supabase-js";
import { reportarFalla } from "@/lib/monitoreo/fallas";
import { PREFIJO_UBICACION, leerTemaUbicacion, type PreguntaUbicacion as Pregunta } from "@/lib/sitio/ubicacion";
import { Chip } from "../ui/piezas";

// "¿Dónde queda esta casa?": las casas del sitio cuya zona no quedó clara (el título y el distrito no coinciden, un nombre que existe
// en dos lugares, una zona muy general). La pregunta vive en el cerebro (`conocimiento`, tema "Ubicación <código>: …", pendiente) y se
// contesta en Mis casas, en la ficha de la casa y en Lo que Patty sabe.

export { PreguntaUbicacion } from "./pregunta-ubicacion";

export type CasaPorUbicar = Pregunta & { id: string; zona: string | null };
type Casa = { id: string; codigo: string; zona: string | null };

/** Las preguntas de ubicación pendientes del corredor, con su casa (solo las que existen). Las casas pueden venir en camino. */
export async function casasPorUbicar(supabase: SupabaseClient, corredorId: string, casas: Casa[] | Promise<Casa[]>): Promise<CasaPorUbicar[]> {
  const [{ data, error }, suyas] = await Promise.all([
    supabase.from("conocimiento").select("tema").eq("corredor_id", corredorId).eq("estado", "pendiente").like("tema", `${PREFIJO_UBICACION}%`).limit(100),
    casas,
  ]);
  // Sin las preguntas la pantalla sirve igual: se registra y se sigue.
  if (error) reportarFalla("error_casas_por_ubicar", { corredorId, error: error.code });
  const porCodigo = new Map(suyas.map((c) => [c.codigo.toUpperCase(), c]));
  const salida: CasaPorUbicar[] = [];
  for (const fila of (data ?? []) as { tema: string }[]) {
    const p = leerTemaUbicacion(fila.tema);
    const casa = p && porCodigo.get(p.codigo);
    if (p && casa && !salida.some((s) => s.id === casa.id)) salida.push({ ...p, id: casa.id, zona: casa.zona });
  }
  return salida;
}

/** La marca en la ficha de la casa. */
export function MarcaUbicacion() {
  return <Chip tono="ambar">Ubicación por confirmar</Chip>;
}
