"use client";

import { useState } from "react";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../../boton-enviar";
import { CampoArea } from "../../ui/campos";
import { Formulario } from "../../ui/formulario";
import { Tarjeta } from "../../ui/piezas";
import { deshacerCambio, guardarNotas } from "../acciones";
import type { Ficha } from "./armar";

/** Lo que ella quiere recordar de él. Se escribe ahí mismo; el botón sale cuando hay algo que guardar. */
export function Notas({ f }: { f: Pick<Ficha, "id" | "alias" | "notas"> }) {
  const [cambio, setCambio] = useState(false);
  return (
    <Tarjeta id="notas" titulo="Tus notas">
      <Formulario accion={guardarNotas} alDeshacer={deshacerCambio} alListo={() => setCambio(false)} className="u-cliente-notas">
        <input type="hidden" name="cliente" value={f.id} />
        <div
          className="u-cliente-notas-caja"
          onChange={(e) => {
            if (e.target instanceof HTMLTextAreaElement) setCambio(e.target.value.trim() !== (f.notas ?? "").trim());
          }}
        >
          <CampoArea nombre="notas" etiqueta={`Tus notas de ${f.alias}`} sinEtiqueta valor={f.notas ?? ""} renglones={3} maximo={LIMITES.notas} marcador="Lo que quieras recordar: con quién compra, qué le urge, cuándo llamar." dataPatty="cliente-notas" />
        </div>
        {cambio && <BotonEnviar tipo="primario" texto="Guardar las notas" pendiente="Guardando…" />}
      </Formulario>
    </Tarjeta>
  );
}
