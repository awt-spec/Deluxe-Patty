import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { Foto } from "@/lib/datos/tipos";
import { ErrorDatos } from "@/lib/monitoreo/errores";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { textoPublicacion } from "@/lib/redes/texto";
import type { CasaEstudio } from "./tipos";

const COLUMNAS = "id, codigo, titulo, tipo, operacion, estado, precio, moneda, zona, canton, habitaciones, banos, m2_construccion, m2_terreno, amenidades, fotos";

/** La casa del corredor (con su sesión) y el texto que sale de su ficha: lo que usan el estudio, la guía para subirlo y el nombre de la pestaña. */
export const casaParaRedes = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { supabase, corredor } = await sesionConCorredor();
  const { data, error } = await supabase.from("propiedades").select(COLUMNAS).eq("corredor_id", corredor.id).eq("id", id).maybeSingle();
  // Una falla no es "esta casa no existe": sale la pantalla de error, con volver a intentar.
  if (error) throw new ErrorDatos("leer casa para redes", error.code, "");
  if (!data) notFound();
  const { fotos, ...casa } = data as unknown as CasaEstudio & { fotos: Foto[] | null };
  casa.amenidades ??= [];
  return { corredor, casa, fotos: fotos ?? [], texto: textoPublicacion(casa, { nombre: corredor.nombre_contacto, whatsapp: corredor.whatsapp_numero }) };
});
