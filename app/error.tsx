"use client";

import { Aparte } from "./aparte";
import { IconoAlerta, IconoCandado } from "./panel/iconos";
import { useFalla } from "./panel/usar-falla";

// Error fuera del panel (o en su marco): la misma pantalla amable, sin detalle técnico a la vista.
export default function ErrorAparte({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { falla, titulo, texto, nota, entrar, boton, reintentar } = useFalla(error, reset);
  const cerrada = falla === "sesion";
  return (
    <Aparte
      icono={cerrada ? <IconoCandado tamano={24} /> : <IconoAlerta tamano={24} />}
      titulo={titulo}
      nota={nota}
      accion={
        <>
          {cerrada && (
            <a href={entrar} className="u-aparte-boton" data-tipo="primario">
              Entrar de nuevo
            </a>
          )}
          <button type="button" className="u-aparte-boton" data-tipo={cerrada ? undefined : "primario"} onClick={reintentar}>
            {boton}
          </button>
          <a href="/panel" className="u-aparte-boton">
            Ir al inicio
          </a>
        </>
      }
    >
      {texto}
    </Aparte>
  );
}
