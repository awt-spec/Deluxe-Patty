"use client";

import { aQuien, type Persona } from "@/lib/panel/chat-reglas";
import { BotonEnviar } from "../boton-enviar";
import { useDudaLeida } from "../revisar/envio";
import { CampoArea, CampoFichas } from "../ui/campos";
import { Dialogo } from "../ui/dialogo";
import { Formulario } from "../ui/formulario";
import { atendido, deshacerChat } from "./acciones";

/** La nota es un renglón de su Historia. */
const LARGO_NOTA = 400;

/** «Ya lo atendí»: quién le sigue contestando y, si quiere, en qué quedaron. Pregunta lo mismo que Revisar. */
export function Atendido({
  abierto,
  alCerrar,
  alListo,
  conversacion,
  cliente,
  asistente,
  sigue,
}: {
  abierto: boolean;
  alCerrar: () => void;
  alListo?: () => void;
  conversacion: string;
  cliente: Persona;
  asistente: string;
  /** Lo que viene elegido: "yo" si le acaba de escribir o de llamar ella. */
  sigue: "patty" | "yo";
}) {
  const persona = aQuien(cliente);
  const guardar = useDudaLeida(atendido);
  const listo = () => {
    alCerrar();
    alListo?.();
  };
  return (
    <Dialogo abierto={abierto} alCerrar={alCerrar} titulo={`¿Quién sigue con ${persona}?`}>
      <Formulario accion={guardar} alDeshacer={deshacerChat} alListo={listo} className="u-chat-forma" etiqueta={`Ya atendiste a ${persona}`}>
        <input type="hidden" name="conversacion" value={conversacion} />
        <CampoFichas
          nombre="sigue"
          etiqueta="Cuando vuelva a escribir"
          valor={sigue}
          opciones={[
            { valor: "patty", nombre: `Le contesta ${asistente}` },
            { valor: "yo", nombre: "Le contesto yo" },
          ]}
        />
        <CampoArea nombre="nota" etiqueta="¿En qué quedaron?" opcional renglones={2} maximo={LARGO_NOTA} />
        <div className="u-dialogo-botones">
          <button type="button" className="u-boton" onClick={alCerrar}>
            Cancelar
          </button>
          <BotonEnviar tipo="primario" texto="Listo, ya lo atendí" pendiente="Guardando…" />
        </div>
      </Formulario>
    </Dialogo>
  );
}
