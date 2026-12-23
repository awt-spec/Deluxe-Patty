import type { AvisoPanel, Urgencia } from "@/lib/panel/atencion-reglas";
import { FilaAviso } from "./avisos";
import { Numero, type Tono } from "./piezas";

// Lo que hay que hacer, por urgencia, para Inicio: los primeros de cada grupo a la vista y el resto a un toque, sin cambiar de
// pantalla. Es la misma lista de la campana (lib/panel/atencion.ts).

const GRUPOS: { urgencia: Urgencia; nombre: string; tono: Tono; aLaVista: number }[] = [
  { urgencia: "ya", nombre: "Te esperan", tono: "rojo", aLaVista: 3 },
  { urgencia: "hoy", nombre: "Para hoy", tono: "ambar", aLaVista: 3 },
  { urgencia: "pronto", nombre: "Esta semana", tono: "gris", aLaVista: 2 },
];

export function Tareas({ avisos }: { avisos: AvisoPanel[] }) {
  return GRUPOS.map((g) => {
    const suyos = avisos.filter((a) => a.urgencia === g.urgencia);
    if (!suyos.length) return null;
    // Por uno solo no vale la pena esconder nada.
    const corte = suyos.length <= g.aLaVista + 1 ? suyos.length : g.aLaVista;
    const resto = suyos.slice(corte);
    return (
      <section key={g.urgencia} className="u-tareas-grupo" aria-label={g.nombre}>
        <h3 className="u-tareas-titulo">
          {g.nombre} <Numero tono={g.tono}>{suyos.length}</Numero>
        </h3>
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
    );
  });
}
