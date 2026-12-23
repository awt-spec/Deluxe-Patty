"use client";

import { Cifra, Cifras } from "../../ui/piezas";
import { useFicha } from "./contexto";

/** Las cifras de la casa. Tocar una lleva a la parte de la ficha que la explica. En el teléfono, las cuatro que más dicen (casa.css). */
export function CifrasDeCasa() {
  const { f } = useFicha();
  return (
    <div className="u-casa-cifras" data-cuantas={f.cifras.length} data-oferta={f.casa.mejoresOfertas.length ? "si" : "no"}>
      <Cifras etiqueta="La casa en cifras">
        {f.cifras.map((c) => (
          <Cifra key={c.id} etiqueta={c.etiqueta} valor={c.valor} nota={c.nota ?? undefined} tono={c.tono} href={`#${c.ancla}`} />
        ))}
      </Cifras>
    </div>
  );
}
