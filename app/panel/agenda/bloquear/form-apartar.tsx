"use client";

import { Formulario } from "../../ui/formulario";
import { bloquearDesdeAgenda, quitarBloqueoAgenda } from "../acciones";

/**
 * Los botones de "Apartar tiempo". En el teléfono el de guardar se ve siempre abajo, también mientras se escribe en "Dímelo": si ahí
 * hay algo sin revisar, manda eso a entender. Antes guardaba lo elegido aquí, y quien escribía «el viernes tengo dentista» y tocaba
 * el botón terminaba con otro día apartado.
 */
export function FormApartar({ children }: { children: React.ReactNode }) {
  return (
    <div
      onSubmitCapture={(e) => {
        const caja = document.querySelector<HTMLTextAreaElement>("#apartar-ia-texto");
        if (!caja?.value.trim()) return;
        e.preventDefault();
        e.stopPropagation();
        caja.form?.requestSubmit();
        caja.scrollIntoView({ block: "center" });
      }}
    >
      <Formulario accion={bloquearDesdeAgenda} alDeshacer={quitarBloqueoAgenda} className="tarjeta pila form-bloquear">
        {children}
      </Formulario>
    </div>
  );
}
