// Reglas puras de los asistentes paso a paso del panel (app/panel/pasos/asistente-pasos.tsx): qué paso se ve,
// cuál sigue, cuál va antes y dónde se recuerda en el navegador. Sin React ni navegador, para poder probarlas.
//
// Una guía es una lista de pasos cuyo último es la pantalla final ("listo"). Cada paso puede estar "cumplido"
// según datos reales (hay casas, el anuncio ya está activo…): al llegar, la guía salta los pasos cumplidos y muestra
// el primero que falta; el que la persona abre a propósito se queda, aunque ya esté hecho.

/** El paso donde está y si se queda ahí aunque los datos lo den por hecho. */
export interface Eleccion<P extends string> {
  elegido: P | null;
  fijo: boolean;
}

export const indiceDe = <P extends string>(pasos: readonly P[], p: P) => Math.max(0, pasos.indexOf(p));

export const finalDe = <P extends string>(pasos: readonly P[]): P => pasos[pasos.length - 1];

export function siguientePaso<P extends string>(pasos: readonly P[], p: P): P {
  return pasos[Math.min(indiceDe(pasos, p) + 1, pasos.length - 1)];
}

export function anteriorPaso<P extends string>(pasos: readonly P[], p: P): P {
  return pasos[Math.max(indiceDe(pasos, p) - 1, 0)];
}

/** El primer paso que falta desde `desde` (incluido); si no falta ninguno, la pantalla final. */
export function primerNoCumplido<P extends string>(pasos: readonly P[], cumplido: (p: P) => boolean, desde: P | null = null): P {
  const inicio = desde ? indiceDe(pasos, desde) : 0;
  for (let i = inicio; i < pasos.length - 1; i++) if (!cumplido(pasos[i])) return pasos[i];
  return finalDe(pasos);
}

/** El paso que se muestra: el que abrió la persona o, desde el guardado (o el primero), el primero que falta. */
export function pasoVisible<P extends string>(pasos: readonly P[], e: Eleccion<P>, cumplido: (p: P) => boolean): P {
  if (e.fijo && e.elegido) return e.elegido;
  return primerNoCumplido(pasos, cumplido, e.elegido);
}

/** Abrir un paso. Si ya estaba hecho se queda; si no, la guía sigue sola cuando los datos lo marquen. */
export function alElegir<P extends string>(p: P, cumplido: (p: P) => boolean): Eleccion<P> {
  return { elegido: p, fijo: cumplido(p) };
}

export function alSiguiente<P extends string>(pasos: readonly P[], actual: P, cumplido: (p: P) => boolean): Eleccion<P> {
  return alElegir(siguientePaso(pasos, actual), cumplido);
}

export function alAtras<P extends string>(pasos: readonly P[], actual: P, cumplido: (p: P) => boolean): Eleccion<P> {
  return alElegir(anteriorPaso(pasos, actual), cumplido);
}

/** "Paso 2 de 5" (la pantalla final no cuenta). */
export function numeroDePaso<P extends string>(pasos: readonly P[], p: P): { numero: number; total: number } {
  const total = Math.max(1, pasos.length - 1);
  return { numero: Math.min(indiceDe(pasos, p) + 1, total), total };
}

// --- Dónde se recuerda -------------------------------------------------------------------------------

const SEGURO = /[^a-z0-9-]/g;

/** Clave de localStorage de una guía: "pasos:<guia>" o "pasos:<guia>:<id>" (un anuncio, una casa). */
export function clavePasos(guia: string, id?: string | null): string {
  const g = guia.toLowerCase().replace(SEGURO, "").slice(0, 40) || "guia";
  const i = (id ?? "").toLowerCase().replace(SEGURO, "").slice(0, 60);
  return i ? `pasos:${g}:${i}` : `pasos:${g}`;
}

/**
 * Lo guardado solo vale si es uno de los pasos de esta guía (un valor viejo o ajeno se ignora). Con `cumplido`, la
 * pantalla final guardada tampoco vale si los datos dicen que algo dejó de estar hecho (se apagó, se desconectó).
 */
export function pasoGuardado<P extends string>(pasos: readonly P[], valor: string | null | undefined, cumplido?: (p: P) => boolean): P | null {
  const p = pasos.find((x) => x === valor) ?? null;
  if (p && cumplido && p === finalDe(pasos) && pasos.slice(0, -1).some((x) => !cumplido(x))) return null;
  return p;
}
