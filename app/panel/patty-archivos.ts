import { MAX_ARCHIVOS_PATTY, MAX_BASE64_PATTY, MAX_BYTES_PATTY, TEXTO_MAX_PATTY } from "@/lib/panel/adjuntos-limites";
import type { ArchivoListo } from "@/lib/panel/patty-charla";
import { nuevoId } from "@/lib/panel/patty-conversaciones";
import { leerDocumento } from "./patty-acciones";
import { porQueFallo } from "./patty-falla";

// Los archivos que se le mandan a la asistente, preparados en el teléfono: las fotos se achican, un video se vuelve unos
// cuantos cuadros (no se manda el video) y Word, Excel o texto se leen en el servidor. Nada de esto queda guardado.

/** Lo que se puede elegir. */
export const ACEPTA = "image/*,video/*,application/pdf,.pdf,.docx,.xlsx,.txt,.csv,.tsv,.md";
const DOCUMENTO = /\.(docx|xlsx|txt|csv|tsv|md)$/i;
const CUADROS = 6;
const MAX_VIDEO_SEG = 300;

async function achicar(archivo: File, lado: number, calidad: number): Promise<string> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = mal;
      i.src = url;
    });
    const escala = Math.min(1, lado / Math.max(img.width, img.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(img.width * escala);
    lienzo.height = Math.round(img.height * escala);
    lienzo.getContext("2d")!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL("image/jpeg", calidad);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const aBase64 = (archivo: File) =>
  new Promise<string>((ok, mal) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = mal;
    r.readAsDataURL(archivo);
  });

const esperar = (el: HTMLVideoElement, evento: "loadedmetadata" | "seeked", ms: number) =>
  new Promise<void>((ok, mal) => {
    const t = setTimeout(() => mal(new Error("tiempo")), ms);
    el.addEventListener(
      evento,
      () => {
        clearTimeout(t);
        ok();
      },
      { once: true },
    );
    el.addEventListener("error", () => mal(new Error("video")), { once: true });
  });

export const minutosYSegundos = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Cuadros repartidos a lo largo de un video. */
async function cuadrosDeVideo(archivo: File, cuantos: number): Promise<{ datos: string; mini: string; segundo: number }[]> {
  const url = URL.createObjectURL(archivo);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await esperar(v, "loadedmetadata", 20_000);
    // Algunos videos (grabaciones de pantalla, webm) no declaran su duración: saltando al final el navegador la calcula.
    if (!Number.isFinite(v.duration)) {
      await new Promise<void>((ok) => {
        const t = setTimeout(ok, 5000);
        v.addEventListener("timeupdate", () => (clearTimeout(t), ok()), { once: true });
        v.currentTime = 1e9;
      });
      v.currentTime = 0;
    }
    if (!Number.isFinite(v.duration) || v.duration <= 0) throw new Error("duracion");
    if (v.duration > MAX_VIDEO_SEG) throw new Error("largo");
    const salida: { datos: string; mini: string; segundo: number }[] = [];
    const lienzo = document.createElement("canvas");
    for (let i = 0; i < cuantos; i++) {
      const segundo = (v.duration * (i + 0.5)) / cuantos;
      v.currentTime = segundo;
      await esperar(v, "seeked", 15_000);
      const escala = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
      lienzo.width = Math.round(v.videoWidth * escala);
      lienzo.height = Math.round(v.videoHeight * escala);
      lienzo.getContext("2d")!.drawImage(v, 0, 0, lienzo.width, lienzo.height);
      const grande = lienzo.toDataURL("image/jpeg", 0.72);
      const chica = document.createElement("canvas");
      chica.width = 220;
      chica.height = Math.max(1, Math.round((220 * lienzo.height) / lienzo.width));
      chica.getContext("2d")!.drawImage(lienzo, 0, 0, chica.width, chica.height);
      salida.push({ datos: grande.split(",")[1] ?? "", mini: chica.toDataURL("image/jpeg", 0.6), segundo });
    }
    return salida;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Uno solo, listo para mandar, o por qué no se pudo. `cupo`: cuántos caben todavía (un video saca menos cuadros). */
async function preparar(archivo: File, cupo: number): Promise<ArchivoListo[] | string> {
  const { type } = archivo;
  // Lo que se pega (una captura) a veces llega sin nombre.
  const nombre = archivo.name || (type.startsWith("image/") ? "foto.jpg" : "archivo");
  if (type.startsWith("image/")) {
    try {
      const grande = await achicar(archivo, 1400, 0.78);
      const datos = grande.split(",")[1] ?? "";
      const miniatura = await achicar(archivo, 220, 0.7);
      return [{ id: nuevoId(), tipo: "imagen", nombre, miniatura, mediaType: "image/jpeg", datos, tamano: datos.length, original: archivo }];
    } catch {
      return "No pude leer uno de los archivos.";
    }
  }
  if (type.startsWith("video/")) {
    try {
      const cuadros = await cuadrosDeVideo(archivo, Math.min(CUADROS, cupo));
      const grupo = nuevoId();
      return cuadros.map((c) => ({
        id: nuevoId(),
        tipo: "imagen",
        nombre: `${nombre} · ${minutosYSegundos(c.segundo)}`,
        miniatura: c.mini,
        mediaType: "image/jpeg",
        datos: c.datos,
        tamano: c.datos.length,
        grupo,
      }));
    } catch (e) {
      return (e as Error)?.message === "largo"
        ? `"${nombre}" dura más de 5 minutos. Manda uno más corto.`
        : `No pude abrir el video "${nombre}". Prueba con otro, o mándame algunas fotos de la casa.`;
    }
  }
  const pesa = `"${nombre}" pesa más de ${TEXTO_MAX_PATTY}. Manda uno más liviano o solo las páginas que importan.`;
  if (type === "application/pdf" || /\.pdf$/i.test(nombre)) {
    if (archivo.size > MAX_BYTES_PATTY) return pesa;
    try {
      const datos = await aBase64(archivo);
      return [{ id: nuevoId(), tipo: "pdf", nombre, mediaType: "application/pdf", datos, tamano: datos.length }];
    } catch {
      return "No pude leer uno de los archivos.";
    }
  }
  if (DOCUMENTO.test(nombre)) {
    if (archivo.size > MAX_BYTES_PATTY) return pesa;
    const fd = new FormData();
    fd.set("archivo", archivo);
    try {
      const r = await leerDocumento(fd);
      return r.ok ? [{ id: nuevoId(), tipo: "texto", nombre: r.nombre, mediaType: "text/plain", datos: r.texto, tamano: r.texto.length }] : r.motivo;
    } catch (e) {
      return porQueFallo(e, `No pude leer "${nombre}". Revisa la conexión y vuelve a adjuntarlo.`);
    }
  }
  return "Puedo leer fotos, videos cortos, PDF, Word (.docx), Excel (.xlsx) y texto (.txt, .csv).";
}

/** Los que caben junto a los que ya había, y qué decir de los que no. */
export async function prepararArchivos(elegidos: File[], yaHay: ArchivoListo[]): Promise<{ listos: ArchivoListo[]; aviso: string | null }> {
  const listos: ArchivoListo[] = [];
  let aviso: string | null = null;
  for (const archivo of elegidos) {
    const antes = [...yaHay, ...listos];
    if (antes.length >= MAX_ARCHIVOS_PATTY) {
      aviso = `Solo caben ${MAX_ARCHIVOS_PATTY} archivos por mensaje.`;
      break;
    }
    const r = await preparar(archivo, MAX_ARCHIVOS_PATTY - antes.length);
    if (typeof r === "string") {
      aviso = r;
      continue;
    }
    if ([...antes, ...r].reduce((n, a) => n + a.tamano, 0) > MAX_BASE64_PATTY) {
      aviso = `Entre todos pesan más de ${TEXTO_MAX_PATTY}. Manda menos archivos o más livianos.`;
      continue;
    }
    listos.push(...r);
  }
  return { listos, aviso };
}

/**
 * Fotos para ponérselas a una casa o subirlas al sitio: la asistente no las lee, así que solo se saca la miniatura y no cuenta
 * lo que pesan. El archivo va tal cual.
 */
export async function prepararFotos(elegidas: File[], caben: number): Promise<{ listos: ArchivoListo[]; aviso: string | null }> {
  const fotos = elegidas.filter((a) => a.type.startsWith("image/"));
  const listos: ArchivoListo[] = [];
  for (const foto of fotos.slice(0, caben)) {
    try {
      listos.push({ id: nuevoId(), tipo: "imagen", nombre: foto.name || "foto.jpg", miniatura: await achicar(foto, 220, 0.7), mediaType: "image/jpeg", datos: "", tamano: 0, original: foto });
    } catch {
      // Un archivo dañado o de un tipo que este navegador no abre: se dice abajo cuántas faltan.
    }
  }
  const malas = Math.min(fotos.length, caben) - listos.length;
  const aviso =
    fotos.length === 0
      ? "Elige fotos: los videos y documentos mándalos con el clip."
      : malas > 0
        ? `${malas === 1 ? "Una foto no se pudo abrir" : `${malas} fotos no se pudieron abrir`} en este aparato.`
        : fotos.length > caben
          ? `Uso las primeras ${caben}: las demás mándalas después.`
          : null;
  return { listos, aviso };
}

/** Los archivos que vienen al pegar o al soltar (no el texto). */
export function archivosDe(datos: DataTransfer | null): File[] {
  return [...(datos?.items ?? [])].filter((i) => i.kind === "file").flatMap((i) => i.getAsFile() ?? []);
}
