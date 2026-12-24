import { porVencer, type CasaDeAnuncio, type RendimientoAnuncio } from "./rendimiento";

// "Qué hacer hoy" en Anuncios: lo que pide algo, en su orden y con un botón cada uno. Sale de lo mismo que la tabla.

const ORDEN = ["vencido", "por_vencer", "por_publicar", "quitar", "casa_pausada", "pausado", "sin_anuncio"] as const;

export interface PendienteAnuncio {
  tipo: (typeof ORDEN)[number];
  /** El anuncio o la casa. */
  nombre: string;
  motivo: string;
  anuncioId: string | null;
  casaId: string | null;
  /** La acción del botón, con `id` = `anuncioId`; null si el botón solo lleva a `href`. */
  accion: "renovar" | "quitar" | "pausar" | "reactivar" | null;
  boton: string;
  href: string | null;
}

/**
 * Lo que está pendiente —lo mismo que cuentan el menú, la campana e Inicio (lib/panel/atencion.ts)— y, aparte, las casas que podrían
 * tener anuncio: eso es una sugerencia.
 */
export const repartirQueHacer = (lista: PendienteAnuncio[]) => ({
  pendientes: lista.filter((x) => x.tipo !== "sin_anuncio"),
  sinAnuncio: lista.filter((x) => x.tipo === "sin_anuncio"),
});

/** Si una casa tiene varios anuncios, el que importa: el publicado o por publicar, después el vencido y al final el pausado. */
const PESO: Record<RendimientoAnuncio["estado"], number> = { activo: 2, borrador: 2, vencido: 1, pausado: 0, eliminado: -1 };
const importaMas = (b: RendimientoAnuncio, a: RendimientoAnuncio) => (PESO[b.estado] - PESO[a.estado] || (b.vence_en ?? "").localeCompare(a.vence_en ?? "")) > 0;

/** Lo que pide un anuncio; null si nada. `hayOtro`: su casa tiene otro que importa más. */
function loQuePide(a: RendimientoAnuncio, hayOtro: boolean): Omit<PendienteAnuncio, "nombre" | "anuncioId" | "casaId"> | null {
  const { tipo, texto } = a.diagnostico;
  if (tipo === "quitar") return { tipo, motivo: texto, accion: "quitar", boton: "Ya lo quité", href: null };
  if (tipo === "casa_pausada") return { tipo, motivo: texto, accion: "pausar", boton: "Ya lo pausé", href: null };
  // De una casa que no se ofrece no hay nada más que pedir.
  if (a.casa && a.casa.estado !== "activa" && a.casa.estado !== "reservada") return null;
  if (a.estado === "vencido" && !hayOtro) {
    return { tipo: "vencido", motivo: `${a.vigencia.texto || "Está vencido"}: nadie lo ve hasta que lo renueves`, accion: "renovar", boton: "Ya lo renové", href: null };
  }
  if (porVencer(a)) return { tipo: "por_vencer", motivo: `${a.vigencia.texto}: renuévalo en Encuentra24`, accion: "renovar", boton: "Ya lo renové", href: null };
  if (a.estado === "borrador") return { tipo: "por_publicar", motivo: "Falta publicarlo en Encuentra24", accion: null, boton: "Publicarlo paso a paso", href: `/panel/anuncios/${a.id}/publicar` };
  if (a.estado === "pausado" && a.casa?.estado === "activa" && !hayOtro) {
    return { tipo: "pausado", motivo: "La casa está en oferta y su anuncio está pausado", accion: "reactivar", boton: "Reactivarlo", href: null };
  }
  return null;
}

/** `anuncios`: los de `rendimientoAnuncios` (sin los que ya quitó). `casas`: todas las del corredor. Dentro de cada tipo, primero lo que vence antes. */
export function queHacerAnuncios(anuncios: RendimientoAnuncio[], casas: CasaDeAnuncio[]): PendienteAnuncio[] {
  const deAnuncios = [...anuncios]
    .sort((a, b) => (a.vence_en ?? "9999").localeCompare(b.vence_en ?? "9999"))
    .flatMap((a): PendienteAnuncio[] => {
      const p = loQuePide(a, anuncios.some((b) => a.casa && b.casa?.id === a.casa.id && importaMas(b, a)));
      return p ? [{ nombre: a.nombre, anuncioId: a.id, casaId: a.casa?.id ?? null, ...p }] : [];
    });
  const conAnuncio = new Set(anuncios.map((a) => a.casa?.id));
  // Con enlace de Encuentra24 en la ficha ya está allá, aunque el anuncio no se haya hecho aquí.
  const deCasas = casas
    .filter((c) => c.estado === "activa" && !conAnuncio.has(c.id) && !c.url_e24)
    .map((c): PendienteAnuncio => ({
      tipo: "sin_anuncio",
      nombre: c.titulo,
      motivo: "No está en Encuentra24",
      anuncioId: null,
      casaId: c.id,
      accion: null,
      boton: "Preparar su anuncio",
      href: `/panel/propiedades/${c.id}?hacer=anunciar`,
    }));
  return [...deAnuncios, ...deCasas].sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo));
}
