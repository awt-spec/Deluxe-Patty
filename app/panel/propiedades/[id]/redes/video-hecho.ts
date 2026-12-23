"use client";

import { useSyncExternalStore } from "react";
import type { FormatoVideo } from "@/lib/redes/video";

// El último video que se grabó en esta pestaña. Se queda en la memoria del navegador al pasar a otra pantalla: así la guía para
// subirlo puede compartirlo sin volver a grabar. Uno solo (pesa decenas de MB), y se va al recargar.

export interface VideoHecho {
  casaId: string;
  archivo: File;
  /** Dirección local del archivo, para verlo y bajarlo otra vez. */
  url: string;
  extension: "mp4" | "webm";
  /** Si salió en el MP4 que aceptan todas las aplicaciones. */
  h264: boolean;
  formato: FormatoVideo;
  /** Cómo estaba el video al grabarlo: si ya no es igual, el archivo es de antes. */
  huella: string;
}

let ultimo: VideoHecho | null = null;
const oyentes = new Set<() => void>();

export function guardarVideoHecho(v: Omit<VideoHecho, "url">) {
  if (ultimo) URL.revokeObjectURL(ultimo.url);
  ultimo = { ...v, url: URL.createObjectURL(v.archivo) };
  for (const o of oyentes) o();
}

export function useVideoHecho(casaId: string): VideoHecho | null {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    () => (ultimo?.casaId === casaId ? ultimo : null),
    () => null,
  );
}

export interface Musica {
  archivo: File;
  nombre: string;
  duracion: number;
}

/** La canción que se eligió, también solo en la memoria: no se sube ni se guarda. */
let musica: { casaId: string; elegida: Musica } | null = null;
export const recordarMusica = (casaId: string, elegida: Musica | null) => {
  musica = elegida && { casaId, elegida };
};
export const musicaElegida = (casaId: string): Musica | null => (musica?.casaId === casaId ? musica.elegida : null);

/** Lo que se dice si el archivo no salió en el formato que aceptan todas las aplicaciones. */
export const avisoDeFormato = (v: Pick<VideoHecho, "extension" | "h264">) =>
  v.h264
    ? null
    : `${v.extension === "webm" ? "Salió en WebM." : "Este navegador no lo grabó en el MP4 más común."} WhatsApp e Instagram a veces piden MP4 (H.264): si no lo aceptan, hazlo desde Safari en el iPhone o en Google Chrome actualizado.`;
