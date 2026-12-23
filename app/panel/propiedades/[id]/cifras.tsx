"use client";

import { Cifra, Cifras } from "../../ui/piezas";
import { useFicha } from "./contexto";

/** Un monto en colones tiene 12 signos o más: del tamaño de los demás no cabe en su tarjeta y se partía en dos. */
const largo = (valor: string) => (valor.length > 12 ? "mucho" : valor.length > 10 ? "algo" : undefined);

/** Las cifras de la casa. Tocar una lleva a la parte de la ficha que la explica. En el teléfono, las cuatro que más dicen (casa.css). */
export function CifrasDeCasa() {
  const { f } = useFicha();
  return (
    <div className="u-casa-cifras" data-cuantas={f.cifras.length} data-oferta={f.casa.mejoresOfertas.length ? "si" : "no"}>
      <Cifras etiqueta="La casa en cifras">
        {f.cifras.map((c) => (
          <Cifra key={c.id} etiqueta={c.etiqueta} valor={<span className="u-casa-cifra" data-largo={largo(c.valor)}>{c.valor}</span>} nota={c.nota ?? undefined} tono={c.tono} href={`#${c.ancla}`} />
        ))}
      </Cifras>
    </div>
  );
}
