"use client";

import { use } from "react";
import { ContextoFormulario } from "../ui/formulario-contexto";

/** El motivo del error junto a un campo suelto (los de app/panel/ui/campos.tsx ya lo traen). `de`: los `name` que explica. */
export function ErrorDeCampo({ de }: { de: string[] }) {
  const { error } = use(ContextoFormulario);
  if (!error?.campo || !de.includes(error.campo) || error.seguir || error.enlace) return null;
  return (
    <p className="u-campo-error" role="alert">
      {error.texto}
    </p>
  );
}
