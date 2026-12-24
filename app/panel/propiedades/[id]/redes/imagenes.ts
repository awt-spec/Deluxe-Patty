"use client";

import { useCallback, useEffect, useState } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";

// Las imágenes para redes que arma el servidor (./imagen), pedidas como archivo: así se sabe si fallaron y por qué, y el mismo
// archivo sirve para verla y para «Compartir», que en el teléfono tiene que estar listo antes del toque.

export interface ImagenArmada {
  vista: string;
  archivo: File;
}

const MAX = 10;
const NO_SE_PUDO = "No se pudo armar la imagen. Inténtalo de nuevo en un momento.";

/** El servidor contestó por qué no pudo: se muestra tal cual, está escrito para la corredora. */
class SinImagen extends Error {}

async function motivo(r: Response): Promise<string> {
  if (r.redirected || (r.headers.get("content-type") ?? "").includes("html")) return mensajeDeFalla("sesion");
  try {
    const cuerpo: unknown = await r.json();
    const texto = typeof cuerpo === "object" && cuerpo !== null && "error" in cuerpo ? cuerpo.error : null;
    return typeof texto === "string" && texto ? texto : NO_SE_PUDO;
  } catch {
    // No era la respuesta de la ruta (un error del servidor de por medio): va la frase general.
    return NO_SE_PUDO;
  }
}

/** Las ya armadas en esta visita: volver a la foto de antes no la pide otra vez. Se sueltan al salir. */
export class Imagenes {
  private listas = new Map<string, ImagenArmada>();

  async armar(direccion: string, nombre: string, senal: AbortSignal): Promise<ImagenArmada> {
    const ya = this.listas.get(direccion);
    if (ya) {
      // Al final de la fila: la última usada es la última que se suelta.
      this.listas.delete(direccion);
      this.listas.set(direccion, ya);
      return ya;
    }
    const r = await fetch(direccion, { signal: senal });
    if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/")) throw new SinImagen(await motivo(r));
    const archivo = new File([await r.blob()], nombre, { type: "image/png" });
    const nueva = { vista: URL.createObjectURL(archivo), archivo };
    this.listas.set(direccion, nueva);
    for (const [vieja, img] of this.listas) {
      if (this.listas.size <= MAX) break;
      URL.revokeObjectURL(img.vista);
      this.listas.delete(vieja);
    }
    return nueva;
  }

  soltar() {
    for (const img of this.listas.values()) URL.revokeObjectURL(img.vista);
    this.listas.clear();
  }
}

export function useImagenes(): Imagenes {
  const [imagenes] = useState(() => new Imagenes());
  useEffect(() => () => imagenes.soltar(), [imagenes]);
  return imagenes;
}

export interface EstadoImagen {
  /** La que se ve: mientras se arma otra, la anterior. */
  imagen: ImagenArmada | null;
  cargando: boolean;
  error: string | null;
  reintentar: () => void;
}

/** La imagen de esa dirección (null: todavía no se necesita). */
export function useImagen(imagenes: Imagenes, direccion: string | null, nombre: string): EstadoImagen {
  const [r, setR] = useState<{ de: string; imagen: ImagenArmada | null; error: string | null }>({ de: "", imagen: null, error: null });
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    if (!direccion) return;
    const corte = new AbortController();
    imagenes.armar(direccion, nombre, corte.signal).then(
      (imagen) => {
        if (!corte.signal.aborted) setR({ de: direccion, imagen, error: null });
      },
      (e: unknown) => {
        if (corte.signal.aborted) return;
        const error = e instanceof SinImagen ? e.message : mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "armar la imagen");
        setR({ de: direccion, imagen: null, error });
      },
    );
    return () => corte.abort();
  }, [imagenes, direccion, nombre, intento]);
  const reintentar = useCallback(() => {
    setR({ de: "", imagen: null, error: null });
    setIntento((n) => n + 1);
  }, []);
  return { imagen: r.imagen, cargando: !!direccion && r.de !== direccion, error: r.de === direccion ? r.error : null, reintentar };
}
