"use client";

import { abrirPatty } from "../abrir-patty";
import { IconoAsistente } from "../iconos";

/** Abre el chat de la asistente con esa pregunta ya puesta. */
export function Preguntar({ pregunta, texto }: { pregunta: string; texto?: string }) {
  return (
    <button type="button" className="u-boton" data-tipo="suave" data-tamano="chico" onClick={() => abrirPatty(pregunta)}>
      <IconoAsistente tamano={16} />
      {texto ?? pregunta}
    </button>
  );
}
