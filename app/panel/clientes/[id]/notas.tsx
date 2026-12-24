"use client";

import { useEffect, useRef, useState } from "react";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../../boton-enviar";
import { FormularioConBorrador } from "../../cerebro/formulario";
import { CampoArea } from "../../ui/campos";
import { Tarjeta } from "../../ui/piezas";
import { deshacerCambio, guardarNotas } from "../acciones";
import type { Ficha } from "./armar";

/** Lo que ella quiere recordar de él. Se escribe ahí mismo; el botón sale cuando hay algo que guardar, y lo que no se guardó sigue ahí al volver. */
export function Notas({ f }: { f: Pick<Ficha, "id" | "alias" | "notas"> }) {
  const [cambio, setCambio] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const antes = (f.notas ?? "").trim();
  // Lo que quedó sin guardar se repone (o se descarta) sin pasar por aquí: el botón sale, o se va, con ello.
  useEffect(() => {
    const area = caja.current?.querySelector("textarea");
    const mirar = () => setCambio(!!area && area.value.trim() !== antes);
    const alVaciar = () => setTimeout(mirar);
    mirar();
    area?.form?.addEventListener("reset", alVaciar);
    return () => area?.form?.removeEventListener("reset", alVaciar);
  }, [antes]);
  return (
    <Tarjeta id="notas" titulo="Tus notas">
      <FormularioConBorrador nombre="notas" accion={guardarNotas} alDeshacer={deshacerCambio} alListo={() => setCambio(false)} className="u-cliente-notas">
        <input type="hidden" name="cliente" value={f.id} />
        <div
          ref={caja}
          className="u-cliente-notas-caja"
          onChange={(e) => {
            if (e.target instanceof HTMLTextAreaElement) setCambio(e.target.value.trim() !== antes);
          }}
        >
          <CampoArea nombre="notas" etiqueta={`Tus notas de ${f.alias}`} sinEtiqueta valor={f.notas ?? ""} renglones={3} maximo={LIMITES.notas} marcador="Lo que quieras recordar: con quién compra, qué le urge, cuándo llamar." dataPatty="cliente-notas" />
        </div>
        {cambio && <BotonEnviar tipo="primario" texto="Guardar las notas" pendiente="Guardando…" />}
      </FormularioConBorrador>
    </Tarjeta>
  );
}
