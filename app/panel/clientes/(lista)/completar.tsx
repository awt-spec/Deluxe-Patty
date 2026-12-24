"use client";

import { useState } from "react";
import { contarFaltas, FALTAS, type Elegido, type FilaLista, type Repetido } from "@/lib/crm/lista-clientes";
import { Numero, Plegable } from "../../ui/piezas";
import { UnirClientes } from "../[id]/unir";

/** Datos por completar: lo que falta anotar de los clientes y los que pueden ser la misma persona. Cada uno abre su lista. */
export function PorCompletar({
  filas,
  repetidos,
  enlace,
}: {
  filas: FilaLista[];
  repetidos: Repetido[];
  enlace: (cambios: Partial<Elegido>, antes?: () => void) => { href: string; onClick: (ev: React.MouseEvent) => void };
}) {
  const [unir, setUnir] = useState<Repetido | null>(null);
  const n = contarFaltas(filas);
  const hay = FALTAS.filter((f) => n[f.falta] > 0);
  if (!hay.length) return null;
  const deId = new Map(filas.map((f) => [f.c.id, f]));
  const pares = repetidos.flatMap((r) => {
    const [a, b] = [deId.get(r.a), deId.get(r.b)];
    return a && b ? [{ r, a, b }] : [];
  });
  const arriba = () => window.scrollTo({ top: 0 });
  return (
    <>
      <Plegable titulo="Datos por completar" numero={hay.reduce((suma, f) => suma + (f.falta === "repetidos" ? pares.length : n[f.falta]), 0)} resumen={hay.map((f) => f.nombre.toLowerCase()).join(", ")} sinRelleno>
        <ul className="u-clientes-faltas" aria-label="Datos por completar">
          {hay.map((f) =>
            f.falta === "repetidos" ? (
              <li key={f.falta} className="u-clientes-falta">
                <span className="u-clientes-falta-texto">
                  <span className="u-clientes-falta-nombre">
                    {f.nombre} <Numero>{pares.length}</Numero>
                  </span>
                  <span className="u-suave u-chico">{f.ayuda}</span>
                  <span className="u-clientes-pares">
                    {pares.map(({ r, a, b }) => (
                      <span key={`${r.a} ${r.b}`} className="u-clientes-par">
                        <span className="u-clientes-par-quien">
                          {a.nombre === b.nombre ? a.nombre : `${a.nombre} y ${b.nombre}`}
                          <small>
                            {a.telefono} y {b.telefono}
                            {r.por === "correo" ? " · mismo correo" : " · mismo nombre"}
                          </small>
                        </span>
                        <button type="button" className="u-boton" data-tamano="chico" onClick={() => setUnir(r)}>
                          Comparar y unir
                          <span className="u-oculto"> a {a.nombre}</span>
                        </button>
                      </span>
                    ))}
                  </span>
                </span>
              </li>
            ) : (
              <li key={f.falta} className="u-clientes-falta">
                <span className="u-clientes-falta-texto">
                  <span className="u-clientes-falta-nombre">
                    {f.nombre} <Numero>{n[f.falta]}</Numero>
                  </span>
                  <span className="u-suave u-chico">{f.ayuda}</span>
                </span>
                <a className="u-boton" data-tamano="chico" {...enlace({ falta: f.falta, tipo: "", q: "" }, arriba)}>
                  Verlos
                  <span className="u-oculto">: {f.nombre}</span>
                </a>
              </li>
            ),
          )}
        </ul>
      </Plegable>
      <UnirClientes abierta={!!unir} alCerrar={() => setUnir(null)} cliente={unir?.a ?? ""} nombre={(unir && deId.get(unir.a)?.nombre) ?? ""} otro={unir?.b} />
    </>
  );
}
