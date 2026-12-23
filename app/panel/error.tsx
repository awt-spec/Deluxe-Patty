"use client";

import { IconoAlerta, IconoCandado } from "./iconos";
import { SinPantalla } from "./salidas";
import { useFalla } from "./usar-falla";

// Error en una pantalla del panel: se muestra dentro del panel (con la barra y el menú), así Patty y las demás secciones siguen a mano.

export default function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { falla, titulo, texto, nota, entrar, boton, reintentar } = useFalla(error, reset);
  return (
    <SinPantalla
      icono={falla === "sesion" ? <IconoCandado tamano={22} /> : <IconoAlerta tamano={22} />}
      titulo={titulo}
      nota={nota}
      accion={
        <>
          {falla === "sesion" && (
            <a href={entrar} className="u-boton" data-tipo="primario">
              Entrar de nuevo
            </a>
          )}
          <button type="button" className="u-boton" data-tipo={falla === "sesion" ? undefined : "primario"} onClick={reintentar}>
            {boton}
          </button>
        </>
      }
    >
      {texto}
    </SinPantalla>
  );
}
