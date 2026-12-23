import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { limitesDia } from "../agenda/tiempo";
import { todas } from "../datos/todas";
import type { Corredor, Foto } from "../datos/tipos";
import { leerTextoPreparado, type TextoPreparado } from "../encuentra24/llenar";
import { diaEn } from "../formato";
import { fotosPropias } from "../fotos/origen";
import { ErrorDatos } from "../monitoreo/errores";
import { ordenarFotos } from "../panel/formularios";
import { descripcionConEnlace, enlaceWhatsApp } from "./atribucion";
import { faltaParaPublicar, type FaltaAnuncio } from "./falta";
import { llegadasPorEnlace } from "./llegadas";
import { queHacerAnuncios, type PendienteAnuncio } from "./que-hacer";
import { rendimientoAnuncios, VISITA_CUENTA, type AnuncioGuardado, type CasaDeAnuncio, type ClienteDeAnuncio, type DatosRendimiento, type Rendimiento } from "./rendimiento";
import { DIAS_REPORTE } from "./reporte";

export interface ClienteDelAnuncio extends ClienteDeAnuncio {
  nombre: string | null;
  telefono: string;
  ultima_actividad_at: string | null;
}

export interface DatosAnuncios extends Rendimiento<ClienteDelAnuncio> {
  queHacer: PendienteAnuncio[];
  /** Todas sus casas, para elegir de cuál preparar un anuncio. */
  casas: CasaDeAnuncio[];
  /** El día del corredor, para `vigencia()` y los topes del campo de fecha. */
  hoy: string;
}

/** Las fotos llegan enteras de la base, pero de aquí solo sale la portada (en la demo no son de su carpeta). */
function conPortada({ fotos, ...casa }: Omit<CasaDeAnuncio, "portada"> & { fotos: Foto[] | null }, corredor: Corredor): CasaDeAnuncio {
  const [f] = ordenarFotos(corredor.activo === false ? (fotos ?? []) : fotosPropias(fotos ?? [], corredor.id));
  return { ...casa, portada: f ? (f.mejorada_url ?? f.url) : null };
}

/** Los anuncios de Encuentra24 del corredor con todo lo que muestra su pantalla, leído con su sesión (RLS). */
export const anunciosDe = cache(async (supabase: SupabaseClient, corredor: Corredor, momento?: Date): Promise<DatosAnuncios> => {
  const ahora = momento ?? new Date();
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const hoy = diaEn(zona, 0, ahora);
  const { desde } = limitesDia(ahora, zona, -DIAS_REPORTE);
  const de = (tabla: string, columnas: string) => supabase.from(tabla).select(columnas).eq("corredor_id", corredor.id).order("id");
  const [anuncios, filas, clientes, visitas, llegadas] = await Promise.all([
    todas<AnuncioGuardado>("anunciosDe", (a, b) => de("anuncios_e24", "id, referencia, titulo, url, estado, publicado_en, vence_en, propiedad_id").range(a, b)),
    todas<Parameters<typeof conPortada>[0]>("anunciosDe (casas)", (a, b) => de("propiedades", "id, codigo, titulo, estado, operacion, precio, moneda, url_e24, fotos").range(a, b)),
    todas<ClienteDelAnuncio>("anunciosDe (clientes)", (a, b) =>
      de("contactos", "id, nombre, telefono, etapa, anuncio_id, created_at, ultima_actividad_at, cierre_comision, cierre_moneda, cierre_at")
        .eq("es_corredor", false)
        .not("anuncio_id", "is", null)
        .range(a, b),
    ),
    todas<DatosRendimiento<ClienteDelAnuncio>["visitas"][number]>("anunciosDe (visitas)", (a, b) =>
      de("citas", "id, contacto_id, propiedad_id, estado").in("estado", VISITA_CUENTA).not("propiedad_id", "is", null).range(a, b),
    ),
    llegadasPorEnlace(supabase, corredor.id, desde),
  ]);
  const casas = filas.map((c) => conPortada(c, corredor));
  const rendimiento = rendimientoAnuncios({ anuncios, casas, clientes, llegadas, visitas, hoy, desde });
  return { ...rendimiento, queHacer: queHacerAnuncios(rendimiento.anuncios, casas), casas, hoy };
});

type TextoIdioma = NonNullable<TextoPreparado["es"]>;

export interface TextoDeAnuncio {
  /** Tal como se publican: terminan con el enlace de WhatsApp, si ya hay número. null si no están preparados. */
  es: TextoIdioma | null;
  en: TextoIdioma | null;
  /** El orden en que conviene subirlas; `numero` es su lugar en la casa. Sin `url`, esa foto ya no está. */
  fotos: { numero: number; muestra: string; url: string | null }[];
  sugerencias: string[];
  /** null: falta el número de la asistente. */
  enlace: string | null;
  /** Qué falta antes de publicarlo; vacío si está listo o si ya se publicó. */
  falta: FaltaAnuncio[];
}

/** Lo que se copia y se revisa para publicar un anuncio. null si no es de este corredor. */
export async function textoDeAnuncio(supabase: SupabaseClient, corredor: Pick<Corredor, "id" | "whatsapp_numero" | "nombre_asistente">, id: string): Promise<TextoDeAnuncio | null> {
  const { data, error } = await supabase
    .from("anuncios_e24")
    .select("referencia, estado, texto_preparado, propiedades(id, estado, fotos)")
    .eq("corredor_id", corredor.id)
    .eq("id", id)
    .maybeSingle();
  // 22P02: lo que venía en la dirección no es un id.
  if (error && error.code !== "22P02") throw new ErrorDatos("textoDeAnuncio", error.code, error.message);
  if (!data) return null;
  const a = data as unknown as { referencia: string; estado: string; texto_preparado: { sugerencias?: unknown } | null; propiedades: { id: string; estado: string; fotos: Foto[] | null } | null };
  const { es, en, orden_fotos } = leerTextoPreparado(a.texto_preparado);
  const enlace = corredor.whatsapp_numero ? enlaceWhatsApp(corredor.whatsapp_numero, a.referencia) : null;
  const comoSePublica = (t: TextoIdioma | null, idioma: "es" | "en") => t && { titulo: t.titulo, descripcion: descripcionConEnlace(t.descripcion, enlace, idioma) };
  // En el mismo orden en que se las mostró a la IA al preparar el anuncio.
  const fotos = [...(a.propiedades?.fotos ?? [])].sort((x, y) => (x.orden ?? 0) - (y.orden ?? 0));
  const sugerencias = Array.isArray(a.texto_preparado?.sugerencias) ? a.texto_preparado.sugerencias : [];
  return {
    es: comoSePublica(es, "es"),
    en: comoSePublica(en, "en"),
    fotos: orden_fotos.map((o) => ({ numero: o.foto, muestra: o.muestra, url: fotos[o.foto - 1]?.url ?? null })),
    sugerencias: sugerencias.filter((x): x is string => typeof x === "string" && !!x.trim()),
    enlace,
    falta:
      a.estado === "borrador"
        ? faltaParaPublicar({ texto_preparado: a.texto_preparado, casa: a.propiedades, whatsapp_numero: corredor.whatsapp_numero, asistente: corredor.nombre_asistente ?? "Patty" })
        : [],
  };
}
