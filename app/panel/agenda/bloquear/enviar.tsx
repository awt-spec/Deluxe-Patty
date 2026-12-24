"use client";

import { use } from "react";
import type { VisitaEnPie } from "@/lib/panel/horario-datos";
import { ContextoFormulario } from "../../ui/formulario-contexto";
import { Nota } from "../../ui/piezas";

/**
 * El único botón de Apartar tiempo. Dice lo que va a hacer («Apartar el viernes 25 de diciembre, de 2 a 4 p. m.») y, mientras falte algo,
 * está apagado y al lado dice qué. En el teléfono se queda a la vista apenas hay algo escrito o elegido (`fijo`), y con él lo que hay que
 * saber antes de tocarlo: las visitas que ya hay en ese rato (`encima`).
 */
export function EnviarApartado({ texto, enCamino, nota, encima, listo, fijo }: { texto: string; enCamino: string; nota: string | null; encima: VisitaEnPie[]; listo: boolean; fijo: boolean }) {
  const { pendiente } = use(ContextoFormulario);
  const apagado = !listo || pendiente;
  return (
    <div className="u-horario-enviar" data-fijo={fijo ? "si" : undefined}>
      {encima.length > 0 && (
        <Nota tono="ambar" rol="status">
          {encima.length === 1 ? `Ahí ya tienes una visita con ${encima[0]!.quien}. Sigue en pie: si no puedes, muévela.` : `Ahí ya tienes ${encima.length} visitas. Siguen en pie: las que no puedas, muévelas.`}
        </Nota>
      )}
      <button
        type="submit"
        className="u-boton"
        data-tipo="primario"
        aria-disabled={apagado}
        aria-busy={pendiente}
        aria-describedby={nota ? "apartar-nota" : undefined}
        onClick={(e) => apagado && e.preventDefault()}
        data-patty="apartar-ia-enviar"
      >
        {pendiente ? enCamino : texto}
      </button>
      {nota && (
        <p id="apartar-nota" className="u-suave">
          {nota}
        </p>
      )}
    </div>
  );
}
