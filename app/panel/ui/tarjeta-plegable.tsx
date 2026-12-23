"use client";

import { useState } from "react";
import { IconoDesplegar } from "../iconos";
import { Tarjeta } from "./piezas";

/**
 * Tarjeta que en el teléfono llega plegada, con un resumen de lo que hay dentro; en la computadora se ve entera. Es para lo
 * que se consulta de vez en cuando (cifras, historia), nunca para algo que hay que hacer.
 */
export function TarjetaPlegable({
  titulo,
  resumen,
  apoyo,
  accion,
  className,
  ...resto
}: Omit<React.ComponentProps<typeof Tarjeta>, "titulo"> & { titulo: string; /** Lo que hay dentro, en una línea: "19 activos · 3 negociando". */ resumen: string }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <Tarjeta
      {...resto}
      titulo={titulo}
      className={["u-tarjeta-tel", !abierta && "u-tarjeta-tel-cerrada", className].filter(Boolean).join(" ")}
      apoyo={
        <>
          <span className="u-solo-tel">{resumen}</span>
          {apoyo && <span className="u-solo-pc">{apoyo}</span>}
        </>
      }
      accion={
        <span className="u-tarjeta-tel-accion">
          {accion}
          <button type="button" className="u-boton-icono u-tarjeta-tel-flecha" aria-expanded={abierta} aria-label={titulo} onClick={() => setAbierta((a) => !a)}>
            <IconoDesplegar tamano={18} />
          </button>
        </span>
      }
    />
  );
}
