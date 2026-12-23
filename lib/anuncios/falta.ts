import { leerTextoPreparado } from "../encuentra24/llenar";
import { comoSeCerro } from "./casa-cerrada";

export interface FaltaAnuncio {
  clave: "casa" | "texto" | "fotos" | "whatsapp";
  texto: string;
  /** true: así no se puede publicar. false: se puede, pero hay que saberlo antes. */
  bloquea: boolean;
  /** Dónde se arregla; null si lo arregla soporte. */
  href: string | null;
  boton: string | null;
}

/** Qué falta antes de empezar a publicar un anuncio (vacío = está listo). Primero lo que no deja publicar. */
export function faltaParaPublicar(p: {
  /** `anuncios_e24.texto_preparado`, tal como está en la base. */
  texto_preparado: unknown;
  casa: { id: string; estado: string; fotos: unknown } | null;
  /** El número de la asistente: sin él, el texto no lleva el enlace con la referencia. */
  whatsapp_numero: string | null | undefined;
  /** Cómo se llama la asistente. */
  asistente: string;
}): FaltaAnuncio[] {
  if (!p.casa) return [{ clave: "casa", texto: "La casa de este anuncio ya no está en Mis casas.", bloquea: true, href: "/panel/propiedades", boton: "Ver Mis casas" }];
  const ficha = `/panel/propiedades/${p.casa.id}`;
  const cerrada = comoSeCerro(p.casa.estado);
  if (cerrada) return [{ clave: "casa", texto: `Esta casa ya ${cerrada}: no publiques este anuncio.`, bloquea: true, href: ficha, boton: "Ver la casa" }];
  const faltas: FaltaAnuncio[] = [];
  if (!leerTextoPreparado(p.texto_preparado).es) {
    faltas.push({ clave: "texto", texto: "Falta preparar el título y la descripción.", bloquea: true, href: `${ficha}?hacer=anunciar`, boton: "Prepararlos" });
  }
  if (!Array.isArray(p.casa.fotos) || !p.casa.fotos.length) {
    faltas.push({ clave: "fotos", texto: "La casa no tiene fotos y Encuentra24 no deja publicar sin al menos una.", bloquea: true, href: `${ficha}?ver=fotos#fotos`, boton: "Subir fotos" });
  }
  if (p.casa.estado === "inactiva") {
    faltas.push({
      clave: "casa",
      texto: `La casa está pausada en Mis casas: ${p.asistente} no la conoce mientras tanto y no puede contestarle a quien escriba. Vuelve a ofrecerla antes de publicar.`,
      bloquea: false,
      href: ficha,
      boton: "Ver la casa",
    });
  }
  if (!p.whatsapp_numero?.trim()) {
    faltas.push({
      clave: "whatsapp",
      texto: `Falta el número de WhatsApp de ${p.asistente}: el texto sale sin tu enlace, así que no vas a saber quién escribió por este anuncio y la extensión no lo va a reconocer. Pídeselo a soporte.`,
      bloquea: false,
      href: null,
      boton: null,
    });
  }
  return faltas;
}
