import type { Foto, VarianteFoto } from "../datos/tipos";
import { MAX_FOTOS_PROPIEDAD, ordenarFotos } from "../panel/formularios";

// Ordenar, quitar y reponer las fotos de una casa. Puro. Entre que la corredora mueve una foto y se guarda, pudo llegar otra (la subió
// desde el teléfono o la trajo su sitio): lo que se guarda siempre parte de las fotos de ese momento, y ninguna se pierde.

const numerar = (fotos: Foto[]): Foto[] => fotos.map((f, i) => ({ ...f, orden: i + 1 }));

/**
 * Las fotos en el orden pedido. Las que no se nombran (llegaron después) quedan al final como estaban; una dirección que no es de la
 * casa se ignora. null si no nombra ninguna foto suya.
 */
export function ordenarSegun(fotos: Foto[], urls: string[]): Foto[] | null {
  const actuales = ordenarFotos(fotos);
  const porUrl = new Map(actuales.map((f) => [f.url, f]));
  const pedidas = [...new Set(urls)].map((u) => porUrl.get(u)).filter((f): f is Foto => !!f);
  if (pedidas.length === 0) return null;
  const nombradas = new Set(pedidas.map((f) => f.url));
  return numerar([...pedidas, ...actuales.filter((f) => !nombradas.has(f.url))]);
}

/** La lista de direcciones después de llevar una de un lugar a otro. */
export function mover<T>(lista: readonly T[], de: number, a: number): T[] {
  const copia = [...lista];
  const [x] = copia.splice(de, 1);
  if (x === undefined) return copia;
  copia.splice(Math.max(0, Math.min(copia.length, a)), 0, x);
  return copia;
}

/** Una foto quitada y el lugar que tenía, para poder reponerla entera (con su mejorada y sus ilustrativas). */
export interface FotoQuitada {
  foto: Foto;
  /** Las que iban antes que ella: así vuelve a su lugar aunque después se hayan movido las otras. */
  antes: string[];
}

export function quitarFotos(fotos: Foto[], urls: string[]): { quedan: Foto[]; quitadas: FotoQuitada[] } {
  const actuales = ordenarFotos(fotos);
  const fuera = new Set(urls);
  return {
    quedan: numerar(actuales.filter((f) => !fuera.has(f.url))),
    quitadas: actuales.flatMap((foto, i) => (fuera.has(foto.url) ? [{ foto, antes: actuales.slice(0, i).map((f) => f.url) }] : [])),
  };
}

/** Cada una detrás de la última que tenía delante. Las que ya no caben (30 por casa) se dicen en `sobran`. */
export function reponerFotos(fotos: Foto[], quitadas: FotoQuitada[]): { fotos: Foto[]; repuestas: number; sobran: number } {
  const lista = ordenarFotos(fotos);
  let repuestas = 0;
  let sobran = 0;
  for (const { foto, antes } of quitadas) {
    if (lista.some((f) => f.url === foto.url)) continue;
    if (lista.length >= MAX_FOTOS_PROPIEDAD) {
      sobran++;
      continue;
    }
    const delante = new Set(antes);
    lista.splice(lista.findLastIndex((f) => delante.has(f.url)) + 1, 0, foto);
    repuestas++;
  }
  return { fotos: numerar(lista), repuestas, sobran };
}

/** Una ilustrativa que se había quitado, otra vez en su lugar. Nunca pasan de `tope` por foto; la original no se toca. */
export function reponerVariante(fotos: Foto[], urlFoto: string, variante: VarianteFoto, lugar: number, tope: number): Foto[] {
  return fotos.map((f) => {
    if (f.url !== urlFoto || f.variantes?.some((v) => v.url === variante.url)) return f;
    const variantes = [...(f.variantes ?? [])];
    variantes.splice(lugar, 0, variante);
    return { ...f, variantes: variantes.slice(0, tope) };
  });
}
