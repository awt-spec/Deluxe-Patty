import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MARCAS_CASA, claveMarca, leerMarcas, prefijoMarcas, type MarcaCasa, type MarcaDeCasa } from "../crm/casas-marcas";
import { parPropuesta, prefijoPropuestas } from "../crm/propuestas";
import { todas } from "../datos/todas";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";

// Lo que se sabe de una casa y no cabe en `propiedades`: a quién se le propuso y por qué ya no se ofrece. Vive en `alertas`, que solo
// ve el backend: quien llama ya comprobó con la sesión que la casa es del corredor, y aquí todo va con el prefijo de ese corredor.

type Fila = { clave: string; enviada_at: string };

export interface MarcasDeCasas {
  /** Por casa, el motivo de la pausa o que la cerró otro corredor. */
  casas: Map<string, MarcaDeCasa>;
  /** Pares "contacto:casa". */
  propuestas: { hechas: Set<string>; descartadas: Set<string> };
  /** Del par "contacto:casa", cuándo quedó la última de sus marcas. */
  cuando: Map<string, string>;
}

/** Todas las marcas de las casas de un corredor, en una sola consulta. Lanza si no se pudieron leer. */
export async function leerMarcasDeCasas(admin: SupabaseClient, corredorId: string): Promise<MarcasDeCasas> {
  const [enviadas, descartes] = [prefijoPropuestas("enviada", corredorId), prefijoPropuestas("no", corredorId)];
  const filtro = [enviadas, descartes, prefijoMarcas(corredorId)].map((p) => `clave.like."${p}%"`).join(",");
  const filas = await todas<Fila>("marcas_de_casas", (desde, hasta) => admin.from("alertas").select("clave, enviada_at").or(filtro).order("clave").range(desde, hasta));

  const propuestas = { hechas: new Set<string>(), descartadas: new Set<string>() };
  const cuando = new Map<string, string>();
  for (const { clave, enviada_at } of filas) {
    const prefijo = [enviadas, descartes].find((p) => clave.startsWith(p));
    if (!prefijo) continue;
    const [contacto = "", casa = ""] = clave.slice(prefijo.length).split(":");
    const par = parPropuesta(contacto, casa);
    (prefijo === enviadas ? propuestas.hechas : propuestas.descartadas).add(par);
    if (Date.parse(enviada_at) > (Date.parse(cuando.get(par) ?? "") || 0)) cuando.set(par, enviada_at);
  }
  return { casas: leerMarcas(filas, corredorId), propuestas, cuando };
}

const clavesDe = (corredorId: string, casaId: string, menos: MarcaCasa | null = null) => MARCAS_CASA.filter((m) => m !== menos).map((m) => claveMarca(corredorId, casaId, m));

/** La marca de una sola casa; null si no tiene. Lanza si no se pudo leer. */
export async function marcaDeCasa(admin: SupabaseClient, corredorId: string, casaId: string): Promise<MarcaDeCasa | null> {
  const { data, error } = await admin.from("alertas").select("clave, enviada_at").in("clave", clavesDe(corredorId, casaId));
  if (error) throw new ErrorDatos("marca_de_casa", error.code, "");
  return leerMarcas((data ?? []) as Fila[], corredorId).get(casaId) ?? null;
}

/**
 * Deja por qué la casa ya no se ofrece, o se lo quita (null). `desde` es para devolver una marca con la fecha que tenía. false si no
 * quedó guardado: la casa cambia igual, solo se pierde la explicación.
 */
export async function marcarCasa(admin: SupabaseClient, corredorId: string, casaId: string, marca: MarcaCasa | null, desde?: string): Promise<boolean> {
  const falla = (error: { code?: string }) => {
    console.error(JSON.stringify({ evento: "error_marca_casa", corredorId, error: errorSeguro(new ErrorDatos("guardar_marca_casa", error.code, "")) }));
    return false;
  };
  if (marca) {
    const fila = { clave: claveMarca(corredorId, casaId, marca), enviada_at: desde ?? new Date().toISOString() };
    const { error } = await admin.from("alertas").upsert(fila, { onConflict: "clave" });
    if (error) return falla(error);
  }
  const { error } = await admin.from("alertas").delete().in("clave", clavesDe(corredorId, casaId, marca));
  if (error) falla(error);
  // Una vieja que no se pudo borrar solo estorba si no hay otra más nueva encima.
  return !error || (marca !== null && !desde);
}
