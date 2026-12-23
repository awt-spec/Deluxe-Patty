"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * El enlace de listas y botones: pide la pantalla cuando el ratón o el dedo llega, no al dibujarse. Pedir por adelantado las 30 filas
 * a la vista eran 30 visitas al servidor (cada una con su sesión y su consulta) que casi nadie aprovecha.
 */
export function EnlaceRapido({ onMouseEnter, onTouchStart, ...props }: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [cerca, setCerca] = useState(false);
  return (
    <Link
      {...props}
      prefetch={cerca ? null : false}
      onMouseEnter={(e) => {
        setCerca(true);
        onMouseEnter?.(e);
      }}
      onTouchStart={(e) => {
        setCerca(true);
        onTouchStart?.(e);
      }}
    />
  );
}
