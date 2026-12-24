import type { Casa } from "@/lib/crm/casas";
import { rutaDeComparar, type Celda, type ParteComparada } from "@/lib/crm/comparar-casas";
import { nombreEstado, TONO_ESTADO } from "@/lib/crm/lista-casas";
import { enLista } from "@/lib/formato";
import { IconoCamara, IconoCerrar, IconoCheck } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { Chip, Nota } from "../../ui/piezas";
import type { Quien } from "./elegir";

const COMO_CUMPLE = { si: "Sí", casi: "Casi", no: "No", "no-se": "No se sabe" } as const;

interface CasaEnColumna {
  casa: Casa;
  cumple: { cumple: number; de: number } | null;
  /** Las demás, para quitar esta. */
  sin: string[];
}

/**
 * Una columna por casa y un renglón por dato. En el teléfono el nombre del renglón va encima de sus valores: así las columnas usan todo
 * el ancho. Como ahí el CSS cambia la forma de la tabla, cada pieza dice qué es para quien oye la pantalla.
 */
export function LadoALado({ casas, partes, todas, nota, quien }: { casas: CasaEnColumna[]; partes: ParteComparada[]; todas: string[]; nota: string | null; quien: Quien | null }) {
  return (
    <section className="u-comparar-caja" aria-label="Las casas lado a lado">
      <div className="u-comparar-marco" data-varias={casas.length > 2 ? "si" : undefined} tabIndex={casas.length > 2 ? 0 : undefined} role={casas.length > 2 ? "region" : undefined} aria-label={casas.length > 2 ? "Tabla: se desliza hacia los lados" : undefined}>
        <table className="u-comparar-tabla" role="table" style={{ "--n": casas.length } as React.CSSProperties}>
          <thead role="rowgroup">
            <tr role="row" className="u-comparar-fila">
              <td role="cell" className="u-comparar-esquina" />
              {casas.map(({ casa: c, cumple, sin }) => (
                <th key={c.id} role="columnheader" scope="col" className="u-comparar-casa">
                  <span className="u-comparar-foto">
                    {c.portada ? <Miniatura src={c.portada} ancho={480} decoding="async" /> : <IconoCamara tamano={24} />}
                    <EnlaceRapido href={rutaDeComparar(sin, quien?.id)} replace scroll={false} className="u-comparar-quitar" title="Quitarla de la comparación">
                      <IconoCerrar tamano={16} />
                      <span className="u-oculto">Quitar {c.titulo}</span>
                    </EnlaceRapido>
                  </span>
                  <EnlaceRapido href={`/panel/propiedades/${c.id}`} className="u-comparar-titulo" title={c.titulo}>
                    <span>{c.titulo}</span>
                  </EnlaceRapido>
                  <span className="u-comparar-codigo">{c.codigo}</span>
                  {c.estado !== "activa" && <Chip tono={TONO_ESTADO[c.estado]}>{nombreEstado(c.estado)}</Chip>}
                  {cumple && (
                    <Chip tono={cumple.cumple === cumple.de ? "verde" : "gris"}>
                      Cumple {cumple.cumple} de {cumple.de}
                    </Chip>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          {partes.map((p) => (
            <tbody key={p.id} role="rowgroup">
              <tr role="row" className="u-comparar-fila">
                <th role="rowheader" scope="rowgroup" colSpan={casas.length + 1} className="u-comparar-parte">
                  {p.nombre}
                  {p.id === "va" && <small>Solo lo ves tú</small>}
                </th>
              </tr>
              {p.renglones.map((r) => (
                <tr key={r.nombre} role="row" className="u-comparar-fila">
                  <th role="rowheader" scope="row" className="u-comparar-dato">
                    {r.nombre}
                  </th>
                  {r.celdas.map((x, i) => (
                    <td key={casas[i]!.casa.id} role="cell" className="u-comparar-valor" data-mejor={x.mejor ? "si" : undefined} data-cumple={x.cumple}>
                      <Valor x={x} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
          {casas.some(({ casa }) => casa.enOferta) && (
            <tfoot role="rowgroup">
              <tr role="row" className="u-comparar-fila">
                <td role="cell" className="u-comparar-esquina" />
                {casas.map(({ casa: c }) => (
                  <td key={c.id} role="cell" className="u-comparar-valor">
                    {c.enOferta && (
                      <EnlaceRapido href={`/panel/propiedades/${c.id}?hacer=proponer${quien ? `&cliente=${quien.id}` : ""}`} className="u-boton u-comparar-mandar" data-tamano="chico">
                        <span>
                          Mandársela a {quien?.corto ?? "un cliente"}
                          <span className="u-oculto">: {c.titulo}</span>
                        </span>
                      </EnlaceRapido>
                    )}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {(todas.length > 0 || nota) && (
        <div className="u-comparar-notas">
          {todas.length > 0 && (
            <p>
              <strong>{casas.length === 2 ? "Las dos tienen" : `Las ${casas.length} tienen`}:</strong> {enLista(todas)}.
            </p>
          )}
          {nota && <Nota>{nota}</Nota>}
        </div>
      )}
    </section>
  );
}

function Valor({ x }: { x: Celda }) {
  return (
    <>
      <span className="u-comparar-texto">
        {x.cumple && (
          <span className="u-comparar-marca">
            {x.cumple === "no" ? <IconoCerrar tamano={13} /> : x.cumple === "no-se" ? "?" : <IconoCheck tamano={13} />}
            <span className="u-oculto">{COMO_CUMPLE[x.cumple]}: </span>
          </span>
        )}
        {x.texto ?? <span className="u-suave">No está anotado</span>}
      </span>
      {x.detalle && <small className="u-comparar-detalle">{x.detalle}</small>}
    </>
  );
}
