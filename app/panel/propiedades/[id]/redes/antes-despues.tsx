"use client";

import { useState } from "react";
import { Miniatura } from "@/app/panel/miniatura";
import { IconoComparar } from "@/app/panel/redes/iconos";

/** La foto original y la que hizo la IA, una encima de la otra: la raya se corre con el dedo, el ratón o las flechas. */
export function AntesDespues({ antes, despues, nombre, ilustrativa }: { antes: string; despues: string; nombre: string; ilustrativa: boolean }) {
  const [corte, setCorte] = useState(50);
  return (
    <div className="u-estudio-comparar" style={{ "--corte": `${corte}%` } as React.CSSProperties}>
      <Miniatura className="u-estudio-comparar-foto" src={despues} ancho={960} alt={`La foto ${nombre.toLowerCase()}`} />
      <Miniatura className="u-estudio-comparar-foto" data-lado="antes" src={antes} ancho={960} alt="La foto original" />
      <span className="u-estudio-comparar-raya" aria-hidden>
        <span className="u-estudio-comparar-agarra">
          <IconoComparar tamano={19} />
        </span>
      </span>
      <span className="u-estudio-comparar-rotulo" data-lado="antes" data-tapado={corte < 22 ? "si" : undefined}>
        Antes
      </span>
      <span className="u-estudio-comparar-rotulo" data-tapado={corte > 78 ? "si" : undefined}>
        {nombre}
        {ilustrativa && " · ilustrativa"}
      </span>
      <input
        type="range"
        className="u-estudio-comparar-control"
        min={0}
        max={100}
        value={corte}
        onChange={(e) => setCorte(Number(e.target.value))}
        aria-label={`Comparar la original con la ${nombre.toLowerCase()}`}
        aria-valuetext={`Se ve ${corte} % de la original`}
      />
    </div>
  );
}
