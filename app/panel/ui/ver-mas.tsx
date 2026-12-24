"use client";

import type { MouseEvent, ReactNode } from "react";

const SE_ENFOCA = "a[href], button:not(:disabled), input:not(:disabled), summary";
const seVe = (x: Element) => x.getClientRects().length > 0;

/**
 * Para un «Ver más» que se va al tocarlo. Con el teclado, el foco pasa a lo primero que apareció: si no, queda en la nada y el siguiente
 * Tab empieza desde arriba de la página. Con el dedo o el mouse no cambia nada.
 */
export function seguirEnLoNuevo(e: MouseEvent<HTMLElement>) {
  if (e.detail !== 0) return;
  const boton = e.currentTarget;
  const caja = boton.closest("dialog, main") ?? document.body;
  const lugares = () => [...caja.querySelectorAll<HTMLElement>(SE_ENFOCA)];
  const antes = lugares();
  const anterior = antes[antes.indexOf(boton) - 1];
  let cuadros = 0;
  const mirar = () => {
    const ahora = lugares();
    // Una lista larga tarda unos cuadros en salir.
    if (ahora.length === antes.length && seVe(boton) && ++cuadros < 30) return void requestAnimationFrame(mirar);
    ahora
      .slice(anterior ? ahora.indexOf(anterior) + 1 : 0)
      .find(seVe)
      ?.focus();
  };
  requestAnimationFrame(mirar);
}

/** Los que no caben a la vista, a un toque y sin cambiar de pantalla. */
export function LosDemas({ cuantos, children }: { cuantos: number; children: ReactNode }) {
  return (
    <details className="u-tareas-mas">
      <summary className="u-tareas-ver" onClick={seguirEnLoNuevo}>
        Ver {cuantos} más
      </summary>
      {children}
    </details>
  );
}
