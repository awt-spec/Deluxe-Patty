"use client";

import { useActionState } from "react";
import { pedirCodigoExtension, type EstadoCodigo } from "./acciones";

/** El código para escribirlo a mano en la extensión, si no se conectó sola. */
export function ConectarExtension() {
  const [estado, pedir, pidiendo] = useActionState<EstadoCodigo, FormData>(pedirCodigoExtension, {});
  return (
    <form action={pedir} className="u-duenos-ext-pedir">
      {estado.codigo && (
        <p className="u-duenos-ext-clave" role="status">
          <span>Escribe este código en la extensión (vale 10 minutos):</span>
          <strong className="u-duenos-ext-clave-cifras">{estado.codigo}</strong>
        </p>
      )}
      {estado.error && (
        <p className="u-campo-error" role="alert">
          {estado.error}
        </p>
      )}
      <button type="submit" className="u-boton" disabled={pidiendo} aria-busy={pidiendo}>
        {pidiendo ? "Pidiendo…" : estado.codigo ? "Pedir otro código" : "Pedir un código"}
      </button>
    </form>
  );
}
