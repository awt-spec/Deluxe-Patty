"use client";

import { use } from "react";
import { ContextoFormulario } from "../../ui/formulario-contexto";

/**
 * El único botón de Apartar tiempo. Dice lo que va a hacer («Apartar el viernes 25 de diciembre, de 2 a 4 p. m.») y, mientras falte algo,
 * está apagado y al lado dice qué. En el teléfono se queda a la vista apenas hay algo escrito o elegido (`fijo`).
 */
export function EnviarApartado({ texto, enCamino, nota, listo, fijo }: { texto: string; enCamino: string; nota: string | null; listo: boolean; fijo: boolean }) {
  const { pendiente } = use(ContextoFormulario);
  const apagado = !listo || pendiente;
  return (
    <div className="u-horario-enviar" data-fijo={fijo ? "si" : undefined}>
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
