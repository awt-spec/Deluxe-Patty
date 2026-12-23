import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { ESTADOS } from "../panel/formularios";
import type { EstadoCasa } from "./casa-del-sitio";

// El estado que la corredora le puso en el portal a una casa del sitio (vendida, reservada, pausada…). Sin esta marca, la
// importación de cada 10 minutos la volvía a poner en oferta porque el sitio seguía diciendo "disponible", y la asistente
// ofrecía una casa ya vendida.
//
// Vive en `alertas` sin migración, como las marcas de las propuestas (lib/panel/propuestas.ts): una fila sin vencimiento que
// nadie barre. La tabla solo tiene clave y fecha, así que el estado va dentro de la clave:
// `estado_portal:<corredor>:<casa>:<estado>`. Sin marca, manda el sitio. `alertas` es solo del backend: quien la escribe ya
// comprobó con la sesión que la casa es suya.

/** Prefijo de las marcas (`/admin` las oculta: no son alertas). */
export const PREFIJO_ESTADO_PORTAL = "estado_portal:";

export const claveEstadoPortal = (corredorId: string, casaId: string, estado: EstadoCasa) => `${PREFIJO_ESTADO_PORTAL}${corredorId}:${casaId}:${estado}`;

type Fila = { clave: string; enviada_at?: string | null };

/** El estado marcado de cada casa de ESTE corredor. Si una casa tiene dos marcas (no se pudo borrar la vieja), gana la última. */
function porCasa(filas: Fila[], corredorId: string): Map<string, EstadoCasa> {
  const prefijo = `${PREFIJO_ESTADO_PORTAL}${corredorId}:`;
  const fecha = (f: Fila) => Date.parse(f.enviada_at ?? "") || 0;
  const marcas = new Map<string, EstadoCasa>();
  for (const { clave } of [...filas].sort((a, b) => fecha(a) - fecha(b))) {
    if (!clave.startsWith(prefijo)) continue;
    const [casaId, valor] = clave.slice(prefijo.length).split(":");
    const estado = ESTADOS.find((e) => e === valor);
    if (casaId && estado) marcas.set(casaId, estado);
  }
  return marcas;
}

const detalle = (operacion: string, error: { code?: string }) => errorSeguro(new ErrorDatos(operacion, error.code, ""));

/**
 * Las marcas de todas las casas del corredor, para la importación. null si no se pudieron leer: queda avisado a soporte y
 * quien las pidió no debe volver a ofrecer ninguna casa a ciegas.
 */
export async function leerMarcasDeEstado(db: SupabaseClient, corredorId: string): Promise<Map<string, EstadoCasa> | null> {
  const { data, error } = await db
    .from("alertas")
    .select("clave, enviada_at")
    .like("clave", `${PREFIJO_ESTADO_PORTAL}${corredorId}:%`)
    .order("enviada_at", { ascending: false })
    .limit(1000);
  if (error) {
    reportarFalla("error_marcas_estado_portal", { corredorId, error: detalle("leer_marcas_estado", error) });
    return null;
  }
  return porCasa((data ?? []) as Fila[], corredorId);
}

/** La marca de una sola casa (null si no tiene o no se pudo leer: la pantalla solo deja de explicarlo). */
export async function leerMarcaDeEstado(db: SupabaseClient, corredorId: string, casaId: string): Promise<EstadoCasa | null> {
  const { data, error } = await db
    .from("alertas")
    .select("clave, enviada_at")
    .in("clave", ESTADOS.map((e) => claveEstadoPortal(corredorId, casaId, e)));
  if (error) console.error(JSON.stringify({ evento: "error_marca_estado_portal", corredorId, error: detalle("leer_marca_estado", error) }));
  return porCasa((data ?? []) as Fila[], corredorId).get(casaId) ?? null;
}

/**
 * Deja marcado el estado que puso la corredora; con "activa" (la vuelve a ofrecer) quita la marca y manda otra vez el sitio.
 * false si no quedó guardado: entonces no hay que cambiar la casa, porque la próxima importación lo desharía.
 */
export async function marcarEstado(db: SupabaseClient, corredorId: string, casaId: string, estado: EstadoCasa): Promise<boolean> {
  const falla = (error: { code?: string }) =>
    console.error(JSON.stringify({ evento: "error_marca_estado_portal", corredorId, error: detalle("guardar_marca_estado", error) }));
  if (estado !== "activa") {
    const { error } = await db
      .from("alertas")
      .upsert({ clave: claveEstadoPortal(corredorId, casaId, estado), enviada_at: new Date().toISOString() }, { onConflict: "clave" });
    if (error) {
      falla(error);
      return false;
    }
  }
  const { error } = await db
    .from("alertas")
    .delete()
    .in("clave", ESTADOS.filter((e) => e !== estado).map((e) => claveEstadoPortal(corredorId, casaId, e)));
  if (error) falla(error);
  // Con la nueva ya puesta, una vieja que no se pudo borrar no estorba (gana la última); al volver a ofrecerla, sí.
  return !error || estado !== "activa";
}
