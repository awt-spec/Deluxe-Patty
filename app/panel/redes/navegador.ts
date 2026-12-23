"use client";

import { useCallback, useSyncExternalStore } from "react";

// Lo que solo se sabe ya en el navegador: el tamaño de la pantalla y que hay almacén.

const sinSuscripcion = () => () => {};

/** false mientras la página llega armada del servidor; true ya en el navegador (ahí se puede leer lo guardado). */
export const useEnNavegador = () =>
  useSyncExternalStore(
    sinSuscripcion,
    () => true,
    () => false,
  );

/** Desde aquí el panel es de computadora (como `.u-solo-pc`). */
export const COMPUTADORA = "(min-width: 900px)";

export function useMedia(consulta: string): boolean {
  const suscribir = useCallback(
    (cambio: () => void) => {
      const m = window.matchMedia(consulta);
      m.addEventListener("change", cambio);
      return () => m.removeEventListener("change", cambio);
    },
    [consulta],
  );
  return useSyncExternalStore(
    suscribir,
    () => window.matchMedia(consulta).matches,
    () => false,
  );
}

/** Movimiento suave, salvo para quien pidió menos movimiento. */
export const suavidad = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
