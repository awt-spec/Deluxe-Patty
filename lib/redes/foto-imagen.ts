import { readFile } from "node:fs/promises";
import { leerConTope } from "../http/cuerpo";
import { rutaDeMarca } from "../marcas/archivo";
import { ErrorDatos, errorSeguro } from "../monitoreo/errores";
import { tipoImagen } from "./analisis-fotos";

// La foto de la casa y el logo, listos para dibujarlos en la imagen para redes y en los PDF. Quien dibuja (next/og y react-pdf)
// no sabe leer WebP y dejaba ese espacio en blanco sin avisar; y si la foto la bajaba él y no podía, la respuesta se cortaba a la
// mitad. Por eso se bajan y se convierten antes de dibujar, y lo que no se puede vuelve con su motivo para que se explique.

/** El mismo tope del bucket de fotos: lo que cabe ahí se puede usar aquí. */
const MAX_BYTES = 15 * 1024 * 1024;
const TIEMPO_MS = 12_000;

export type MotivoFoto = "no_se_pudo_bajar" | "muy_pesada" | "no_es_foto" | "danada" | "sin_conversor";
interface NoSePudo {
  ok: false;
  motivo: MotivoFoto;
  /** Para el registro (tipo y código, nunca la dirección). */
  error: string;
}
export type FotoLista = { ok: true; src: string } | NoSePudo;

const noSePudo = (motivo: MotivoFoto, error: string): NoSePudo => ({ ok: false, motivo, error });
const comoDato = (bytes: Uint8Array, tipo: string) => `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}`;

/** `sharp` llega con Next, no está en package.json: si algún despliegue no lo trae, las fotos JPG y PNG siguen saliendo. */
async function conversor() {
  try {
    return (await import("sharp")).default;
  } catch {
    return null;
  }
}

async function bajar(url: string): Promise<{ ok: true; bytes: Uint8Array } | NoSePudo> {
  try {
    const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(TIEMPO_MS) });
    if (!r.ok) return noSePudo("no_se_pudo_bajar", `estado ${r.status}`);
    const bytes = await leerConTope(r.body, MAX_BYTES);
    return bytes ? { ok: true, bytes } : noSePudo("muy_pesada", "pasa de 15 MB");
  } catch (e) {
    return noSePudo("no_se_pudo_bajar", errorSeguro(e));
  }
}

/**
 * La foto en JPEG, o el motivo por el que no se puede usar. "cover" la recorta a su caja; "inside" la deja entera y sin pasar de
 * esa medida (la recorta quien dibuja). `url` ya viene comprobada (fotosParaRedes, fotosPropias).
 */
export async function fotoParaDibujar(url: string, caja: { ancho: number; alto: number }, ajuste: "cover" | "inside" = "cover"): Promise<FotoLista> {
  const foto = await bajar(url);
  if (!foto.ok) return foto;
  const tipo = tipoImagen(foto.bytes);
  if (!tipo) return noSePudo("no_es_foto", "tipo desconocido");
  const sharp = await conversor();
  if (!sharp) return tipo === "image/webp" ? noSePudo("sin_conversor", tipo) : { ok: true, src: comoDato(foto.bytes, tipo) };
  try {
    const lista = await sharp(foto.bytes)
      // Un JPEG del teléfono puede venir acostado con una marca que dice cómo girarlo; al convertirlo esa marca se pierde.
      .autoOrient()
      .resize(caja.ancho, caja.alto, { fit: ajuste, withoutEnlargement: ajuste === "inside" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 92 })
      .toBuffer();
    return { ok: true, src: comoDato(lista, "image/jpeg") };
  } catch (e) {
    return noSePudo("danada", errorSeguro(e));
  }
}

/** El logo de la marca para dibujarlo; null si no hay o no se puede leer (en su lugar va el nombre del corredor). */
export async function logoParaDibujar(logo: string | undefined): Promise<string | null> {
  if (!logo) return null;
  try {
    const bytes = await leerLogo(logo);
    const tipo = tipoImagen(bytes);
    if (tipo && tipo !== "image/webp") return comoDato(bytes, tipo);
    const sharp = tipo ? await conversor() : null;
    if (!sharp) throw new ErrorDatos("logo_redes", "formato", "");
    return comoDato(await sharp(bytes).png().toBuffer(), "image/png");
  } catch (e) {
    console.error(JSON.stringify({ evento: "error_logo_redes", error: errorSeguro(e) }));
    return null;
  }
}

async function leerLogo(logo: string): Promise<Uint8Array> {
  if (/^https:\/\//.test(logo)) {
    const bajado = await bajar(logo);
    if (!bajado.ok) throw new ErrorDatos("logo_redes", bajado.motivo, "");
    return bajado.bytes;
  }
  const archivo = rutaDeMarca(logo);
  if (!archivo) throw new ErrorDatos("logo_redes", "ruta", "");
  return readFile(archivo);
}
