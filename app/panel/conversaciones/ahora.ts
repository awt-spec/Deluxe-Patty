"use client";

import { useEffect, useState } from "react";

const CADA_MS = 30_000;

/**
 * La hora del servidor, que sigue andando mientras la pantalla está abierta: sin esto, «hace 5 min» se queda así toda la tarde. Empieza
 * con la misma del servidor, y no con la del aparato, que puede estar mal puesta.
 */
export function useAhora(iso: string): string {
  const [pasado, setPasado] = useState({ iso, ms: 0 });
  useEffect(() => {
    const desde = performance.now();
    const reloj = setInterval(() => {
      if (document.visibilityState === "visible") setPasado({ iso, ms: performance.now() - desde });
    }, CADA_MS);
    return () => clearInterval(reloj);
  }, [iso]);
  return pasado.iso === iso && pasado.ms > 0 ? new Date(Date.parse(iso) + pasado.ms).toISOString() : iso;
}
