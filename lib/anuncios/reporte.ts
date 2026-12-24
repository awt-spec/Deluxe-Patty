import { diasEntreFechas } from "../agenda/tiempo";
import type { AnuncioResumen } from "../datos/tipos";
import { comoSeCerro } from "./casa-cerrada";
import { DIAS_POR_VENCER, DIAS_SIN_CONTACTOS } from "./rendimiento";
import { conSuFecha, diasParaVencer } from "./vigencia";

export const DIAS_REPORTE = 30;

/** Un anuncio con sus clientes. Sin fecha de publicación o sin casa, el reporte no supone nada. */
export interface AnuncioReporte extends AnuncioResumen {
  publicado_en?: string | null;
  casa_estado?: string | null;
}

/** Qué anuncios traen contactos y cuáles conviene mejorar, renovar o quitar. Lo arma el código. */
export function armarReporte(anuncios: AnuncioReporte[], hoy: string): string {
  const publicados = anuncios.filter((a) => a.estado !== "borrador").sort((a, b) => b.contactos_periodo - a.contactos_periodo);
  if (publicados.length === 0) {
    return "Todavía no tengo anuncios tuyos de Encuentra24: cuando publiques uno, aquí te digo cuántos contactos te trae.";
  }
  const nombre = (a: AnuncioReporte) => a.titulo ?? a.propiedad_titulo ?? `ref. ${a.referencia}`;
  const conContactos = publicados.filter((a) => a.contactos_periodo > 0);
  const enOferta = publicados.filter((a) => !comoSeCerro(a.casa_estado));
  const vencidos = enOferta.filter((a) => a.estado === "vencido" || (a.estado === "activo" && conSuFecha(a.estado, a.vence_en, hoy) === "vencido"));
  const activos = enOferta.filter((a) => a.estado === "activo" && !vencidos.includes(a));
  const faltan = (a: AnuncioReporte) => (a.vence_en ? diasParaVencer(a.vence_en, hoy) : null) ?? Infinity;
  const nuevo = (a: AnuncioReporte) => !!a.publicado_en && diasEntreFechas(a.publicado_en.slice(0, 10), hoy) < DIAS_SIN_CONTACTOS;
  const sinContactos = activos.filter((a) => a.contactos_periodo === 0);

  const l = [`*Tus anuncios de Encuentra24 (últimos ${DIAS_REPORTE} días)*`];
  const parte = (titulo: string, suyos: AnuncioReporte[], detalle: (a: AnuncioReporte) => string = () => "") => {
    if (suyos.length) l.push("", `*${titulo}*`, ...suyos.map((a) => `• ${nombre(a)}${detalle(a)}`));
  };
  if (!conContactos.length) l.push("", "Ningún anuncio te trajo contactos en este tiempo.");
  parte("Traen contactos", conContactos, (a) => `: ${a.contactos_periodo} ${a.contactos_periodo === 1 ? "contacto" : "contactos"}`);
  parte("Sin contactos: conviene mejorar foto principal, título o precio", sinContactos.filter((a) => !nuevo(a)));
  parte("Recién publicados, todavía sin contactos: dales dos semanas", sinContactos.filter(nuevo));
  parte("Por vencer: renuévalos", activos.filter((a) => faltan(a) <= DIAS_POR_VENCER), (a) => {
    const d = faltan(a);
    return `: ${d === 0 ? "vence hoy" : `vence en ${d} ${d === 1 ? "día" : "días"}`}`;
  });
  parte("Vencidos", vencidos);
  parte("La casa ya se vendió o se alquiló: quita el anuncio de Encuentra24", publicados.filter((a) => comoSeCerro(a.casa_estado)));
  l.push("", "Solo cuento contactos que llegaron por el enlace de WhatsApp del anuncio.");
  return l.join("\n");
}
