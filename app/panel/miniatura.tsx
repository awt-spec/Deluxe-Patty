"use client";

import { useState, type ImgHTMLAttributes } from "react";
import { miniatura } from "@/lib/fotos/miniatura";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & { src: string; ancho?: number };

/** Una casita gris: lo que se ve si la foto ya no está, en vez del ícono roto del navegador. */
const SIN_FOTO = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="#e9efec" d="M0 0h48v48H0z"/><path d="M15 24l9-8 9 8M18 22v10h12V22" fill="none" stroke="#7b8a92" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
)}`;

/** `<img>` con la miniatura del Storage; si no carga, vuelve a la original y, si tampoco, a una casita. Solo para fotos chicas. */
export function Miniatura({ src, ancho = 480, alt = "", ...resto }: Props) {
  // Por dirección: si la misma casilla pasa a mostrar otra foto, se intenta desde el principio.
  const [fallaron, setFallaron] = useState<{ src: string; cuantas: number }>({ src, cuantas: 0 });
  const chica = miniatura(src, ancho);
  const opciones = [...new Set([chica, src, SIN_FOTO])];
  const cuantas = fallaron.src === src ? fallaron.cuantas : 0;
  const usa = opciones[Math.min(cuantas, opciones.length - 1)];
  // eslint-disable-next-line @next/next/no-img-element -- fotos del Storage ya achicadas; next/image no aporta aquí
  return <img {...resto} alt={alt} src={usa} onError={() => usa !== SIN_FOTO && setFallaron({ src, cuantas: cuantas + 1 })} />;
}
