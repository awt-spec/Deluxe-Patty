"use client";

import { cumplirSeguimiento, deshacerCambio, posponerSeguimiento } from "../clientes/acciones";
import { IconoCheck, IconoMas, IconoReloj } from "../iconos";
import { Menu, OpcionMenu } from "./menu";
import { useAccion } from "./usar-accion";

// Un recordatorio se resuelve desde la lista donde sale (Inicio y la campana), sin abrir la ficha: "Ya lo hice" o dejarlo para otro día.

const DEJAR = [
  { dias: "1", nombre: "Mañana" },
  { dias: "3", nombre: "En 3 días" },
  { dias: "7", nombre: "En una semana" },
];

export function AccionesRecordatorio({ cliente, nombre }: { cliente: string; nombre: string }) {
  const { ocupado, hacer } = useAccion();
  const cumplir = () => hacer(cumplirSeguimiento, { cliente }, { alDeshacer: deshacerCambio });
  return (
    <>
      <button type="button" className="u-boton u-aviso-hecho u-solo-pc" data-tamano="chico" disabled={ocupado} onClick={cumplir} aria-label={`Ya lo hice: ${nombre}`}>
        Ya lo hice
      </button>
      <Menu boton={<IconoMas tamano={20} />} etiqueta={`Más para ${nombre}`} className="u-boton-icono u-aviso-boton">
        <span className="u-solo-tel">
          <OpcionMenu Icono={IconoCheck} alTocar={cumplir}>
            Ya lo hice
          </OpcionMenu>
        </span>
        <p className="u-menu-titulo">Dejarlo para</p>
        {DEJAR.map((d) => (
          <OpcionMenu key={d.dias} Icono={IconoReloj} alTocar={() => hacer(posponerSeguimiento, { cliente, dias: d.dias }, { alDeshacer: deshacerCambio })}>
            {d.nombre}
          </OpcionMenu>
        ))}
      </Menu>
    </>
  );
}
