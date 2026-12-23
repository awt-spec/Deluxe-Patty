"use client";

import { use } from "react";
import { useFormStatus } from "react-dom";
import { ContextoFormulario } from "./ui/formulario-contexto";

/**
 * Botón de envío que se apaga mientras la acción trabaja: un doble toque no manda el formulario dos veces (el
 * servidor además lo frena, lib/panel/una-vez.ts). Todos los botones de un mismo formulario se apagan juntos.
 */
export function BotonEnviar({
  texto,
  pendiente,
  className,
  formAction,
  name,
  value,
  ariaLabel,
  title,
  formNoValidate,
  tipo,
  chico = false,
  ancho,
  dataPatty,
}: {
  texto: React.ReactNode;
  pendiente: React.ReactNode;
  className?: string;
  /** Otra acción para este botón (un formulario con dos salidas, como "Entrar" y "Mándame un enlace"). */
  formAction?: (formulario: FormData) => void | Promise<void>;
  name?: string;
  value?: string;
  ariaLabel?: string;
  title?: string;
  formNoValidate?: boolean;
  /** Con forma de botón del kit (app/panel/ui/ui.css); "normal" es el de borde. */
  tipo?: "primario" | "suave" | "liso" | "peligro" | "normal";
  chico?: boolean;
  ancho?: "todo";
  dataPatty?: string;
}) {
  const nativo = useFormStatus();
  const propio = use(ContextoFormulario);
  const pending = nativo.pending || propio.pendiente;
  const data = nativo.data ?? propio.datos;
  // Con varios botones en el mismo formulario ("En la mañana", "En la tarde"), solo el que se tocó dice "Apartando…".
  const elTocado = name === undefined || value === undefined || data?.get(name) === value;
  return (
    <button
      type="submit"
      className={tipo ? ["u-boton", className].filter(Boolean).join(" ") : className}
      data-tipo={tipo === "normal" ? undefined : tipo}
      data-tamano={chico ? "chico" : undefined}
      data-ancho={ancho}
      data-patty={dataPatty}
      disabled={pending}
      aria-busy={pending}
      aria-label={ariaLabel}
      title={title}
      formAction={formAction}
      formNoValidate={formNoValidate}
      name={name}
      value={value}
      onClick={(e) => {
        // Por si el segundo toque llega antes de que el botón se vea apagado.
        if (pending) e.preventDefault();
      }}
    >
      {pending && elTocado ? pendiente : texto}
    </button>
  );
}
