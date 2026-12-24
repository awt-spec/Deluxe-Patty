import type { Foto } from "../datos/tipos";
import { ordenarFotos } from "../panel/formularios";

export type TipoOpcion = "original" | "mejorada" | "amueblada" | "limpia";

export interface OpcionFoto {
  url: string;
  ilustrativa: boolean;
  nombre: string;
  /** Qué versión es de la foto. */
  tipo: TipoOpcion;
  /** La foto original de la que sale (para mejorarla o agruparla). */
  original: string;
}

/** Las fotos que se pueden usar: originales, mejoradas e ilustrativas de esta casa (nunca una URL de afuera). */
export function opcionesDeFoto(fotos: Foto[]): OpcionFoto[] {
  return ordenarFotos(fotos).flatMap((f, i) => [
    ...(f.mejorada_url ? [{ url: f.mejorada_url, ilustrativa: false, nombre: `Foto ${i + 1} mejorada`, tipo: "mejorada" as const, original: f.url }] : []),
    { url: f.url, ilustrativa: false, nombre: `Foto ${i + 1}`, tipo: "original" as const, original: f.url },
    ...(f.variantes ?? []).map((v) => ({
      url: v.url,
      ilustrativa: true,
      nombre: `Foto ${i + 1} ${v.tipo === "amueblada" ? "amueblada" : "limpia"}`,
      tipo: v.tipo,
      original: f.url,
    })),
  ]);
}

/** Único sitio externo aceptado, y solo en la demo (fotos de ejemplo que no se pudieron copiar). */
const SITIO_DEMO = "https://images.unsplash.com/";

/**
 * Fotos que el servidor puede leer para armar la imagen: las del bucket propio del corredor. La demo
 * (corredor inactivo) copia sus fotos de ejemplo a su bucket propio (`copiarFotosDemo`); si alguna no se
 * pudo copiar queda en Unsplash, y solo para la demo se acepta además ese sitio fijo. Nunca un host cualquiera.
 */
export function fotosParaRedes(fotos: Foto[], corredor: { id: string; activo?: boolean }, propias: (f: Foto[], id: string) => Foto[]): Foto[] {
  const delBucket = propias(fotos, corredor.id);
  if (corredor.activo !== false) return delBucket;
  const aceptadas = new Set(delBucket.map((f) => f.url));
  return fotos.flatMap((f) => {
    if (aceptadas.has(f.url)) return [delBucket.find((p) => p.url === f.url)!];
    return esDeEjemplo(f.url) ? [{ url: f.url, orden: f.orden }] : [];
  });
}

function esDeEjemplo(url: string): boolean {
  try {
    const u = new URL(url);
    return url.startsWith(SITIO_DEMO) && u.protocol === "https:" && u.host === "images.unsplash.com";
  } catch {
    return false;
  }
}

const VERSION: Record<TipoOpcion, string> = { original: "Original", mejorada: "Mejorada", amueblada: "Amueblada", limpia: "Limpia" };
const ORDEN: TipoOpcion[] = ["original", "mejorada", "amueblada", "limpia"];

export interface GrupoFoto {
  /** Dirección de la foto original. */
  original: string;
  /** "Foto 3". */
  nombre: string;
  /** La que se usa al tocarla: la mejorada si la hay; una ilustrativa solo si se pide. */
  mejor: OpcionFoto;
  /** La original primero, cada una con cómo se llama aquí («Mejorada», «Amueblada 2»). */
  versiones: (OpcionFoto & { version: string })[];
}

/** Las opciones juntas por foto de la casa: así se elige primero la foto y después cuál versión. */
export function gruposDeFoto(opciones: OpcionFoto[]): GrupoFoto[] {
  const porOriginal = new Map<string, OpcionFoto[]>();
  for (const o of opciones) porOriginal.set(o.original, [...(porOriginal.get(o.original) ?? []), o]);
  return [...porOriginal].map(([original, suyas]) => {
    const enOrden = [...suyas].sort((a, b) => ORDEN.indexOf(a.tipo) - ORDEN.indexOf(b.tipo));
    const versiones = enOrden.map((o) => {
      const iguales = enOrden.filter((x) => x.tipo === o.tipo);
      return { ...o, version: iguales.length > 1 ? `${VERSION[o.tipo]} ${iguales.indexOf(o) + 1}` : VERSION[o.tipo] };
    });
    const base = suyas.find((o) => o.tipo === "original") ?? suyas[0];
    return { original, nombre: base.nombre, mejor: suyas.find((o) => o.tipo === "mejorada") ?? base, versiones };
  });
}

/** Una foto por foto de la casa, la mejor versión real (mejorada si la hay): la que usa el video por defecto. */
export function mejoresReales(opciones: OpcionFoto[]): OpcionFoto[] {
  const vistas = new Set<string>();
  return opciones.filter((o) => {
    if (o.ilustrativa || vistas.has(o.original)) return false;
    vistas.add(o.original);
    return true;
  });
}
