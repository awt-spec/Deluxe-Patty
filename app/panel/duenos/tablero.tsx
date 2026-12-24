"use client";

import { useState } from "react";
import { monedaDe, plataMontos, sumar } from "@/lib/crm/dinero";
import { ETAPAS_DUENO, nombreEtapa, type EtapaDueno } from "@/lib/panel/duenos";
import { ordenDeLista, precioDueno, type DuenoVista } from "@/lib/panel/duenos-lista";
import { miles } from "@/lib/panel/formato-panel";
import { Numero } from "../ui/piezas";
import { useDuenos } from "./contexto";
import { FotoDueno } from "./fotos";
import { DesdeCuando, MenuDueno, tituloDe } from "./piezas";

// Las seis etapas en columnas (solo en la computadora): cada casa se arrastra a otra columna o se mueve desde su «⋯».

const A_LA_VISTA = 12;

export function Tablero() {
  const { duenos, mover, guardando } = useDuenos();
  const [lleva, setLleva] = useState<string | null>(null);
  const [encima, setEncima] = useState<EtapaDueno | null>(null);

  const soltar = (etapa: EtapaDueno, id: string) => {
    setLleva(null);
    setEncima(null);
    const d = duenos.find((x) => x.id === id);
    if (d && d.estado !== etapa) mover(d, etapa);
  };

  return (
    <div className="u-duenos-tablero">
      <p className="u-suave u-chico">Arrastra una casa a otra columna, o muévela con sus tres puntos.</p>
      <div className="u-duenos-columnas">
        {ETAPAS_DUENO.map(({ clave }, i) => {
          const signo = ordenDeLista(clave) === "asc" ? 1 : -1;
          const suyos = duenos.filter((d) => d.estado === clave).sort((a, b) => signo * (Date.parse(a.estadoAt) - Date.parse(b.estadoAt)));
          const valor = plataMontos(sumar(suyos.flatMap((d) => (d.precio && d.operacion === "venta" ? [{ monto: d.precio, moneda: monedaDe(d.moneda) }] : []))));
          return (
            <section
              key={clave}
              className="u-duenos-columna"
              aria-label={nombreEtapa(clave)}
              data-encima={encima === clave ? "si" : undefined}
              onDragOver={(e) => {
                e.preventDefault();
                if (encima !== clave) setEncima(clave);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima((x) => (x === clave ? null : x));
              }}
              onDrop={(e) => {
                e.preventDefault();
                soltar(clave, e.dataTransfer.getData("text/plain"));
              }}
            >
              <h3 className="u-duenos-columna-titulo">
                {nombreEtapa(clave)} <Numero>{miles(suyos.length)}</Numero>
              </h3>
              <p className="u-duenos-columna-valor">{valor || (suyos.length ? "Sin precio" : " ")}</p>
              <ul className="u-duenos-tarjetas">
                {suyos.slice(0, A_LA_VISTA).map((d) => (
                  <Casa
                    key={d.id}
                    d={d}
                    // Las columnas van de seis o de tres en tres: la que queda contra el menú del panel abre su «⋯» hacia la derecha.
                    ladoMenu={i % 3 === 0 ? "izquierda" : "derecha"}
                    seLleva={lleva === d.id}
                    quieta={guardando.includes(d.id)}
                    alTomar={(e) => {
                      e.dataTransfer.setData("text/plain", d.id);
                      e.dataTransfer.effectAllowed = "move";
                      setLleva(d.id);
                    }}
                    alSoltar={() => {
                      setLleva(null);
                      setEncima(null);
                    }}
                  />
                ))}
              </ul>
              {suyos.length === 0 && <p className="u-duenos-columna-vacia">Arrastra aquí una casa</p>}
              {suyos.length > A_LA_VISTA && (
                <a href={`/panel/duenos?etapa=${clave}`} className="u-enlace">
                  Ver las {miles(suyos.length)} en la tabla
                </a>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Casa({
  d,
  ladoMenu,
  seLleva,
  quieta,
  alTomar,
  alSoltar,
}: {
  d: DuenoVista;
  ladoMenu: "izquierda" | "derecha";
  seLleva: boolean;
  quieta: boolean;
  alTomar: (e: React.DragEvent) => void;
  alSoltar: () => void;
}) {
  return (
    <li className="u-duenos-tarjeta" draggable={!quieta} data-lleva={seLleva ? "si" : undefined} onDragStart={alTomar} onDragEnd={alSoltar}>
      <span className="u-duenos-tarjeta-arriba">
        <FotoDueno fotos={d.fotos} />
        <MenuDueno d={d} lado={ladoMenu} />
      </span>
      <a href={`#dueno-${d.id}`} data-dueno={d.id} className="u-duenos-tarjeta-titulo" draggable={false}>
        {tituloDe(d)}
      </a>
      <strong className="u-num">{precioDueno(d) ?? "Sin precio"}</strong>
      {d.nombre?.trim() && <span className="u-corto">{d.nombre.trim()}</span>}
      {d.lugar && <span className="u-duenos-abajo u-corto">{d.lugar}</span>}
      <DesdeCuando d={d} />
    </li>
  );
}
