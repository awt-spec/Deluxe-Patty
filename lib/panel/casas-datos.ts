import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { armarCasas, ordenarPorImportancia, totalesCasas, type Casa, type FilaActividad, type FilaAnuncio, type FilaCasaCompleta, type FilaDueno, type TotalesCasas } from "../crm/casas";
import { detalleDeCasa, type DatosDetalle, type DetalleCasa } from "../crm/casas-detalle";
import { EMPIEZAN_CON_CASA } from "../crm/casas-historia";
import { todas } from "../datos/todas";
import type { Corredor, Foto } from "../datos/tipos";
import { fotosPropias } from "../fotos/origen";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { reportarFalla } from "../monitoreo/fallas";
import { configFotosSitio } from "../sitio/fotos";
import { createAdminClient } from "../supabase/admin";
import { carteraDe } from "./cartera";
import { duenoDeCasa, type DuenoDeCasa } from "./dueno-casa";
import { ordenarFotos } from "./formularios";
import { leerMarcasDeCasas } from "./marcas-de-casas";

// Lee de la base lo que necesitan Mis casas, la ficha, Redes y el informe del dueño, siempre lo mismo y una sola vez por pantalla. Las
// cuentas están en lib/crm/casas.ts y casas-detalle.ts. Todo va con la sesión del corredor (RLS) menos las marcas de `alertas`, que solo
// las ve el backend: si no se pueden leer, las casas salen igual y solo falta a quién ya se le propuso.

const COLUMNAS_CASA =
  "id, codigo, titulo, tipo, operacion, estado, zona, canton, precio, moneda, habitaciones, banos, m2_construccion, m2_terreno, descripcion, url_e24, created_at, updated_at, fotos";
const COLUMNAS_FICHA = `${COLUMNAS_CASA}, provincia, distrito, amenidades`;
const COLUMNAS_RENGLON = "id, contacto_id, tipo, texto, created_at";
/** De la Historia de todos los clientes, solo los renglones que hablan de una casa. */
const HABLAN_DE_UNA_CASA = ["tipo.eq.oferta", ...EMPIEZAN_CON_CASA.map((frase) => `texto.like."${frase}%"`)].join(",");
/** Cuántos ids caben con holgura en la dirección de una consulta. */
const IDS_POR_CONSULTA = 100;

type Renglon = FilaActividad & { id: string };
type FilaConFotos = Omit<FilaCasaCompleta, "fotos" | "mejoradas" | "portada"> & { fotos: Foto[] | null };

/** Las fotos llegan enteras porque la base no sabe contarlas; de aquí en adelante solo viajan la cuenta y la portada. */
function contarFotos({ fotos, ...casa }: FilaConFotos, corredor: Corredor): FilaCasaCompleta {
  const suyas = ordenarFotos(corredor.activo === false ? (fotos ?? []) : fotosPropias(fotos ?? [], corredor.id));
  return { ...casa, fotos: suyas.length, mejoradas: suyas.filter((f) => f.mejorada_url).length, portada: suyas[0] ? (suyas[0].mejorada_url ?? suyas[0].url) : null };
}

async function marcasDe(corredorId: string) {
  try {
    return await leerMarcasDeCasas(createAdminClient(), corredorId);
  } catch (error) {
    reportarFalla("error_casas_marcas", { corredorId, error: errorSeguro(error) });
    return null;
  }
}

const leer = cache(async (supabase: SupabaseClient, corredor: Corredor, momento?: Date): Promise<DatosDetalle & { actividades: Renglon[] }> => {
  const de = (tabla: string, columnas: string) => supabase.from(tabla).select(columnas).eq("corredor_id", corredor.id);
  const [cartera, casas, conAnuncio, anuncios, duenos, actividades, marcas] = await Promise.all([
    // Con los mismos argumentos que las demás partes de la pantalla: así `cache` la reconoce y no la lee otra vez.
    momento ? carteraDe(supabase, corredor, momento) : carteraDe(supabase, corredor),
    todas<FilaConFotos>("casas", (a, b) => de("propiedades", COLUMNAS_CASA).order("id").range(a, b)),
    todas<{ id: string; anuncio_id: string }>("clientes_de_anuncios", (a, b) => de("contactos", "id, anuncio_id").not("anuncio_id", "is", null).order("id").range(a, b)),
    todas<FilaAnuncio>("anuncios", (a, b) => de("anuncios_e24", "id, propiedad_id, estado, url, referencia, publicado_en, vence_en").order("id").range(a, b)),
    todas<FilaDueno>("duenos", (a, b) =>
      de("leads_duenos", "id, propiedad_id, nombre_anunciante, telefono, notas, url, estado_contacto").not("propiedad_id", "is", null).order("created_at", { ascending: false }).order("id").range(a, b),
    ),
    todas<Renglon>("historia_de_casas", (a, b) => de("actividades", COLUMNAS_RENGLON).or(HABLAN_DE_UNA_CASA).order("created_at", { ascending: false }).order("id").range(a, b)),
    marcasDe(corredor.id),
  ]);
  const anuncioDe = new Map(conAnuncio.map((c) => [c.id, c.anuncio_id]));
  const datos = {
    casas: casas.map((c) => contarFotos(c, corredor)),
    clientes: cartera.clientes.map((c) => ({ ...c, anuncio_id: anuncioDe.get(c.id) ?? null })),
    visitas: cartera.visitas,
    anuncios,
    duenos,
    actividades,
    propuestas: marcas && marcas.propuestas,
    marcas: marcas && marcas.casas,
    comisionPct: corredor.comision_pct,
    conSitio: configFotosSitio(corredor.slug) !== null,
    ahora: momento ?? new Date(),
    zona: corredor.zona_horaria,
  };
  return { ...datos, armadas: armarCasas(datos), cuando: marcas?.cuando ?? new Map() };
});

const leerUnaVez = (supabase: SupabaseClient, corredor: Corredor, momento?: Date) => (momento ? leer(supabase, corredor, momento) : leer(supabase, corredor));

/** Todas las casas del corredor (también pausadas y vendidas), lo que más importa primero, y los totales de su cartera. Lanza si la base no contesta. */
export async function casasDe(supabase: SupabaseClient, corredor: Corredor, momento?: Date): Promise<{ casas: Casa[]; totales: TotalesCasas }> {
  const { armadas, ahora, zona } = await leerUnaVez(supabase, corredor, momento);
  return { casas: ordenarPorImportancia(armadas), totales: totalesCasas(armadas, { ahora, zona }) };
}

/** La fila de la casa, para el formulario y las fotos. */
export interface FichaDeCasa {
  id: string;
  codigo: string;
  titulo: string;
  tipo: string;
  operacion: string;
  estado: Casa["estado"];
  precio: number | null;
  moneda: string;
  provincia: string | null;
  canton: string | null;
  distrito: string | null;
  zona: string | null;
  habitaciones: number | null;
  banos: number | null;
  m2_construccion: number | null;
  m2_terreno: number | null;
  descripcion: string | null;
  amenidades: string[];
  url_e24: string | null;
  /** En su orden; la primera es la portada. */
  fotos: Foto[];
  created_at: string;
  updated_at: string;
}

export interface CasaCompleta extends DetalleCasa {
  ficha: FichaDeCasa;
  /** El dueño que firmó la casa, si llegó por Dueños directos. */
  dueno: DuenoDeCasa | null;
}

const ES_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Una casa con todo lo suyo, o null si no existe o no es del corredor. No pregunta al sitio web (puede tardar 4 segundos): eso lo pide
 * aparte la pantalla con `avisoDelSitio`.
 */
export async function casaCompleta(supabase: SupabaseClient, corredor: Corredor, id: string, momento?: Date): Promise<CasaCompleta | null> {
  if (!ES_ID.test(id)) return null;
  const [ficha, datos, dueno] = await Promise.all([
    supabase.from("propiedades").select(COLUMNAS_FICHA).eq("corredor_id", corredor.id).eq("id", id).maybeSingle(),
    leerUnaVez(supabase, corredor, momento),
    duenoDeCasa(supabase, corredor.id, id),
  ]);
  if (ficha.error) throw new ErrorDatos("ficha_de_casa", ficha.error.code, "");
  if (!ficha.data) return null;
  const fila = ficha.data as unknown as Omit<FichaDeCasa, "fotos" | "amenidades"> & { fotos: Foto[] | null; amenidades: string[] | null };

  // Lo que dijeron después de verla: la Historia completa solo de quienes la visitaron.
  const visitaron = [...new Set(datos.visitas.filter((v) => v.propiedad_id === id).map((v) => v.contacto_id))];
  const tandas = Array.from({ length: Math.ceil(visitaron.length / IDS_POR_CONSULTA) }, (_, i) => visitaron.slice(i * IDS_POR_CONSULTA, (i + 1) * IDS_POR_CONSULTA));
  const notas = await Promise.all(
    tandas.map((ids) =>
      todas<Renglon>("historia_de_visitas", (a, b) =>
        supabase
          .from("actividades")
          .select(COLUMNAS_RENGLON)
          .eq("corredor_id", corredor.id)
          .in("tipo", ["nota", "llamada", "visita"])
          .in("contacto_id", ids)
          .order("created_at", { ascending: false })
          .order("id")
          .range(a, b),
      ),
    ),
  );
  const porId = new Map([...datos.actividades, ...notas.flat()].map((r) => [r.id, r]));
  const detalle = detalleDeCasa(id, { ...datos, actividades: [...porId.values()] });
  return detalle && { ...detalle, ficha: { ...fila, fotos: ordenarFotos(fila.fotos ?? []), amenidades: fila.amenidades ?? [] }, dueno };
}
