import type { SupabaseClient } from "@supabase/supabase-js";

// Historia del cliente: lo que pasó con él (llamadas, mensajes, visitas, notas, etapas, ofertas, cierre).
// La escribe el backend (tras comprobar la sesión del corredor) y cada fila lleva corredor_id.

export const TIPOS_ACTIVIDAD = ["llamada", "mensaje", "visita", "nota", "correo", "etapa", "oferta", "cierre", "otro"] as const;
export type TipoActividad = (typeof TIPOS_ACTIVIDAD)[number];

/** Lo que el corredor anota a mano, con botones. `nombre` es lo que queda guardado; en el botón, algo que sirva igual para una clienta. */
export const ANOTAR: { tipo: TipoActividad; boton: string; nombre: string }[] = [
  { tipo: "llamada", boton: "Llamé", nombre: "Lo llamé" },
  { tipo: "mensaje", boton: "Escribí", nombre: "Le escribí" },
  { tipo: "visita", boton: "Nos vimos", nombre: "Lo vi en persona" },
  { tipo: "nota", boton: "Otra cosa", nombre: "Otra cosa" },
];

/** Lo que admite la base en un renglón de la Historia. */
export const TEXTO_MAXIMO = 500;

/** Un renglón de la Historia para mostrarlo: sin los centavos en cero de antes ("$1.100.000,00") ni «la casa Casa en Escazú». */
export const textoDeHistoria = (texto: string) => texto.replace(/,00(?!\d)/g, "").replace(/^Fue a ver la casa (?=[\p{Lu}\d])/u, "Fue a ver ");

export async function anotar(
  db: SupabaseClient,
  corredorId: string,
  contactoId: string,
  tipo: TipoActividad,
  texto: string,
  autor: "corredor" | "asistente" = "corredor",
): Promise<boolean> {
  const limpio = texto.trim().slice(0, TEXTO_MAXIMO);
  if (!limpio) return false;
  const { error } = await db.from("actividades").insert({ corredor_id: corredorId, contacto_id: contactoId, tipo, texto: limpio, autor });
  return !error;
}

export { comisionEstimada } from "./dinero";
