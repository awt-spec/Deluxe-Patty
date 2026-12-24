import { rutaDeMarca } from "../marcas/archivo";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { createElement, type ReactElement } from "react";
import { enlaceWhatsAppConTexto } from "../anuncios/atribucion";
import type { PropiedadConFotos } from "../datos/tipos";
import { fotoParaDibujar } from "../redes/foto-imagen";
import { MAX_FOTOS_GALERIA } from "./diseno";
import { FichaPropiedad, type FotoFicha } from "./ficha";
import { prepararLetras } from "./letras";
import type { Marca } from "./marca";

export interface OpcionesFicha {
  propiedad: PropiedadConFotos;
  marca: Marca;
  /** Número de la asistente: el QR abre WhatsApp con la referencia de la propiedad. */
  whatsappAsistente: string | null;
}

/**
 * Fotos de la ficha, en orden: la mejorada cuando existe y la original si no (nunca una variante amueblada o
 * limpia). El PDF baja cada una: a lo sumo la portada y la galería.
 */
export function fotosDeFicha(propiedad: PropiedadConFotos): FotoFicha[] {
  return [...propiedad.fotos]
    .sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
    .slice(0, 1 + MAX_FOTOS_GALERIA)
    .map((f) => ({ src: f.mejorada_url ?? f.url, ilustrativa: false }));
}

// La portada va a página completa; las demás, a media página como mucho.
const PORTADA = { ancho: 1800, alto: 2400 };
const DE_GALERIA = { ancho: 1400, alto: 1400 };

/**
 * Las fotos ya bajadas y en JPEG. react-pdf no sabe leer WebP (así llegan muchas del sitio: la portada salía negra y la galería
 * vacía) y con las originales del teléfono el archivo pesaba decenas de megas. La que no se puede usar se salta y la siguiente
 * toma su lugar: una portada negra es peor que una foto menos.
 */
async function fotosListas(propiedad: PropiedadConFotos): Promise<FotoFicha[]> {
  const listas = await Promise.all(
    fotosDeFicha(propiedad).map(async (f, i): Promise<FotoFicha | null> => {
      // Un archivo de esta máquina (scripts/ficha-ejemplo.mts): lo lee react-pdf.
      if (!/^(https?|data):/.test(f.src)) return f;
      const lista = await fotoParaDibujar(f.src, i === 0 ? PORTADA : DE_GALERIA, "inside");
      if (lista.ok) return { ...f, src: lista.src };
      console.error(JSON.stringify({ evento: "foto_de_ficha_no_usada", motivo: lista.motivo, error: lista.error }));
      return null;
    }),
  );
  return listas.filter((f) => f !== null);
}

/** PDF de la ficha. Una marca sin logo (la neutra) muestra su nombre. */
export async function generarFicha({ propiedad, marca, whatsappAsistente }: OpcionesFicha): Promise<Buffer> {
  await prepararLetras();
  const enlace = whatsappAsistente
    ? enlaceWhatsAppConTexto(whatsappAsistente, `Hola, me interesa la propiedad ${propiedad.codigo} (${propiedad.titulo}).`)
    : null;
  const qr = enlace
    ? await QRCode.toDataURL(enlace, { margin: 0, width: 300, color: { dark: marca.colores.profundo, light: marca.colores.base } })
    : null;
  // Un logo local (marcas/<corredor>/…) se resuelve solo dentro de marcas/.
  let logo: string | null = null;
  if (marca.logoSobreProfundo) {
    logo = /^https?:\/\//.test(marca.logoSobreProfundo) ? marca.logoSobreProfundo : rutaDeMarca(marca.logoSobreProfundo);
    if (!logo) throw new Error("El logo de la marca no es un archivo de marcas/ ni una dirección https");
  }
  const documento = createElement(FichaPropiedad, {
    propiedad,
    marca,
    logo,
    whatsapp: whatsappAsistente,
    enlaceWhatsApp: enlace,
    qr,
    fotos: await fotosListas(propiedad),
  });
  return renderToBuffer(documento as unknown as ReactElement<DocumentProps>);
}
