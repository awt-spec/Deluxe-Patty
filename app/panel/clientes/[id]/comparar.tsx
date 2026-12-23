"use client";

import Link from "next/link";
import { useState } from "react";
import { IconoCasa, IconoCheck } from "../../iconos";
import { Miniatura } from "../../miniatura";
import { Dialogo } from "../../ui/dialogo";
import { Chip } from "../../ui/piezas";
import { useFicha } from "./contexto";
import { comparar, MAXIMO, MINIMO, type CasaParaComparar } from "./reglas/comparar";
import "./comparar.css";

/** Dos a cuatro casas lado a lado, para contárselas por teléfono. Se abre con las primeras y se cambian tocando sus nombres. */
export function CompararCasas({ abierta, alCerrar, casas }: { abierta: boolean; alCerrar: () => void; casas: CasaParaComparar[] }) {
  return (
    <Dialogo abierto={abierta} alCerrar={alCerrar} titulo="Comparar casas" ancho="grande">
      <Comparacion casas={casas} />
    </Dialogo>
  );
}

function Comparacion({ casas }: { casas: CasaParaComparar[] }) {
  const { tel, mandar, mandando } = useFicha();
  // En el teléfono caben dos sin tener que mover la tabla.
  const [ids, setIds] = useState(() => casas.slice(0, tel ? 2 : 3).map((c) => c.id));
  const elegidas = casas.filter((c) => ids.includes(c.id));
  const lleno = ids.length >= MAXIMO;
  return (
    <div className="u-cliente-comparar">
      {casas.length > MINIMO && (
        <fieldset className="u-campo u-fichas">
          <legend className="u-campo-nombre">Elige de {MINIMO} a {MAXIMO}</legend>
          <span className="u-fichas-todas u-cliente-comparar-fichas">
            {casas.map((c) => {
              const puesta = ids.includes(c.id);
              return (
                <label key={c.id} className="u-ficha" data-apagada={lleno && !puesta ? "si" : undefined}>
                  <input type="checkbox" className="u-ficha-marca" checked={puesta} disabled={lleno && !puesta} onChange={() => setIds(puesta ? ids.filter((x) => x !== c.id) : [...ids, c.id])} />
                  <span className="u-ficha-texto">{c.titulo}</span>
                </label>
              );
            })}
          </span>
        </fieldset>
      )}
      {elegidas.length < MINIMO ? (
        <p className="u-nota" role="status">
          Elige al menos {MINIMO} para verlas lado a lado.
        </p>
      ) : (
        <div className="u-cliente-comparar-marco" role="region" aria-label="Las casas lado a lado" tabIndex={0}>
          <table className="u-cliente-comparar-tabla" style={{ "--u-casas": elegidas.length } as React.CSSProperties}>
            <thead>
              <tr>
                <td className="u-cliente-comparar-dato" />
                {elegidas.map((c) => (
                  <th key={c.id} scope="col" className="u-cliente-comparar-casa">
                    <span className="u-miniatura u-cliente-comparar-foto">{c.foto ? <Miniatura src={c.foto} ancho={320} alt="" /> : <IconoCasa tamano={24} />}</span>
                    <Link href={`/panel/propiedades/${c.id}`} className="u-cliente-comparar-titulo">
                      {c.titulo}
                    </Link>
                    <span className="u-suave u-chico">{c.codigo}</span>
                    {c.aviso && <Chip tono="ambar">{c.aviso}</Chip>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparar(elegidas).map((f) => (
                <tr key={f.nombre} className="u-cliente-comparar-fila">
                  <th scope="row" className="u-cliente-comparar-dato">
                    {f.nombre}
                  </th>
                  {f.celdas.map((x, i) => (
                    <td key={elegidas[i]!.id} className="u-cliente-comparar-valor" data-mejor={x.mejor ? "si" : undefined}>
                      {x.dice.length === 0 && <span className="u-suave">No está anotado</span>}
                      {x.dice.length > 1 ? x.dice.map((d) => <span key={d} className="u-cliente-comparar-renglon">{d}</span>) : x.dice[0]}
                      {x.mejor && (
                        <>
                          <IconoCheck tamano={15} />
                          <span className="u-oculto"> ({x.mejor})</span>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="u-cliente-comparar-fila">
                <td className="u-cliente-comparar-dato" />
                {elegidas.map((c) => (
                  <td key={c.id} className="u-cliente-comparar-valor">
                    {c.activa && (
                      <button type="button" className="u-boton" data-tamano="chico" disabled={!!mandando} onClick={() => mandar(c.id)}>
                        {mandando?.casa === c.id ? "Abriendo…" : "Mandársela"}
                        <span className="u-oculto">: {c.titulo}</span>
                      </button>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
