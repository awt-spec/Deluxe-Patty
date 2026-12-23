import type { Propiedad } from "../datos/tipos";
import { cifrasInventadas, cifrasPermitidas } from "./cifras";
import { diferenciasConFicha } from "./comparar-ficha";
import { datosCortos, precioCasa, type Formato } from "./texto";
import { textoCorto } from "./video";

// Lo que la corredora puede cambiar de la imagen para redes: un título más corto y si lleva el precio. Viaja en la dirección
// (?titulo= y ?precio=no) y lo lee la ruta que la dibuja. Todo lo demás sale de la ficha, y el título no puede traer una cifra
// que no esté en ella.

export const MAX_TITULO_IMAGEN = 60;
/** El título de la ficha cabe un poco más largo: es el que ya salía. */
const MAX_TITULO_FICHA = 70;

export type CasaImagen = Pick<
  Propiedad,
  "titulo" | "codigo" | "tipo" | "operacion" | "precio" | "moneda" | "zona" | "canton" | "habitaciones" | "banos" | "m2_construccion" | "m2_terreno"
>;
export interface AjustesImagen {
  titulo: string;
  conPrecio: boolean;
}

/** Las letras del proyecto no traen emojis: quien dibuja saldría a buscarlos a internet mientras la corredora espera. */
const conLetrasDelProyecto = (t: string) =>
  t
    .replace(/[^\u0020-\u007E\u00A1-\u00FF\u2013\u2014\u2018-\u201E\u2022\u2026]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** El título de la ficha como sale en la imagen: entero o cortado en una palabra. */
export const tituloDeFicha = (casa: Pick<CasaImagen, "titulo">) => textoCorto(conLetrasDelProyecto(casa.titulo), MAX_TITULO_FICHA);

/** Por qué un título escrito a mano no puede salir (trae un número que no es de la ficha); null si puede. */
export function motivoTitulo(titulo: string, casa: CasaImagen): string | null {
  const permitidas = cifrasPermitidas(
    casa.titulo,
    casa.codigo,
    casa.zona,
    casa.canton,
    precioCasa(casa),
    ...datosCortos(casa),
    ...[casa.habitaciones, casa.banos, casa.m2_construccion, casa.m2_terreno].map((n) => (n ? String(n) : null)),
  );
  return cifrasInventadas(titulo, permitidas).length > 0 || diferenciasConFicha(titulo, casa).length > 0
    ? "Trae un número que no está en la ficha: la imagen sale con el título de la ficha."
    : null;
}

export function ajustesDeImagen(q: { get(clave: string): string | null }, casa: CasaImagen): AjustesImagen {
  const pedido = textoCorto(conLetrasDelProyecto(q.get("titulo") ?? ""), MAX_TITULO_IMAGEN);
  return { titulo: pedido && !motivoTitulo(pedido, casa) ? pedido : tituloDeFicha(casa), conPrecio: q.get("precio") !== "no" };
}

/** La dirección de la imagen con esos ajustes (el título vacío es el de la ficha). */
export function direccionImagen(casaId: string, o: AjustesImagen & { formato: Formato; foto: string }, descargar = false): string {
  const q = new URLSearchParams({ formato: o.formato, img: o.foto });
  if (o.titulo.trim()) q.set("titulo", o.titulo.trim());
  if (!o.conPrecio) q.set("precio", "no");
  if (descargar) q.set("descargar", "1");
  return `/panel/propiedades/${casaId}/redes/imagen?${q}`;
}
