"use client";

import { useState, type ImgHTMLAttributes } from "react";
import { miniatura } from "@/lib/fotos/miniatura";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & { src: string; ancho?: number };

/** `<img>` con la miniatura del Storage; si no carga, vuelve a la original. Solo para fotos chicas. */
export function Miniatura({ src, ancho = 480, alt = "", ...resto }: Props) {
  const chica = miniatura(src, ancho);
  const [falla, setFalla] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element -- fotos del Storage ya achicadas; next/image no aporta aquí
  return <img {...resto} alt={alt} src={falla ? src : chica} onError={() => !falla && chica !== src && setFalla(true)} />;
}
