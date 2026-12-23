import type { Casa } from "../crm/casas";
import { MIN_FOTOS_BUENAS } from "../panel/herramientas-patty";

// Redes sociales abre con las casas: qué material se puede sacar ya de cada una, qué le falta y cuál conviene publicar primero.
// Son reglas del código sobre la misma lista de Mis casas (`casasDe`), sin IA.

export type Pieza = "post" | "historia" | "video" | "texto";
export const NOMBRE_PIEZA: Record<Pieza, string> = { post: "Post", historia: "Historia", video: "Video", texto: "Texto" };

/** Con menos, el video se queda en la portada y poco más. */
export const MIN_FOTOS_VIDEO = 4;
/** Hasta cuándo una casa cuenta como nueva y desde cuándo como quieta (días). */
const DIAS_NUEVA = 14;
const DIAS_QUIETA = 14;

/** Lo que estas reglas miran de una casa. */
export type CasaMaterial = Pick<Casa, "id" | "estado" | "precio" | "fotos" | "mejoradas"> & {
  publicada: Pick<Casa["publicada"], "dias">;
  movimiento: Pick<Casa["movimiento"], "dias">;
  anuncio: Pick<Casa["anuncio"], "situacion" | "faltan">;
};

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que le ayudaría a la casa para redes; con esto se filtra la lista. */
export const FALTAS = { fotos: "Sin fotos", video: "Pocas fotos para el video", mejorar: "Con fotos sin mejorar", precio: "Sin precio" } as const;
export type Falta = keyof typeof FALTAS;

/** Cada pieza, con lo que le falta para poder hacerla (null si ya se puede); lo que le falta a la casa y, en una línea, lo mismo para leer. */
export function materialDe(c: Pick<CasaMaterial, "precio" | "fotos" | "mejoradas">): {
  piezas: { pieza: Pieza; falta: string | null }[];
  faltas: Falta[];
  nota: string;
} {
  const sinFoto = c.fotos === 0 ? "Sin fotos" : null;
  const paraVideo = Math.max(0, MIN_FOTOS_VIDEO - c.fotos);
  const faltan = `${paraVideo === 1 ? "Falta" : "Faltan"} ${cuantos(paraVideo, "foto", "fotos")}`;
  const sinMejorar = Math.max(0, c.fotos - c.mejoradas);
  const fotos = cuantos(c.fotos, "foto", "fotos");
  return {
    piezas: [
      { pieza: "post", falta: sinFoto },
      { pieza: "historia", falta: sinFoto },
      { pieza: "video", falta: sinFoto ?? (paraVideo ? faltan : null) },
      { pieza: "texto", falta: null },
    ],
    faltas: [sinFoto && "fotos", !sinFoto && paraVideo && "video", sinMejorar && "mejorar", !c.precio && "precio"].filter((x): x is Falta => !!x),
    nota: [
      sinFoto ?? (sinMejorar === 0 ? fotos : sinMejorar === c.fotos ? `${fotos} sin mejorar` : `${fotos}, ${sinMejorar} sin mejorar`),
      !sinFoto && paraVideo ? `${faltan} más para el video` : null,
      c.precio ? null : "Sin precio",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/** Los hechos de arriba de la pantalla: «11 casas · 9 listas para post, historia y video · 1 sin fotos». */
export function resumenDeMaterial(casas: Pick<CasaMaterial, "precio" | "fotos" | "mejoradas">[]): string {
  const listas = casas.filter((c) => c.fotos >= MIN_FOTOS_VIDEO).length;
  const sinFotos = casas.filter((c) => c.fotos === 0).length;
  return [cuantos(casas.length, "casa", "casas"), listas ? `${cuantos(listas, "lista", "listas")} para post, historia y video` : null, sinFotos ? `${sinFotos} sin fotos` : null].filter(Boolean).join(" · ");
}

export interface Sugerencia {
  casaId: string;
  motivo: "anuncio" | "nueva" | "quieta";
  razon: string;
  /** Con qué empezar. */
  pieza: Pieza;
}

function vence(dias: number | null): string {
  if (dias === null) return "Su anuncio ya venció";
  if (dias < 0) return dias === -1 ? "Su anuncio venció ayer" : `Su anuncio venció hace ${-dias} días`;
  return dias === 0 ? "Su anuncio vence hoy" : dias === 1 ? "Su anuncio vence mañana" : `Su anuncio vence en ${dias} días`;
}

/**
 * Hasta `max` casas activas con fotos, cada una con su razón: la del anuncio que vence o venció, la nueva con buenas fotos y la
 * que lleva más días sin movimiento. Si queda lugar, siguen las que más urgen. Vacío si ninguna lo pide.
 */
export function quePublicarPrimero(casas: CasaMaterial[], max = 3): Sugerencia[] {
  const activas = casas.filter((c) => c.estado === "activa" && c.fotos > 0);
  const video = (c: CasaMaterial, pieza: Pieza): Pieza => (pieza === "video" && c.fotos < MIN_FOTOS_VIDEO ? "post" : pieza);
  const anuncio = activas
    .filter((c) => c.anuncio.situacion === "por_vencer" || c.anuncio.situacion === "vencido")
    .sort((a, b) => (a.anuncio.faltan ?? 0) - (b.anuncio.faltan ?? 0))
    .map((c): Sugerencia => ({ casaId: c.id, motivo: "anuncio", razon: vence(c.anuncio.faltan), pieza: "historia" }));
  const nuevas = activas
    .filter((c) => c.publicada.dias <= DIAS_NUEVA && c.fotos >= MIN_FOTOS_BUENAS)
    .sort((a, b) => a.publicada.dias - b.publicada.dias)
    .map((c): Sugerencia => ({
      casaId: c.id,
      motivo: "nueva",
      razon: `Nueva: ${c.publicada.dias === 0 ? "publicada hoy" : `${cuantos(c.publicada.dias, "día", "días")} publicada`} y ${c.fotos} fotos`,
      pieza: video(c, "video"),
    }));
  const quietas = activas
    .filter((c) => c.movimiento.dias >= DIAS_QUIETA)
    .sort((a, b) => b.movimiento.dias - a.movimiento.dias)
    .map((c): Sugerencia => ({ casaId: c.id, motivo: "quieta", razon: `${c.movimiento.dias} días sin movimiento`, pieza: "post" }));

  const lista: Sugerencia[] = [];
  const sumar = (s: Sugerencia | undefined) => {
    if (s && lista.length < max) lista.push(s);
  };
  const libre = (s: Sugerencia) => !lista.some((x) => x.casaId === s.casaId);
  // Primero una de cada motivo; luego, las que sigan en el orden de la urgencia.
  for (const grupo of [anuncio, nuevas, quietas]) sumar(grupo.find(libre));
  for (const s of [...anuncio, ...quietas, ...nuevas]) if (libre(s)) sumar(s);
  return lista;
}
