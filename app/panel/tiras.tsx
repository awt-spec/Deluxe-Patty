"use client";

import { useEffect } from "react";

// Tiras de chips y pestañas que se deslizan de lado en el teléfono (pestañas, filtros, respuestas rápidas…). Una sola pieza
// para todas: marca hacia dónde hay más (`data-desliza`, que el CSS vuelve un desvanecido en ese borde) y, si el elegido quedó
// fuera de la vista al cargar, lo trae. Para una tira nueva basta la clase `tira-desliza` y `suppressHydrationWarning`:
// `data-desliza` se pone por fuera de React, a veces antes de que esa parte termine de cargar.
const SELECTOR_TIRAS = ".tira-desliza";
const ELEGIDO = '[aria-current="page"], [aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], .activo';

/** Hacia dónde le queda contenido a una tira: nada, a la derecha, a la izquierda o a los dos lados. */
export function haciaDonde(scrollLeft: number, ancho: number, total: number): "no" | "derecha" | "izquierda" | "ambos" {
  const izquierda = scrollLeft > 2;
  const derecha = scrollLeft + ancho < total - 2;
  return izquierda && derecha ? "ambos" : derecha ? "derecha" : izquierda ? "izquierda" : "no";
}

/** Lo que se desvanece en la orilla donde la tira sigue (ui.css). */
const ORILLA = 44;

/** Cuánto desplazar para que el elegido quede a la vista (null si ya se ve entero, sin el desvanecido encima). */
export function desplazarHasta(scrollLeft: number, ancho: number, total: number, inicio: number, largo: number): number | null {
  const sigue = haciaDonde(scrollLeft, ancho, total);
  const desde = scrollLeft + (sigue === "izquierda" || sigue === "ambos" ? ORILLA : 0);
  const hasta = scrollLeft + ancho - (sigue === "derecha" || sigue === "ambos" ? ORILLA : 0);
  if (inicio >= desde && inicio + largo <= hasta) return null;
  return Math.max(0, inicio - Math.max(ORILLA, (ancho - largo) / 2));
}

export function TirasDesliza() {
  useEffect(() => {
    const marcar = (t: HTMLElement) => t.setAttribute("data-desliza", haciaDonde(t.scrollLeft, t.clientWidth, t.scrollWidth));
    const elegidos = new WeakMap<HTMLElement, Element | null>();
    const vistas = new WeakSet<HTMLElement>();
    const alDeslizar = (e: Event) => marcar(e.currentTarget as HTMLElement);

    const revisar = () => {
      for (const t of document.querySelectorAll<HTMLElement>(SELECTOR_TIRAS)) {
        if (!vistas.has(t)) {
          vistas.add(t);
          t.addEventListener("scroll", alDeslizar, { passive: true });
        }
        const elegido = t.querySelector<HTMLElement>(ELEGIDO);
        // La pantalla llega primero escondida y ahí todo mide 0: se espera a que se vea.
        if (elegido && t.clientWidth && elegidos.get(t) !== elegido) {
          elegidos.set(t, elegido);
          const caja = elegido.getBoundingClientRect();
          const inicio = caja.left - t.getBoundingClientRect().left + t.scrollLeft;
          const destino = desplazarHasta(t.scrollLeft, t.clientWidth, t.scrollWidth, inicio, caja.width);
          if (destino !== null) t.scrollLeft = destino;
        }
        marcar(t);
      }
    };

    let pendiente = 0;
    const programar = () => {
      cancelAnimationFrame(pendiente);
      pendiente = requestAnimationFrame(revisar);
    };
    programar();
    // Al cambiar de pantalla (o de filtro) el contenido de <main> se rehace: se vuelve a revisar.
    const observador = new MutationObserver(programar);
    observador.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-current", "aria-selected", "aria-pressed"] });
    window.addEventListener("resize", programar);
    return () => {
      cancelAnimationFrame(pendiente);
      observador.disconnect();
      window.removeEventListener("resize", programar);
    };
  }, []);
  return null;
}
