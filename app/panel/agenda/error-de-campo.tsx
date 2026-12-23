"use client";

import { use } from "react";
import { ContextoFormulario, motivoDe } from "../ui/formulario-contexto";

/** El motivo del error junto a un campo suelto (los de app/panel/ui/campos.tsx ya lo traen). `de`: los `name` que explica. */
export function ErrorDeCampo({ de }: { de: string[] }) {
  const formulario = use(ContextoFormulario);
  const malo = de.map((campo) => motivoDe(formulario, campo)).find(Boolean);
  if (!malo) return null;
  return (
    <p className="u-campo-error" role="alert">
      {malo}
    </p>
  );
}
