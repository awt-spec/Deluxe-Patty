"use client";

import { useEffect, useRef, useState } from "react";

// Vuelve a preguntarle al servidor cuando cambia lo que se eligió (las horas buenas de esa casa, cómo queda ese día). Solo cuenta la
// última respuesta, y mientras llega queda a la vista la de antes.

interface Consulta<T> {
  datos: T | null;
  /** Los datos son de lo que está elegido ahora, no de lo de antes. */
  alDia: boolean;
  cargando: boolean;
  falla: boolean;
  reintentar: () => void;
}

/** `clave`: lo elegido, en un texto; null si todavía falta algo para preguntar. */
export function useConsulta<T>(clave: string | null, pedir: () => Promise<T>, { inicial = null, espera = 0 }: { inicial?: { clave: string; datos: T } | null; espera?: number } = {}): Consulta<T> {
  const [respuesta, setRespuesta] = useState(inicial);
  const [fallo, setFallo] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const preguntar = useRef(pedir);
  useEffect(() => {
    preguntar.current = pedir;
  });
  const alDia = respuesta?.clave === clave;

  useEffect(() => {
    if (clave === null || alDia) return;
    let vigente = true;
    const reloj = setTimeout(() => {
      preguntar.current().then(
        (datos) => vigente && setRespuesta({ clave, datos }),
        () => vigente && setFallo(clave),
      );
    }, espera);
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [clave, alDia, espera, vez]);

  const falla = clave !== null && !alDia && fallo === clave;
  return {
    datos: respuesta?.datos ?? null,
    alDia,
    cargando: clave !== null && !alDia && !falla,
    falla,
    reintentar: () => {
      setFallo(null);
      setVez((v) => v + 1);
    },
  };
}
