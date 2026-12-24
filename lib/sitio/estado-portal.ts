import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { ESTADOS, ETIQUETA_ESTADO } from "../panel/formularios";
import { esCodigoDelSitio, mandaElSitio, notaDeEstado, porQueNoSeOfrece, type EnElSitio, type EstadoCasa } from "./casa-del-sitio";
import { casaEnExportacion, filaDesdeSitio, fuentesSitio } from "./importar";
import { leerMarcaDeEstado, marcarEstado } from "./marcas-de-estado";

// El estado de una casa visto desde el panel: cambiarlo de modo que la importación del sitio no lo deshaga, y saber si lo
// puso la corredora o el sitio. Quien llama ya comprobó con la sesión que la casa es del corredor; `admin` hace falta
// porque las marcas viven en `alertas`, que solo lee el backend.

/** Lo que dice el sitio de una casa en este momento, o null si la casa no viene del sitio (o el corredor no tiene sitio). */
export async function estadoEnElSitio(db: SupabaseClient, corredorId: string, codigo: string): Promise<EnElSitio | null> {
  if (!esCodigoDelSitio(codigo)) return null;
  const { data } = await db.from("corredores").select("slug").eq("id", corredorId).maybeSingle();
  const slug = (data as { slug?: string } | null)?.slug;
  const exportacion = slug ? fuentesSitio()[slug] : undefined;
  if (!exportacion) return null;
  const casa = await casaEnExportacion(exportacion, codigo);
  if (casa === undefined) return "sin_leer";
  const fila = casa && filaDesdeSitio(casa);
  return fila ? (fila.estado as EstadoCasa) : "no_esta";
}

export type AvisoDelSitio = {
  /** El estado que puso la corredora en el portal y que la importación respeta; null: el estado es el que diga el sitio. */
  estadoTuyo: EstadoCasa | null;
  enElSitio: EnElSitio;
  /** La importación vuelve a escribir los datos y las fotos (muéstralos fijos). false: el sitio ya no lista la casa y se edita aquí. */
  mandaElSitio: boolean;
  /** El estado lo puso la corredora y el sitio dice otra cosa. */
  distinto: boolean;
  /** La explicación lista para mostrar, o null si no hay nada que explicar. */
  nota: string | null;
};

/**
 * Para la pantalla de una casa: null si no viene del sitio; si viene, de quién es el estado y qué dice el sitio ahora.
 * Los datos que el sitio vuelve a escribir están en `CAMPOS_DEL_SITIO` y su explicación en `EXPLICACION_DEL_SITIO`.
 */
export async function avisoDelSitio(admin: SupabaseClient, corredorId: string, casa: { id: string; codigo: string }): Promise<AvisoDelSitio | null> {
  if (!esCodigoDelSitio(casa.codigo)) return null;
  const [enElSitio, estadoTuyo] = await Promise.all([estadoEnElSitio(admin, corredorId, casa.codigo), leerMarcaDeEstado(admin, corredorId, casa.id)]);
  if (enElSitio === null) return null;
  return {
    estadoTuyo,
    enElSitio,
    mandaElSitio: mandaElSitio(enElSitio),
    distinto: !!estadoTuyo && mandaElSitio(enElSitio) && enElSitio !== "sin_leer" && enElSitio !== estadoTuyo,
    nota: notaDeEstado(estadoTuyo, enElSitio),
  };
}

export const NO_SE_PUDO_EL_ESTADO = "No se pudo cambiar el estado. Inténtalo de nuevo.";

/**
 * Cambia el estado de una casa de la corredora. En una casa del sitio queda antes la marca que la importación respeta: si
 * no se pudo dejar, la casa no se toca (en 10 minutos volvería a estar en oferta). Al volver a ofrecerla se quita la marca y
 * manda otra vez el sitio; por eso, si allá está vendida u oculta, no se pone en oferta y se dice dónde se cambia.
 */
export async function cambiarEstadoDeCasa(
  supabase: SupabaseClient,
  admin: SupabaseClient,
  corredorId: string,
  casa: { id: string; codigo: string },
  pedido: string,
): Promise<{ ok: boolean; aviso: string }> {
  const estado = ESTADOS.find((e) => e === pedido);
  if (!estado) return { ok: false, aviso: NO_SE_PUDO_EL_ESTADO };
  const delSitio = esCodigoDelSitio(casa.codigo);
  if (delSitio) {
    if (!(await marcarEstado(admin, corredorId, casa.id, estado))) return { ok: false, aviso: NO_SE_PUDO_EL_ESTADO };
    const porQueNo = estado === "activa" ? porQueNoSeOfrece(await estadoEnElSitio(admin, corredorId, casa.codigo)) : null;
    if (porQueNo) return { ok: false, aviso: porQueNo };
  }
  const { error } = await supabase.from("propiedades").update({ estado }).eq("corredor_id", corredorId).eq("id", casa.id);
  if (error) {
    console.error(JSON.stringify({ evento: "error_estado_casa", corredorId, error: errorSeguro(new ErrorDatos("estado_casa", error.code, "")) }));
    return { ok: false, aviso: NO_SE_PUDO_EL_ESTADO };
  }
  if (estado === "activa") return { ok: true, aviso: "Listo, la casa vuelve a estar en oferta." };
  if (!delSitio) return { ok: true, aviso: "Estado actualizado." };
  return { ok: true, aviso: `Listo, queda como ${ETIQUETA_ESTADO[estado].toLowerCase()}. Si en tu sitio sigue publicada, cámbiala también allá.` };
}
