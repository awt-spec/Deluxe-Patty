// «Compartir» del teléfono: pasa la imagen, el video, el PDF o el texto directo a Instagram, WhatsApp, TikTok o a las fotos, sin
// buscarlo en Descargas. No todos los navegadores lo tienen: donde no, quedan «Descargar» y «Copiar».

/** Lo que se usa de `navigator`. */
export interface Compartidor {
  share?: (datos: ShareData) => Promise<void>;
  canShare?: (datos: ShareData) => boolean;
}

/** Un archivo va solo: con texto al lado, varias aplicaciones toman el texto y botan la foto. El texto se copia aparte. */
const loQueVa = (que: File | string): ShareData => (typeof que === "string" ? { text: que } : { files: [que] });

export function puedeCompartir(nav: Compartidor | undefined, que: File | string): boolean {
  try {
    return !!nav?.share && !!nav.canShare?.(loQueVa(que));
  } catch {
    // Un navegador viejo que no entiende la pregunta: no puede.
    return false;
  }
}

/** Abre la lista de aplicaciones. "cancelado": la persona la cerró. */
export async function compartir(nav: Compartidor, que: File | string): Promise<"listo" | "cancelado" | "no_se_pudo"> {
  if (!nav.share) return "no_se_pudo";
  try {
    await nav.share(loQueVa(que));
    return "listo";
  } catch (e) {
    return e instanceof Error && e.name === "AbortError" ? "cancelado" : "no_se_pudo";
  }
}

/** "DEMO-01-historia.png": con el código de la casa, para encontrarlo después. */
export const nombreDeArchivo = (codigo: string, que: string, extension: string) =>
  `${codigo
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")}-${que}.${extension}`;
