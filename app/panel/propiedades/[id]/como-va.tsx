"use client";

import { Columna, Rejilla } from "../../ui/piezas";
import { Anuncio } from "./anuncio";
import { Cierre } from "./cierre";
import { useFicha } from "./contexto";
import { Dueno } from "./dueno";
import { Interesados } from "./interesados";
import { Comparacion, LeSirveA } from "./lateral";
import { Historia, Visitas } from "./visitas";

/** Quién la quiere, qué ha pasado y qué se puede hacer. La tabla de interesados va de lado a lado; sin nadie todavía, es una tarjeta más. */
export function ComoVa() {
  const { f } = useFicha();
  if (f.cerrada) return <ComoFue />;
  const conGente = f.interesados.length + f.tambien.length + f.perdidos.length > 0;
  return (
    <>
      {conGente && <Interesados />}
      <Rejilla columnas="lateral">
        <Columna>
          {!conGente && <Interesados />}
          <Visitas />
          <Comparacion />
          <Historia />
        </Columna>
        <Columna>
          <LeSirveA />
          <Anuncio id="anuncio" />
          <Dueno />
        </Columna>
      </Rejilla>
    </>
  );
}

/** Ya vendida o alquilada: en qué quedó y lo que pasó. */
const ComoFue = () => (
  <>
    <Rejilla columnas="lateral">
      <Columna>
        <Cierre />
      </Columna>
      <Columna>
        <Dueno />
      </Columna>
    </Rejilla>
    <Interesados />
    <Visitas />
    <Historia />
  </>
);
