"use client";

import { useState } from "react";
import { etiquetaCorta } from "@/lib/agenda/formato";
import { mensajeVisita } from "@/lib/agenda/mensaje-visita";
import { instanteLocal } from "@/lib/agenda/tiempo";
import { textoDeGuardar, type ComoAvisar } from "@/lib/panel/visita-reglas";
import { BotonEnviar } from "../../../../boton-enviar";
import { Formulario } from "../../../../ui/formulario";
import { AccionesFijas, Columna, Rejilla, Tarjeta } from "../../../../ui/piezas";
import { deshacerVisita, moverLaVisita } from "../../../acciones";
import { AvisoAlCliente } from "../../aviso-al-cliente";
import { Cuando, type HorasIniciales } from "../../cuando";
import { ComoQueda, DudasEnLaBarra, useDiaPrevisto } from "../../dia";

export function Mover({
  visita,
  quien,
  telefono,
  como,
  horas,
  envio,
  zona,
  contacto,
  hoy,
  volverA,
}: {
  visita: { id: string; inicio: string; minutos: number; casa: { id: string; titulo: string } | null };
  /** "Laura" */
  quien: string;
  telefono: string;
  como: ComoAvisar;
  horas: HorasIniciales;
  envio: string;
  zona: string;
  contacto: string;
  hoy: string;
  volverA: string;
}) {
  const [{ fecha, hora }, setCuando] = useState({ fecha: "", hora: "" });
  const [avisar, setAvisar] = useState(true);
  const casa = visita.casa?.id ?? "";
  const dia = useDiaPrevisto({ fecha, hora, minutos: visita.minutos, casa, visita: visita.id });
  const inicio = instanteLocal(fecha, hora, zona);
  const mensaje = inicio && mensajeVisita("mover", { inicio, antes: new Date(visita.inicio), casa: visita.casa?.titulo ?? null, zona, quien: contacto });
  const dudas = dia.alDia && !dia.dia?.problema ? (dia.dia?.dudas ?? []) : [];
  const conDudas = dudas.length > 0;
  const [diaCorto, horaElegida] = inicio ? etiquetaCorta(inicio, zona).split(" · ") : [];
  const leAviso = avisar && como.puede;
  return (
    <Formulario
      accion={async (f) => {
        const r = await moverLaVisita(f);
        return r.ok ? { ...r, ir: volverA } : r;
      }}
      alDeshacer={deshacerVisita}
      className="u-visita-armar"
      etiqueta={`Mover la visita de ${quien}`}
    >
      <input type="hidden" name="id" value={visita.id} />
      <input type="hidden" name="envio" value={envio} />
      {conDudas && <input type="hidden" name="seguro" value="si" />}
      <Rejilla columnas="ancha" className="u-visita-armar-dos">
        <Columna>
          <Tarjeta titulo="¿Para cuándo?" className="u-visita-armar-cuando">
            <Cuando casa={casa} minutos={visita.minutos} visita={visita.id} dia={null} iniciales={horas} fecha={fecha} hora={hora} hoy={hoy} alElegir={(f, h) => setCuando({ fecha: f, hora: h })} />
          </Tarjeta>
        </Columna>
        <Columna className="u-visita-armar-lado">
          <ComoQueda dia={dia} quien={quien} />
          <AvisoAlCliente quien={quien} como={como} telefono={telefono} mensaje={mensaje} avisar={avisar} alAvisar={setAvisar} />
          <div className="u-solo-pc">
            <BotonEnviar texto={textoDeGuardar("Moverla", { conDudas, leAviso })} pendiente="Moviendo…" tipo="primario" ancho="todo" />
          </div>
        </Columna>
      </Rejilla>
      <AccionesFijas etiqueta="Mover la visita">
        {conDudas && <DudasEnLaBarra dudas={dudas} />}
        <p className="u-visita-armar-resumen">
          {inicio ? (
            <>
              <strong>{diaCorto}</strong>
              <span className="u-suave">{horaElegida}</span>
            </>
          ) : (
            <span className="u-suave">Falta la hora</span>
          )}
        </p>
        <BotonEnviar texto={textoDeGuardar("Moverla", { conDudas, leAviso, corto: true })} pendiente="Moviendo…" tipo="primario" />
      </AccionesFijas>
    </Formulario>
  );
}
