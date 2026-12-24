import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizarZona } from "../agenda/zonas";
import type { Propiedad } from "../datos/tipos";
import { limpiarTexto } from "../panel/texto-libre";
import { PREFIJO_UBICACION, lugarDeZona, temaUbicacion } from "./ubicacion";

// "¿Dónde queda esta casa?": una sola regla para la ficha, Mis casas y el Cerebro de IA.

/** La zona que mandó el formulario, escrita como en la lista ("escazu" → "Escazú"). */
export const zonaElegida = (valor: unknown) => normalizarZona(limpiarTexto(valor)).slice(0, 80);
export const NO_SE_PUDO_LA_ZONA = "No se pudo guardar la zona. Inténtalo de nuevo.";

/** Lo que hace falta de la casa para confirmar dónde queda. */
export type CasaPorUbicar = Pick<Propiedad, "id" | "codigo" | "titulo" | "provincia" | "canton" | "distrito">;
export const COLUMNAS_POR_UBICAR = "id, codigo, titulo, provincia, canton, distrito";

/**
 * Guarda la zona que eligió el corredor: primero como respuesta de la pregunta "Ubicación <código>" en el cerebro (la
 * importación del sitio la respeta en cada vuelta y la asistente la conoce) y después en la casa, con el cantón, el distrito
 * y la provincia que le tocan. false si algo no se guardó. Con la sesión del corredor (RLS) y filtrando por su corredor.
 */
export async function guardarZona(supabase: SupabaseClient, corredorId: string, c: CasaPorUbicar, zona: string): Promise<boolean> {
  const prefijo = `${PREFIJO_UBICACION}${c.codigo}`;
  const { data: preguntas, error: errorPreguntas } = await supabase
    .from("conocimiento")
    .select("id, tema")
    .eq("corredor_id", corredorId)
    .like("tema", `${prefijo}%`)
    .limit(10);
  // Sin saber si ya se preguntó, se anotaría otra igual y la suya seguiría pendiente.
  if (errorPreguntas) return false;
  const pregunta = ((preguntas ?? []) as { id: string; tema: string }[]).find((p) => p.tema.startsWith(`${prefijo}:`));
  const contestada = { respuesta: zona, estado: "activo" };
  const enElSitio = [c.distrito, c.canton].filter(Boolean).join(", ") || "nada";
  const { error: errorRespuesta } = pregunta
    ? await supabase.from("conocimiento").update({ ...contestada, updated_at: new Date().toISOString() }).eq("corredor_id", corredorId).eq("id", pregunta.id)
    : await supabase.from("conocimiento").insert({ corredor_id: corredorId, tema: temaUbicacion(c.codigo, c.titulo, enElSitio, []), ...contestada, origen: "manual" });
  if (errorRespuesta) return false;
  const { error } = await supabase
    .from("propiedades")
    .update({ zona, ...lugarDeZona(zona, { provincia: c.provincia, canton: c.canton, distrito: c.distrito }) })
    .eq("corredor_id", corredorId)
    .eq("id", c.id);
  return !error;
}
