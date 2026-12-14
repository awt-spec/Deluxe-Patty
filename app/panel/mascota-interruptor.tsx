"use client";

import { useEffect, useState } from "react";
import { EVENTO_MASCOTA, guardarMascota, leerMascota } from "./mascota-almacen";
import { IconoAsistente } from "./iconos";

/** En el menú de la cuenta: esconde o vuelve a mostrar a Patty flotando (solo computadora, como el menú). */
export function MascotaInterruptor({ asistente }: { asistente: string }) {
  const [oculta, setOculta] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador: se lee al montar para no romper la hidratación.
    setOculta(leerMascota().oculta);
    const cambio = (e: Event) => {
      const d = (e as CustomEvent<{ oculta: boolean }>).detail;
      if (d) setOculta(d.oculta);
    };
    window.addEventListener(EVENTO_MASCOTA, cambio);
    return () => window.removeEventListener(EVENTO_MASCOTA, cambio);
  }, []);
  return (
    <button
      type="button"
      className="lat-enlace"
      data-patty="mascota-mostrar"
      onClick={() => guardarMascota({ ...leerMascota(), oculta: !oculta })}
    >
      <span className="lat-icono" aria-hidden>
        <IconoAsistente tamano={20} />
      </span>
      <span className="lat-nombre">{oculta ? `Mostrar a ${asistente} flotando` : `Esconder a ${asistente}`}</span>
    </button>
  );
}
