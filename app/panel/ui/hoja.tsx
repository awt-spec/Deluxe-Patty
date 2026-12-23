"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { IconoCerrar } from "../iconos";
import { LugarDelAviso } from "./aviso-flotante";

/** Panel que entra por la derecha (en el teléfono, pantalla completa): avisos o un detalle sin perder la pantalla de atrás. */
export function Hoja({ abierta, alCerrar, titulo, acciones, children }: { abierta: boolean; alCerrar: () => void; titulo: string; acciones?: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const ruta = usePathname();
  const rutaInicial = useRef(ruta);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) {
      rutaInicial.current = ruta;
      d.showModal();
    }
    if (!abierta && d.open) d.close();
  }, [abierta, ruta]);

  // Al ir a otra pantalla desde la hoja, se cierra.
  useEffect(() => {
    if (abierta && rutaInicial.current !== ruta) alCerrar();
  }, [ruta, abierta, alCerrar]);

  return (
    <dialog
      ref={ref}
      className="u-hoja"
      aria-label={titulo}
      // React hace subir el "close" de una ventana abierta dentro de esta (una confirmación): solo cuenta el suyo.
      onClose={(e) => {
        if (e.target === ref.current) alCerrar();
      }}
      onClick={(e) => {
        // Tocar el fondo oscuro la cierra.
        if (e.target === ref.current) alCerrar();
      }}
    >
      <div className="u-hoja-cabeza">
        <h2 className="u-hoja-titulo">{titulo}</h2>
        <span className="u-cabecera-acciones">
          {acciones}
          <button type="button" className="u-boton-icono" onClick={alCerrar} aria-label="Cerrar">
            <IconoCerrar tamano={20} />
          </button>
        </span>
      </div>
      <div className="u-hoja-cuerpo">{abierta && children}</div>
      <LugarDelAviso />
    </dialog>
  );
}
