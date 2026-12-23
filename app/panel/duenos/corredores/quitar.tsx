"use client";

import { useRef } from "react";
import { useAccion } from "../../ui/usar-accion";
import { deshacerConocido, quitarCorredor } from "./acciones";

/** Lo saca de la lista sin salir de la pantalla, con Deshacer. Quien va con el teclado sigue en el de al lado. */
export function QuitarConocido({ id, nombre }: { id: string; nombre: string }) {
  const { ocupado, hacer } = useAccion();
  const boton = useRef<HTMLButtonElement>(null);
  const alSiguiente = () => {
    const fila = boton.current?.closest("tr");
    const vecina = fila?.nextElementSibling ?? fila?.previousElementSibling;
    if (document.activeElement === boton.current || document.activeElement === document.body) vecina?.querySelector("button")?.focus({ preventScroll: true });
  };
  return (
    <button
      ref={boton}
      type="button"
      className="u-boton"
      data-tamano="chico"
      disabled={ocupado}
      aria-label={`Quitar a ${nombre}`}
      onClick={() => hacer(quitarCorredor, { id }, { alDeshacer: deshacerConocido, alListo: alSiguiente })}
    >
      {ocupado ? "Quitando…" : "Quitar"}
    </button>
  );
}
