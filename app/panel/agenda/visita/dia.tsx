"use client";

import type { DiaPrevisto } from "@/lib/panel/dia-previsto";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { IconoAlerta, IconoReloj } from "../../iconos";
import { Nota, Tarjeta } from "../../ui/piezas";
import { comoQuedaElDia } from "./acciones";
import { useConsulta } from "./usar-consulta";

// Cómo queda ese día con la visita ya puesta, antes de guardarla: a qué hora sale, qué hay antes y después y si no da tiempo.

export interface Elegido {
  fecha: string;
  hora: string;
  minutos: number;
  casa: string;
  visita?: string;
}

/** Lo que dice el servidor de ese día; `cierto` si es de lo que está elegido ahora mismo. */
export function useDiaPrevisto({ fecha, hora, minutos, casa, visita }: Elegido) {
  const clave = fecha && hora ? [fecha, hora, minutos, casa].join("|") : null;
  const consulta = useConsulta<DiaPrevisto | null>(clave, () => comoQuedaElDia({ fecha, hora, minutos, casa: casa || null, visita }), { espera: 250 });
  return { ...consulta, hay: clave !== null, dia: clave ? consulta.datos : null };
}

export function ComoQueda({ dia: { dia, hay, alDia, falla, reintentar }, quien }: { dia: ReturnType<typeof useDiaPrevisto>; /** De quién es la que se agenda; null, todavía no se sabe. */ quien: string | null }) {
  return (
    <Tarjeta titulo="Cómo queda ese día" apoyo={dia ? mayuscula(dia.dia) : undefined} className="u-visita-queda" sinRelleno={!!dia}>
      {falla ? (
        <p role="status">
          No pude revisar ese día.{" "}
          <button type="button" className="u-enlace" onClick={reintentar}>
            Volver a intentar
          </button>
        </p>
      ) : !dia ? (
        <p className="u-suave" role="status">
          {hay && !alDia ? "Revisando ese día…" : "Elige la hora y aquí ves a qué hora salir y qué más tienes."}
        </p>
      ) : (
        <div className="u-visita-queda-dia" aria-busy={!alDia} role="status">
          <ol className="u-visita-paradas">
            {dia.paradas.map((p) => (
              <li key={p.id} className="u-visita-parada" data-esta={p.esta ? "si" : undefined}>
                <span className="u-visita-parada-hora">{p.hora}</span>
                <span className="u-visita-parada-texto">
                  <strong>
                    {p.esta ? (quien ? mayuscula(quien) : "Esta visita") : p.quien}
                    {p.esta && quien && <span className="u-oculto"> (esta visita)</span>}
                  </strong>
                  <span className="u-suave">{[p.donde, `hasta ${p.hasta}`].filter(Boolean).join(" · ")}</span>
                  {p.salida && (
                    <span className="u-visita-parada-salida" data-tarde={p.tarde ? "si" : undefined}>
                      {p.salida}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {(dia.problema || dia.dudas.length > 0 || dia.apartado.length > 0 || dia.vuelta) && (
            <div className="u-visita-queda-pie">
              {dia.problema && (
                <Nota tono="rojo" Icono={IconoAlerta}>
                  {dia.problema}
                </Nota>
              )}
              {dia.dudas.map((d) => (
                <Nota key={d} tono="ambar" Icono={IconoReloj}>
                  {d}
                </Nota>
              ))}
              {dia.apartado.length > 0 && <p className="u-suave">Tiempo apartado: {dia.apartado.join(" · ")}</p>}
              {dia.vuelta && <p className="u-suave">{dia.vuelta}</p>}
            </div>
          )}
        </div>
      )}
    </Tarjeta>
  );
}

/** En la barra del teléfono: ese día queda más arriba, fuera de la vista, y sin esto el botón diría «igual» sin decir igual que qué. */
export const DudasEnLaBarra = ({ dudas }: { dudas: string[] }) => <div className="u-nota u-visita-armar-dudas" data-tono="ambar">{dudas.join(" ")}</div>;
