import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Corredor, Foto } from "../datos/tipos";
import { copiarFotoExterna } from "../fotos/copiar";
import { errorSeguro } from "../monitoreo/errores";
import { ordenarFotos } from "../panel/formularios";
import { CODIGO_SITIO, estadoAlImportar, type EstadoCasa } from "./casa-del-sitio";
import { leerMarcasDeEstado } from "./marcas-de-estado";
import { PREFIJO_UBICACION, loQueDiceElSitio, lugarDeZona, resolverZona, temaUbicacion, zonaDeRespuesta, type Lugar, type ZonaResuelta } from "./ubicacion";

// Casas del sitio web del corredor → sus casas en el portal (para la asistente, la ficha, la agenda y el CRM).
// El sitio publica una exportación JSON (en el de Deluxe, una función de su Supabase) y un cron la lee cada 10 minutos:
//  - crea o pone al día cada casa por su código del sitio (DP-XXXXXX): el sitio manda en esas casas;
//  - copia las fotos al bucket propio (la ficha PDF y la imagen para redes solo usan fotos propias), unas cuantas
//    por vuelta para no pasarse de tiempo, y quita las que allá ya no están;
//  - una casa vendida allá queda vendida (o alquilada); una oculta o que desaparece de la exportación, pausada;
//  - una casa disponible allá queda como la puso el corredor en el portal (vendida, reservada, pausada…) mientras no la
//    vuelva a ofrecer (lib/sitio/marcas-de-estado.ts); qué más es del portal está en lib/sitio/casa-del-sitio.ts;
//  - las casas de ejemplo de la semilla (EJEMPLO-*) se borran (o se pausan si algo las usa);
//  - la zona sale de `resolverZona` (el barrio más preciso que la agenda conoce). Si hay dudas, se guarda la mejor
//    conjetura y queda la pregunta "Ubicación DP-XXXXXX: …" en `conocimiento` (pendiente); cuando el corredor
//    contesta (activa), su zona manda sobre lo que diga el sitio en cada vuelta.
// Las casas que el corredor agrega en el portal no se tocan.

/** Exportación de cada corredor, por slug. Se puede cambiar o sumar otra con SITIO_FUENTES = {"slug":"url"}. */
const FUENTES_POR_DEFECTO: Record<string, string> = {
  "deluxe-properties": "https://gaogmucqywqhybaezzpo.supabase.co/functions/v1/exportar-propiedades",
};

/**
 * Una foto subida desde el portal al sitio (`Foto.al_sitio`) se conserva este tiempo aunque la exportación aún no la
 * liste: la exportación está en caché unos 5 minutos, y sin esto se borraría y se copiaría de vuelta en la vuelta siguiente.
 */
export const MS_FOTO_RECIENTE = 30 * 60_000;

function subidaReciente(f: Foto): boolean {
  const t = f.al_sitio ? Date.parse(f.al_sitio) : NaN;
  return Number.isFinite(t) && Date.now() - t < MS_FOTO_RECIENTE;
}

export function fuentesSitio(): Record<string, string> {
  try {
    const extra = JSON.parse(process.env.SITIO_FUENTES ?? "{}") as Record<string, unknown>;
    const validas = Object.fromEntries(Object.entries(extra).filter(([k, v]) => /^[a-z0-9-]+$/.test(k) && typeof v === "string" && v.startsWith("https://")));
    return { ...FUENTES_POR_DEFECTO, ...(validas as Record<string, string>) };
  } catch {
    return FUENTES_POR_DEFECTO;
  }
}

export type CasaSitio = {
  codigo: string;
  titulo: { es: string; en?: string };
  descripcion?: { es?: string; en?: string } | null;
  destacados?: { es?: string[]; en?: string[] } | null;
  operacion: string;
  tipo: string;
  precio: number | null;
  moneda: string;
  ubicacion?: string | null;
  region?: string | null;
  provincia?: string | null;
  canton?: string | null;
  distrito?: string | null;
  habitaciones?: number | null;
  banos?: number | null;
  m2_construccion?: number | null;
  m2_terreno?: number | null;
  amenidades?: string[];
  /** Fotos en su orden: direcciones públicas del Storage del sitio (o transformadas, o `bucket/llave`). */
  imagenes?: unknown[];
  /** Nombre de la casa en la dirección del sitio (`/share/<slug>`). */
  slug?: string | null;
  url_e24?: string | null;
  estado?: string;
  oculta?: boolean;
};

export { CODIGO_SITIO };

const TIPOS: Record<string, string> = { house: "casa", villa: "casa", apartment: "apartamento", penthouse: "apartamento", condo: "apartamento", lot: "lote" };
const AMENIDADES: Record<string, string> = {
  pool: "piscina",
  security: "seguridad 24/7",
  view: "vista",
  gym: "gimnasio",
  smart: "casa inteligente",
  garden: "jardín",
  beach: "playa",
  golf: "campo de golf",
};

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
// Metros y precio en 0 en el sitio quieren decir "sin dato" (la base solo acepta mayores que 0).
const positivo = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const texto = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Amenidades del sitio en español. Trae dos clases: claves (pool, gym…) que se traducen, y frases ya escritas por el
 * corredor ("Cine en casa", "Piscina niños") que se guardan tal cual (antes se perdían: la asistente no las conocía).
 * Una clave que no se conoce (minúsculas sin espacios, "rocket") se omite. Sin repetidas aunque cambien mayúsculas.
 */
export function amenidadesDelSitio(lista: unknown): string[] {
  const vistas = new Set<string>();
  const salida: string[] = [];
  for (const a of Array.isArray(lista) ? lista : []) {
    if (typeof a !== "string") continue;
    const t = a.trim();
    const valor = AMENIDADES[t] ?? (/^[a-z_-]+$/.test(t) || t.length > 80 ? null : t);
    if (!valor) continue;
    const clave = valor.toLocaleLowerCase("es");
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    salida.push(valor);
    if (salida.length >= 40) break;
  }
  return salida;
}

/** Lo que se guarda en propiedades a partir de una casa del sitio (sin fotos). null si no se puede usar. */
export function filaDesdeSitio(c: CasaSitio): Record<string, unknown> | null {
  if (!c || typeof c.codigo !== "string" || !CODIGO_SITIO.test(c.codigo.toUpperCase())) return null;
  const titulo = texto(c.titulo?.es, 200);
  if (!titulo) return null;
  const operacion = c.operacion === "rent" ? "alquiler" : "venta";
  const destacados = (c.destacados?.es ?? []).filter((d) => typeof d === "string" && d.trim()).slice(0, 30);
  // Los destacados entran en la descripción: así la asistente los conoce (y no inventa nada que no esté).
  const descripcion = [texto(c.descripcion?.es, 6000), destacados.length ? `Destacados:\n${destacados.map((d) => `- ${d.trim()}`).join("\n")}` : null]
    .filter(Boolean)
    .join("\n\n");
  const lugar = ubicacionDeCasa(c).zona;
  const estado = c.oculta ? "inactiva" : c.estado === "sold" ? (operacion === "alquiler" ? "alquilada" : "vendida") : "activa";
  return {
    codigo: c.codigo.toUpperCase(),
    titulo,
    tipo: TIPOS[c.tipo] ?? "casa",
    operacion,
    precio: positivo(c.precio),
    moneda: c.moneda === "CRC" ? "CRC" : "USD",
    provincia: texto(c.provincia, 80),
    canton: texto(c.canton, 80),
    distrito: texto(c.distrito, 80),
    zona: lugar ? lugar.slice(0, 80) : null,
    habitaciones: numero(c.habitaciones),
    banos: numero(c.banos),
    m2_construccion: positivo(c.m2_construccion),
    m2_terreno: positivo(c.m2_terreno),
    descripcion: descripcion || null,
    amenidades: amenidadesDelSitio(c.amenidades),
    url_e24: texto(c.url_e24, 500)?.startsWith("https://") ? texto(c.url_e24, 500) : null,
    estado,
  };
}

/** La zona de una casa del sitio y si hay que preguntarle al corredor. */
export function ubicacionDeCasa(c: CasaSitio): ZonaResuelta {
  return resolverZona({
    canton: texto(c.canton, 80),
    distrito: texto(c.distrito, 80),
    ubicacion: texto(c.ubicacion, 200),
    titulo: texto(c.titulo?.es, 200),
    descripcion: texto(c.descripcion?.es, 6000),
    provincia: texto(c.provincia, 80),
  });
}

export async function leerExportacion(url: string): Promise<CasaSitio[]> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { accept: "application/json" } });
  if (!r.ok) throw Object.assign(new Error("exportacion"), { operacion: "leer_exportacion", status: r.status });
  const json = (await r.json()) as { propiedades?: unknown };
  if (!Array.isArray(json.propiedades)) throw Object.assign(new Error("exportacion"), { operacion: "exportacion_sin_propiedades" });
  return json.propiedades as CasaSitio[];
}

/**
 * Una casa como la tiene el sitio ahora, para una pantalla del panel: la misma exportación en caché 5 minutos y sin hacer
 * esperar más de 4 segundos. null: el sitio ya no la lista; undefined: el sitio no contestó.
 */
export async function casaEnExportacion(url: string, codigo: string): Promise<CasaSitio | null | undefined> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4_000), headers: { accept: "application/json" }, next: { revalidate: 300 } });
    if (!r.ok) return undefined;
    const { propiedades } = (await r.json()) as { propiedades?: CasaSitio[] };
    if (!Array.isArray(propiedades)) return undefined;
    return propiedades.find((c) => typeof c?.codigo === "string" && c.codigo.toUpperCase() === codigo.toUpperCase()) ?? null;
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_leer_casa_en_sitio", error: errorSeguro(e) }));
    return undefined;
  }
}

const PUBLICA = "/storage/v1/object/public/";
const TRANSFORMADA = "/storage/v1/render/image/public/";
/** Fotos por casa que se traen del sitio (la que más tiene hoy trae 35; antes el tope de 30 cortaba las últimas). */
export const MAX_FOTOS_CASA = 60;

/**
 * Servidores de los que se aceptan fotos: el de la exportación y, si es un proyecto de Supabase (<ref>.supabase.co),
 * también su dirección de Storage (<ref>.storage.supabase.co). Nombres exactos, nunca comodines.
 */
export function hostsDeFotos(hostExportacion: string): string[] {
  const ref = hostExportacion.match(/^([a-z0-9]{10,40})\.supabase\.co$/)?.[1];
  return ref ? [hostExportacion, `${ref}.storage.supabase.co`] : [hostExportacion];
}

/** Solo se copian fotos públicas del Storage del mismo proyecto que la exportación (nada de pedir otras direcciones: SSRF). */
export function esFotoDelSitio(url: string, hostPermitido: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      hostsDeFotos(hostPermitido).includes(u.host) &&
      u.pathname.startsWith(PUBLICA) &&
      !u.pathname.includes("..") &&
      !/%2e%2e/i.test(u.pathname)
    );
  } catch {
    return false;
  }
}

/**
 * Las fotos de una casa del sitio, en su orden, sin repetidas y listas para copiar. Acepta lo que el sitio usa para
 * mostrarlas: la dirección pública del Storage, la transformada (`/render/image/public/…?width=…`, que se pasa a la
 * original) y, por si la exportación manda solo la llave, `bucket/carpeta/archivo.jpg` (se arma la dirección pública
 * del mismo proyecto). Cualquier otra cosa (otro servidor, http, otra ruta) se descarta.
 */
export function fotosDeCasa(lista: unknown, hostExportacion: string): string[] {
  const salida: string[] = [];
  const vistas = new Set<string>();
  for (const item of Array.isArray(lista) ? lista : []) {
    const crudo = typeof item === "string" ? item.trim() : null;
    // Nada de subir carpetas, ni a la vista ni codificado (el lector de direcciones las resuelve en silencio).
    if (!crudo || crudo.length > 1000 || crudo.includes("..") || /%2e/i.test(crudo) || crudo.includes("\\")) continue;
    let url: string | null = null;
    if (/^https:\/\//i.test(crudo)) {
      try {
        const u = new URL(crudo);
        if (u.username || u.password || u.port) continue;
        const camino = u.pathname.startsWith(TRANSFORMADA) ? PUBLICA + u.pathname.slice(TRANSFORMADA.length) : u.pathname;
        url = `https://${u.host}${camino}`;
      } catch {
        url = null;
      }
    } else if (/^[a-z0-9_-]+\/[^?#\s]+$/i.test(crudo) && !crudo.includes("://")) {
      url = `https://${hostExportacion}${PUBLICA}${crudo.replace(/^\/+/, "")}`;
    }
    if (!url || !esFotoDelSitio(url, hostExportacion) || vistas.has(url)) continue;
    vistas.add(url);
    salida.push(url);
    if (salida.length >= MAX_FOTOS_CASA) break;
  }
  return salida;
}

/** Copia una foto del sitio al bucket del corredor. */
function copiarFoto(db: SupabaseClient, corredorId: string, propiedadId: string, url: string, hostPermitido: string): Promise<string | null> {
  return copiarFotoExterna(db, { corredorId, propiedadId, url, permitida: (u) => esFotoDelSitio(u, hostPermitido), prefijo: "web" });
}

export type ResultadoSincronizacion = {
  creadas: number;
  actualizadas: number;
  pausadas: number;
  ejemplosBorrados: number;
  fotosCopiadas: number;
  fotosPendientes: number;
  fallidos: number;
  /** Casas con la ubicación por confirmar que se le preguntaron al corredor en esta vuelta. */
  ubicacionesPorConfirmar: number;
  /** Avance de las fotos (solo cuentas): casas del sitio con y sin fotos, fotos que el sitio muestra y las que ya están en el portal. */
  casasConFotos: number;
  casasSinFotos: number;
  fotosEnSitio: number;
  fotosEnPortal: number;
  fotosDescartadas: number;
};

type Pregunta = { id: string; tema: string; respuesta: string | null; estado: string };
const CODIGO_EN_TEMA = /^Ubicación (DP-[0-9A-Z]{6})\b/i;

type Existente = { id: string; codigo: string; fotos: Foto[] | null; estado: EstadoCasa } & Record<string, unknown>;

/** Lo que la importación compara y escribe de cada casa (la ficha completa, sin fechas). */
export const COLUMNAS_CASA = "id, codigo, fotos, estado, titulo, tipo, operacion, precio, moneda, provincia, canton, distrito, zona, habitaciones, banos, m2_construccion, m2_terreno, descripcion, amenidades, url_e24";

/** ¿Cambió algo de la ficha? (los números de la base pueden venir como texto: se comparan como números). */
function cambio(actual: Record<string, unknown>, nueva: Record<string, unknown>): boolean {
  return Object.entries(nueva).some(([k, v]) => {
    const a = actual[k];
    if (typeof v === "number" || typeof a === "number") return Number(a ?? NaN) !== Number(v ?? NaN) && !(a == null && v == null);
    return JSON.stringify(a ?? null) !== JSON.stringify(v ?? null);
  });
}

export async function sincronizarSitio(
  db: SupabaseClient,
  corredor: Pick<Corredor, "id">,
  casas: CasaSitio[],
  host: string,
  opciones: { maxFotos?: number; hasta?: number } = {},
): Promise<ResultadoSincronizacion> {
  const res: ResultadoSincronizacion = { creadas: 0, actualizadas: 0, pausadas: 0, ejemplosBorrados: 0, fotosCopiadas: 0, fotosPendientes: 0, fallidos: 0, ubicacionesPorConfirmar: 0, casasConFotos: 0, casasSinFotos: 0, fotosEnSitio: 0, fotosEnPortal: 0, fotosDescartadas: 0 };
  let presupuesto = opciones.maxFotos ?? 80;
  const hasta = opciones.hasta ?? Date.now() + 240_000;

  const { data } = await db.from("propiedades").select(COLUMNAS_CASA).eq("corredor_id", corredor.id).limit(1000);
  const existentes = new Map(((data ?? []) as Existente[]).map((p) => [p.codigo.toUpperCase(), p]));

  // Las casas de ejemplo de la semilla: fuera (si algo las usa, se pausan).
  for (const [codigo, p] of existentes) {
    if (!codigo.startsWith("EJEMPLO-")) continue;
    const { error } = await db.from("propiedades").delete().eq("corredor_id", corredor.id).eq("id", p.id);
    if (error) await db.from("propiedades").update({ estado: "inactiva" }).eq("corredor_id", corredor.id).eq("id", p.id);
    res.ejemplosBorrados++;
    existentes.delete(codigo);
  }

  // Las preguntas de ubicación (y lo que contestó el corredor), por código de casa.
  const { data: preguntasData } = await db
    .from("conocimiento")
    .select("id, tema, respuesta, estado")
    .eq("corredor_id", corredor.id)
    .like("tema", `${PREFIJO_UBICACION}%`)
    .limit(1000);
  const preguntas = new Map<string, Pregunta>();
  for (const p of (preguntasData ?? []) as Pregunta[]) {
    const codigo = p.tema.match(CODIGO_EN_TEMA)?.[1]?.toUpperCase();
    // Si hubiera dos, gana la contestada.
    if (codigo && (!preguntas.has(codigo) || p.estado === "activo")) preguntas.set(codigo, p);
  }

  // El estado que el corredor le puso a cada casa en el portal.
  const marcas = await leerMarcasDeEstado(db, corredor.id);

  const enSitio = new Set<string>();
  for (const casa of casas) {
    const fila = filaDesdeSitio(casa);
    if (!fila) continue;
    const codigo = fila.codigo as string;
    if (enSitio.has(codigo)) continue;
    enSitio.add(codigo);
    try {
      let propiedad = existentes.get(codigo);
      if (propiedad) {
        // Sin las marcas no se sabe si la vendió en el portal: se queda como está, nunca se vuelve a ofrecer a ciegas.
        fila.estado = estadoAlImportar(fila.estado as EstadoCasa, marcas ? marcas.get(propiedad.id) : propiedad.estado);
        // El enlace del anuncio lo guarda la extensión al leerlo en Encuentra24: que el sitio no lo traiga no es razón para borrarlo.
        if (fila.url_e24 === null) delete fila.url_e24;
      }
      await ubicarCasa(db, corredor.id, casa, fila, preguntas.get(codigo), res);
      if (propiedad) {
        // Solo se escribe si algo cambió en el sitio (la vuelta corre seguido).
        if (cambio(propiedad, fila)) {
          // La vuelta puede tardar minutos copiando fotos: si mientras tanto el corredor cambió el estado en el portal, no se
          // pisa (el filtro por el estado que se leyó no encuentra la casa) y la próxima vuelta ya ve su marca.
          const { error } = await db.from("propiedades").update(fila).eq("corredor_id", corredor.id).eq("id", propiedad.id).eq("estado", propiedad.estado);
          if (error) throw Object.assign(new Error("propiedad"), { operacion: "actualizar", code: error.code });
          res.actualizadas++;
        }
      } else {
        const { data: nueva, error } = await db
          .from("propiedades")
          .insert({ ...fila, corredor_id: corredor.id, fotos: [] })
          .select("id, codigo, fotos, estado")
          .single();
        if (error || !nueva) throw Object.assign(new Error("propiedad"), { operacion: "crear", code: error?.code });
        propiedad = nueva as Existente;
        res.creadas++;
      }

      // Fotos: las del sitio en su orden; se copian las nuevas (con presupuesto) y se quitan las que allá ya no están.
      const imagenes = fotosDeCasa(casa.imagenes, host);
      res.fotosDescartadas += Math.max(0, (Array.isArray(casa.imagenes) ? casa.imagenes.length : 0) - imagenes.length);
      res.fotosEnSitio += imagenes.length;
      if (imagenes.length) res.casasConFotos++;
      else res.casasSinFotos++;
      const actuales = (propiedad.fotos ?? []) as Foto[];
      const porFuente = new Map(actuales.filter((f) => f.fuente).map((f) => [f.fuente!, f]));
      const propias = actuales.filter((f) => !f.fuente);
      const delSitio: Foto[] = [];
      for (const url of imagenes) {
        const ya = porFuente.get(url);
        if (ya) {
          delSitio.push(ya);
          continue;
        }
        if (presupuesto <= 0 || Date.now() > hasta) {
          res.fotosPendientes++;
          continue;
        }
        presupuesto--;
        const copia = await copiarFoto(db, corredor.id, propiedad.id, url, host).catch(() => null);
        if (copia) {
          delSitio.push({ url: copia, fuente: url });
          res.fotosCopiadas++;
        }
      }
      // Subidas al sitio desde el portal hace poco: la exportación (en caché) aún no las lista, no se quitan.
      const enExportacion = new Set(imagenes);
      const recientes = actuales.filter((f) => f.fuente && !enExportacion.has(f.fuente) && subidaReciente(f));
      res.fotosEnPortal += delSitio.length;
      const fotos = ordenarFotos([...delSitio, ...recientes, ...propias].map((f, i) => ({ ...f, orden: i + 1 })));
      const cambiaron = JSON.stringify(fotos.map((f) => f.url)) !== JSON.stringify(ordenarFotos(actuales).map((f) => f.url));
      if (cambiaron) await db.from("propiedades").update({ fotos }).eq("corredor_id", corredor.id).eq("id", propiedad.id);
    } catch (e) {
      res.fallidos++;
      console.error(JSON.stringify({ evento: "error_importar_casa_sitio", corredorId: corredor.id, error: errorSeguro(e) }));
    }
  }

  // Las que vinieron del sitio y allá ya no están: pausadas (no se borran: pueden tener clientes y visitas). También una
  // reservada en el portal: la asistente todavía la nombra a los clientes. Una vendida o alquilada se queda así.
  for (const [codigo, p] of existentes) {
    if (!CODIGO_SITIO.test(codigo) || enSitio.has(codigo) || (p.estado !== "activa" && p.estado !== "reservada")) continue;
    // Recién publicada desde el chat de Patty: la exportación (en caché) todavía no la lista; no se pausa.
    if ((p.fotos ?? []).some(subidaReciente)) continue;
    await db.from("propiedades").update({ estado: "inactiva" }).eq("corredor_id", corredor.id).eq("id", p.id).eq("estado", p.estado);
    res.pausadas++;
  }
  return res;
}

/**
 * La zona confirmada por el corredor manda sobre la del sitio; si no hay y la de la casa es dudosa, se le pregunta
 * (una vez: si quitó la pregunta, queda la conjetura). Si ya no hay duda, la pregunta pendiente se archiva.
 */
async function ubicarCasa(db: SupabaseClient, corredorId: string, casa: CasaSitio, fila: Record<string, unknown>, pregunta: Pregunta | undefined, res: ResultadoSincronizacion) {
  if (pregunta?.estado === "activo") {
    const confirmada = zonaDeRespuesta(pregunta.respuesta);
    // Con el cantón y el distrito que le tocan: los del sitio son los de la ubicación que el corredor corrigió.
    if (confirmada) Object.assign(fila, lugarDeZona(confirmada, fila as Lugar), { zona: confirmada });
    return;
  }
  const r = ubicacionDeCasa(casa);
  if (r.segura) {
    if (pregunta?.estado === "pendiente") {
      await db.from("conocimiento").update({ estado: "archivado", updated_at: new Date().toISOString() }).eq("corredor_id", corredorId).eq("id", pregunta.id);
    }
    return;
  }
  // Solo se pregunta por las casas en oferta, y una sola vez.
  if (pregunta || fila.estado !== "activa") return;
  const tema = temaUbicacion(fila.codigo as string, fila.titulo as string, loQueDiceElSitio({ ubicacion: casa.ubicacion, distrito: casa.distrito, canton: casa.canton }), r.opciones ?? []);
  const { error } = await db.from("conocimiento").insert({ corredor_id: corredorId, tema, estado: "pendiente", origen: "duda" });
  if (!error) res.ubicacionesPorConfirmar++;
}

/** El cron: cada corredor con exportación configurada. */
export async function sincronizarSitios(db: SupabaseClient): Promise<{ resultados: Record<string, ResultadoSincronizacion | { error: string }>; fallidos: number }> {
  const salida: Record<string, ResultadoSincronizacion | { error: string }> = {};
  let fallidos = 0;
  for (const [slug, url] of Object.entries(fuentesSitio())) {
    const { data: corredor } = await db.from("corredores").select("id").eq("slug", slug).maybeSingle();
    if (!corredor) continue;
    try {
      const casas = await leerExportacion(url);
      const r = await sincronizarSitio(db, corredor as { id: string }, casas, new URL(url).host);
      fallidos += r.fallidos;
      salida[slug] = r;
      // Avance visible en los registros: solo cuentas (nada de direcciones ni datos de la casa).
      console.log(
        JSON.stringify({
          evento: "importar_sitio_fotos",
          slug,
          casas: casas.length,
          casasConFotos: r.casasConFotos,
          casasSinFotos: r.casasSinFotos,
          fotosEnSitio: r.fotosEnSitio,
          fotosEnPortal: r.fotosEnPortal,
          fotosCopiadas: r.fotosCopiadas,
          fotosPendientes: r.fotosPendientes,
          fotosDescartadas: r.fotosDescartadas,
        }),
      );
    } catch (e) {
      fallidos++;
      salida[slug] = { error: errorSeguro(e) };
    }
  }
  return { resultados: salida, fallidos };
}
