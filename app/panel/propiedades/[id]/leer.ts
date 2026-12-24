import "server-only";
import { cache } from "react";
import { anunciosDe, type DatosAnuncios } from "@/lib/anuncios/datos";
import type { Corredor, Foto } from "@/lib/datos/tipos";
import { fotosPropias } from "@/lib/fotos/origen";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { casaCompleta, type CasaCompleta } from "@/lib/panel/casas-datos";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { avisoDelSitio, type AvisoDelSitio } from "@/lib/sitio/estado-portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { casasPorUbicar, type CasaPorUbicar } from "../ubicacion";

// Todo lo que enseña la ficha de una casa, en una sola tanda y con la sesión de la corredora (RLS). Lo que se pregunta al sitio web
// tarda y no detiene la pantalla: llega después, como promesa.

export interface Leido {
  corredor: Corredor;
  completa: CasaCompleta;
  anuncios: DatosAnuncios;
  /** Lo que el portal puede usar en fichas, redes e imágenes con IA: en la demo, todas. */
  propias: Foto[];
  porUbicar: CasaPorUbicar | null;
  /** Por qué no se pueden hacer imágenes con IA; null si se puede. El tope de gasto se revisa al pedirlas. */
  sinIA: string | null;
  ahora: Date;
}

const porQueSinIA = (corredor: Corredor): string | null => {
  if (corredor.activo === false) return "En la demo no se generan imágenes.";
  if (!process.env.OPENAI_API_KEY) return "Las imágenes con IA todavía no están configuradas.";
  return corredor.imagenes_activas === false ? "Las imágenes con IA están apagadas para tu cuenta. Escríbele a soporte." : null;
};

/** null si la casa no existe o es de otro corredor. Lanza si la base no contesta. */
export const leerFicha = cache(async (id: string): Promise<Leido | null> => {
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const lectura = casaCompleta(supabase, corredor, id, ahora);
  const [completa, anuncios, [porUbicar]] = await Promise.all([
    lectura,
    anunciosDe(supabase, corredor, ahora),
    casasPorUbicar(supabase, corredor.id, lectura.then((c) => (c ? [{ id, codigo: c.ficha.codigo, zona: c.ficha.zona }] : []))),
  ]);
  if (!completa) return null;
  const { fotos } = completa.ficha;
  return { corredor, completa, anuncios, propias: corredor.activo === false ? fotos : fotosPropias(fotos, corredor.id), porUbicar: porUbicar ?? null, sinIA: porQueSinIA(corredor), ahora };
});

/** Lo que dice el sitio de una casa DP-: si manda sobre sus datos y si allá está en otro estado. null: no viene del sitio o no se pudo saber. */
export async function sitioDeLaCasa(corredor: Corredor, casa: { id: string; codigo: string }): Promise<AvisoDelSitio | null> {
  try {
    return await avisoDelSitio(createAdminClient(), corredor.id, casa);
  } catch (error) {
    // Sin esto la ficha sigue completa: solo falta la nota de lo que dice el sitio.
    console.error(JSON.stringify({ evento: "error_aviso_del_sitio", corredorId: corredor.id, error: errorSeguro(error) }));
    return null;
  }
}
