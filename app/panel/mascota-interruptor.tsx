"use client";

import { guardarMascota, leerMascota, useMascota } from "./mascota-almacen";
import { IconoAsistente } from "./iconos";

/** En el menú de la cuenta: esconde o vuelve a mostrar a Patty flotando (solo computadora, como el menú). */
export function MascotaInterruptor({ asistente }: { asistente: string }) {
  const { oculta } = useMascota();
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
