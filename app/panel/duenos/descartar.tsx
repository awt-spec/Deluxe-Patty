"use client";

import { useState } from "react";
import { MOTIVOS_DESCARTE, type DuenoVista } from "@/lib/panel/duenos-lista";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../boton-enviar";
import { CampoFichas, CampoTexto } from "../ui/campos";
import { Formulario } from "../ui/formulario";

type Accion = (f: FormData) => Promise<Resultado>;
const OTRO = "Otro motivo";

/** «No es para mí»: el motivo es opcional y queda en sus notas. */
export function Descartar({ d, accion, alDeshacer, alListo }: { d: DuenoVista; accion: Accion; alDeshacer: Accion; alListo: () => void }) {
  const [elegido, setElegido] = useState("");
  return (
    <Formulario
      accion={(f) => {
        // «Otro motivo» solo abre la caja: lo que se guarda es lo escrito.
        const motivo = String(f.get(elegido === OTRO ? "otro" : "motivo") ?? "");
        return accion(aFormulario({ lead: d.id, desde: d.estado, motivo, seguro: String(f.get("seguro") ?? "") }));
      }}
      alDeshacer={alDeshacer}
      alListo={alListo}
      className="u-campos"
      etiqueta="Quitarlo de la lista"
    >
      <CampoFichas
        nombre="motivo"
        etiqueta="Motivo, si quieres anotarlo"
        opciones={[...MOTIVOS_DESCARTE, OTRO].map((m) => ({ valor: m, nombre: m }))}
        alCambiar={setElegido}
      />
      {elegido === OTRO && <CampoTexto nombre="otro" etiqueta="Escribe el motivo" maximo={LIMITES.motivo} obligatorio />}
      <p className="u-suave u-chico">El motivo queda en sus notas. Si cambias de idea, lo encuentras en «Descartados».</p>
      <div className="u-dialogo-botones">
        <BotonEnviar texto="Quitarlo de la lista" pendiente="Quitándolo…" tipo="primario" />
      </div>
    </Formulario>
  );
}
