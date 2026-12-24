"use client";

import { cumplirSeguimiento, deshacerCambio, posponerSeguimiento } from "../clientes/acciones";
import { IconoCheck, IconoReloj } from "../iconos";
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
      <button type="button" className="u-boton u-aviso-hecho" data-tamano="chico" disabled={ocupado} onClick={cumplir} title="Ya lo hice" aria-label={`Ya lo hice: ${nombre}`}>
        <IconoCheck tamano={16} />
        <span className="u-solo-pc">Ya lo hice</span>
      </button>
      <Menu boton={<IconoReloj tamano={19} />} etiqueta={`Dejar para otro día: ${nombre}`} className="u-boton-icono u-aviso-despues">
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
