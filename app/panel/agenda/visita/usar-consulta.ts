"use client";

import { useEffect, useRef, useState } from "react";
import { clasificarFalla } from "@/lib/panel/fallas";
import { avisarFalla } from "../../ui/aviso-flotante";

// Vuelve a preguntarle al servidor cuando cambia lo que se eligió (las horas buenas de esa casa, cómo queda ese día). Solo cuenta la
// última respuesta, y mientras llega queda a la vista la de antes.

/** Si el panel se publicó de nuevo con esta página abierta, «volver a intentar» no sirve de nada: lo dice, y ofrece recargarla. */
export function avisarSiEsVieja(e: unknown) {
  if (clasificarFalla(e) === "vieja") avisarFalla(e, "");
}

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
        (e: unknown) => {
          if (!vigente) return;
          setFallo(clave);
          avisarSiEsVieja(e);
        },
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
