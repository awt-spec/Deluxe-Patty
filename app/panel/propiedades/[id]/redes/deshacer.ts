"use client";

import { useState } from "react";

const MAX = 20;

/** Lo que había antes de cada cambio que se puede deshacer: lo que hizo la asistente, quitar una escena, empezar de nuevo. */
export function useDeshacer<T>(poner: (estado: T) => void) {
  const [antes, setAntes] = useState<T[]>([]);
  return {
    /** Anota cómo estaba y devuelve cómo volver justo a eso (para el «Deshacer» del aviso). */
    recordar: (previo: T) => {
      setAntes((a) => [...a, previo].slice(-MAX));
      return () => {
        setAntes((a) => a.filter((x) => x !== previo));
        poner(previo);
      };
    },
    /** Vuelve a antes del último cambio; null si no hay ninguno. */
    ultimo: antes.length
      ? () => {
          setAntes(antes.slice(0, -1));
          poner(antes[antes.length - 1]);
        }
      : null,
  };
}
