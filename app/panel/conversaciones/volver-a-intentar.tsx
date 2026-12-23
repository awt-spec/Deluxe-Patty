"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Vuelve a leer la pantalla sin recargarla. */
export function VolverAIntentar() {
  const router = useRouter();
  const [leyendo, empezar] = useTransition();
  return (
    <button type="button" className="u-boton" onClick={() => empezar(() => router.refresh())} aria-busy={leyendo} disabled={leyendo}>
      {leyendo ? "Leyendo…" : "Volver a intentar"}
    </button>
  );
}
