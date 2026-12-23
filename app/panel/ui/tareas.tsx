import { Fragment } from "react";
import type { AvisoPanel, Urgencia } from "@/lib/panel/atencion-reglas";
import { IconoDesplegar } from "../iconos";
import { FilaAviso } from "./avisos";
import { Numero, type Tono } from "./piezas";

// Lo que hay que hacer, por urgencia, para Inicio: los primeros de cada grupo a la vista y el resto a un toque, sin cambiar de
// pantalla. Es la misma lista de la campana (lib/panel/atencion.ts).

const GRUPOS: { urgencia: Urgencia; nombre: string; tono: Tono; aLaVista: number }[] = [
  { urgencia: "ya", nombre: "Te esperan", tono: "rojo", aLaVista: 3 },
  { urgencia: "hoy", nombre: "Para hoy", tono: "ambar", aLaVista: 3 },
  { urgencia: "pronto", nombre: "Esta semana", tono: "gris", aLaVista: 2 },
];

function Titulo({ nombre, tono, n }: { nombre: string; tono: Tono; n: number }) {
  return (
    <h3 className="u-tareas-titulo">
      {nombre} <Numero tono={tono}>{n}</Numero>
    </h3>
  );
}

export function Tareas({ avisos }: { avisos: AvisoPanel[] }) {
  const urgentes = avisos.some((a) => a.urgencia !== "pronto");
  return GRUPOS.map((g) => {
    const suyos = avisos.filter((a) => a.urgencia === g.urgencia);
    if (!suyos.length) return null;
    // Por uno solo no vale la pena esconder nada.
    const corte = suyos.length <= g.aLaVista + 1 ? suyos.length : g.aLaVista;
    const resto = suyos.slice(corte);
    const plegado = g.urgencia === "pronto" && urgentes;
    return (
      <Fragment key={g.urgencia}>
        <section className={`u-tareas-grupo${plegado ? " u-solo-pc" : ""}`} aria-label={g.nombre}>
          <Titulo nombre={g.nombre} tono={g.tono} n={suyos.length} />
          <ul className="u-lista">
            {suyos.slice(0, corte).map((a) => (
              <FilaAviso key={a.clave} a={a} />
            ))}
          </ul>
          {resto.length > 0 && (
            <details className="u-tareas-mas">
              <summary className="u-tareas-ver">Ver {resto.length} más</summary>
              <ul className="u-lista">
                {resto.map((a) => (
                  <FilaAviso key={a.clave} a={a} />
                ))}
              </ul>
            </details>
          )}
        </section>
        {/* En el teléfono, lo que no es de hoy espera plegado: el día de hoy queda más arriba. */}
        {plegado && (
          <details className="u-tareas-grupo u-tareas-plegado u-solo-tel">
            <summary className="u-tareas-cabeza">
              <Titulo nombre={g.nombre} tono={g.tono} n={suyos.length} />
              <span className="u-plegable-flecha" aria-hidden>
                <IconoDesplegar tamano={18} />
              </span>
            </summary>
            <ul className="u-lista">
              {suyos.map((a) => (
                <FilaAviso key={a.clave} a={a} />
              ))}
            </ul>
          </details>
        )}
      </Fragment>
    );
  });
}
