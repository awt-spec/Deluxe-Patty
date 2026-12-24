import type { FormatoContenido } from "./estratega";
import type { Pieza } from "./material";

// Las direcciones de Redes sociales y del estudio de cada casa. Las leen el servidor y el navegador, para que un botón, una pestaña y
// lo guardado lleven siempre al mismo lugar.

export type ParteRedes = "casas" | "post" | "pautas" | "estrategia" | "fotos";
export const PARTES_REDES: { id: ParteRedes; nombre: string }[] = [
  { id: "casas", nombre: "Casas" },
  { id: "post", nombre: "Mejorar un post" },
  { id: "pautas", nombre: "Pautas" },
  { id: "estrategia", nombre: "Estrategia" },
  { id: "fotos", nombre: "Analizar fotos" },
];

/** `?casa=` sin `ver` siempre abrió «Mejorar un post»; sin nada, las casas. */
export function parteDe(ver: string | undefined, casa: string | undefined): ParteRedes {
  return PARTES_REDES.find((p) => p.id === ver)?.id ?? (casa ? "post" : "casas");
}

export function rutaRedes(parte: ParteRedes, casaId?: string | null): string {
  if (parte === "casas") return "/panel/redes";
  return `/panel/redes?${casaId ? `casa=${encodeURIComponent(casaId)}&` : ""}ver=${parte}`;
}

/** Dónde se hace cada pieza, en el estudio de la casa. */
export function rutaPieza(casaId: string, pieza: Pieza): string {
  const ver = { post: "imagen", historia: "imagen&formato=historia", video: "video", texto: "texto" }[pieza];
  return `/panel/propiedades/${casaId}/redes?ver=${ver}`;
}

/** Con qué se hace cada formato del calendario. El carrusel sale del orden de las fotos analizadas. */
export function hacerFormato(casaId: string, formato: FormatoContenido): { texto: string; href: string } {
  if (formato === "carrusel") return { texto: "Elegir las fotos", href: rutaRedes("fotos", casaId) };
  const pieza: Pieza = formato === "reel" ? "video" : formato;
  return { texto: HACER_PIEZA[pieza], href: rutaPieza(casaId, pieza) };
}

export const HACER_PIEZA: Record<Pieza, string> = { post: "Hacer el post", historia: "Hacer la historia", video: "Hacer el video", texto: "Escribir el texto" };
