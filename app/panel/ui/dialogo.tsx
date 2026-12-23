"use client";

import { useEffect, useRef } from "react";
import { IconoCerrar } from "../iconos";
import { LugarDelAviso } from "./aviso-flotante";

/** Ventana chica al centro (en el teléfono, sube desde abajo): confirmar algo o un formulario corto. Se cierra con Escape. */
export function Dialogo({ abierto, alCerrar, titulo, children, ancho }: { abierto: boolean; alCerrar: () => void; titulo: string; children: React.ReactNode; ancho?: "grande" }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierto && !d.open) d.showModal();
    if (!abierto && d.open) d.close();
  }, [abierto]);
  return (
    <dialog
      ref={ref}
      className="u-dialogo"
      data-ancho={ancho}
      aria-label={titulo}
      // React hace subir el "close" de una ventana abierta dentro de esta (una confirmación): solo cuenta el suyo.
      onClose={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
      onClick={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
    >
      {abierto && (
        <div className="u-dialogo-caja">
          <div className="u-dialogo-cabeza">
            <h2 className="u-dialogo-titulo">{titulo}</h2>
            <button type="button" className="u-boton-icono" onClick={alCerrar} aria-label="Cerrar">
              <IconoCerrar tamano={18} />
            </button>
          </div>
          {children}
        </div>
      )}
      <LugarDelAviso />
    </dialog>
  );
}
