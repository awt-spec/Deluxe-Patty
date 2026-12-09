"use client";

import { useEffect, useRef } from "react";

// En computadora el contenido va abierto (como siempre); en el teléfono arranca plegado detrás de su resumen, para que
// la tarjeta del dueño sea corta. En el servidor sale abierto, así sin JavaScript también se lee todo.
export function PlegableEnTelefono({ resumen, etiqueta, children }: { resumen: string; etiqueta: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 600px)").matches && ref.current) ref.current.open = false;
  }, []);
  return (
    <details ref={ref} className="dd-plegable" open>
      <summary>
        <span>{resumen}</span>
        <b>{etiqueta}</b>
      </summary>
      {children}
    </details>
  );
}
