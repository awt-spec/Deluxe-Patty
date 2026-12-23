"use client";

import { useState } from "react";
import { IconoAlerta, IconoPersonas } from "../iconos";
import { Enlace, Nota, Vacio } from "../ui/piezas";
import { TarjetaPlegable } from "../ui/tarjeta-plegable";
import type { DatosPantalla, PedidoVista } from "./datos-pantalla";

const A_LA_VISTA = 5;
const NOMBRES = 3;

/** Lo que buscan los clientes y ninguna casa activa cumple: dónde conviene conseguir un dueño. */
export function LoQuePiden({ piden }: { piden: DatosPantalla["piden"] }) {
  const [todos, setTodos] = useState(false);
  const pedidos = piden?.pedidos ?? [];
  const visibles = todos ? pedidos : pedidos.slice(0, A_LA_VISTA);
  const zonas = [...new Set(pedidos.flatMap((p) => p.zonas.map((z) => z.nombre)))].slice(0, 3);
  return (
    <TarjetaPlegable
      titulo="Lo que piden y no tienes"
      numero={pedidos.length || null}
      apoyo="Lo que buscan tus clientes y ninguna de tus casas activas cumple."
      resumen={!piden ? "No se pudo leer" : piden.clientes === 0 ? "Nada por ahora" : `${piden.clientes === 1 ? "1 cliente" : `${piden.clientes} clientes`}${zonas.length ? `: ${zonas.join(", ")}` : ""}`}
      className="u-duenos-piden"
      sinRelleno
    >
      {!piden ? (
        <div className="u-duenos-aparte">
          <Nota tono="ambar" Icono={IconoAlerta}>
            No pude leer lo que buscan tus clientes. Vuelve a cargar la página.
          </Nota>
        </div>
      ) : pedidos.length === 0 ? (
        <Vacio Icono={IconoPersonas} titulo="Nada por ahora">
          Cuando un cliente busque algo que ninguna de tus casas activas cumple, sale aquí con la zona donde conviene conseguirlo.
        </Vacio>
      ) : (
        <>
          <ul className="u-lista" id="duenos-piden">
            {visibles.map((p) => (
              <Fila key={p.clave} p={p} />
            ))}
          </ul>
          {pedidos.length > A_LA_VISTA && (
            <button type="button" className="u-enlace u-duenos-ver-todos" aria-expanded={todos} aria-controls="duenos-piden" onClick={() => setTodos((x) => !x)}>
              {todos ? "Ver menos" : `Ver los ${pedidos.length}`}
            </button>
          )}
        </>
      )}
    </TarjetaPlegable>
  );
}

function Fila({ p }: { p: PedidoVista }) {
  const sobran = p.clientes.length - NOMBRES;
  const conDueno = p.zonas.filter((z) => z.duenos > 0);
  return (
    <li className="u-duenos-pedido">
      <div className="u-fila-texto">
        <strong className="u-duenos-pedido-titulo">{p.titulo}</strong>
        <span className="u-duenos-pedido-detalle">{p.detalle}</span>
        <span className="u-duenos-pedido-quien">
          {p.clientes.slice(0, NOMBRES).map((c) => (
            <Enlace key={c.id} href={`/panel/clientes/${c.id}`}>
              {c.nombre}
            </Enlace>
          ))}
          {sobran > 0 && <span>y {sobran} más</span>}
        </span>
      </div>
      {/* Sin zona no hay dónde buscar un dueño: no se cuenta nada. */}
      {p.zonas.length > 0 && (
        <span className="u-duenos-pedido-hay">
          {conDueno.length === 0 && "Ningún dueño allí"}
          {conDueno.map((z) => (
            <Enlace key={z.nombre} href={`/panel/duenos?etapa=abiertos&zona=${encodeURIComponent(z.nombre)}`}>
              {z.duenos === 1 ? "1 dueño" : `${z.duenos} dueños`} {p.zonas.length === 1 ? "allí" : `en ${z.nombre}`}
            </Enlace>
          ))}
        </span>
      )}
    </li>
  );
}
