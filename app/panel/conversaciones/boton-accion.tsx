"use client";

import type { ReactNode } from "react";
import type { Resultado } from "@/lib/panel/resultado";
import { useAccion } from "../ui/usar-accion";

type Accion = (f: FormData) => Promise<Resultado | void>;

/** Para una acción que puede contestar con una pregunta («Archivar igual»): la pregunta va a `alDudar` y no al aviso de abajo. */
export const conDuda =
  (accion: Accion, alDudar: (duda: { texto: string; seguir: string }) => void): Accion =>
  async (f) => {
    const r = await accion(f);
    if (!r || r.ok || !r.seguir) return r;
    alDudar({ texto: r.error, seguir: r.seguir });
  };

/**
 * Un botón que hace algo por su cuenta. Cabe en cualquier parte, también dentro del formulario de otra acción. Es para lo que no pregunta
 * nada: si la acción puede contestar con una duda (`seguir`) o con el error de un campo, va en su `<Formulario>`, que sabe mostrarlos.
 */
export function BotonAccion({
  accion,
  datos,
  alDeshacer,
  alListo,
  children,
  pendiente,
  tipo,
  chico = false,
  className,
  etiqueta,
  dataPatty,
}: {
  accion: Accion;
  datos: Record<string, string>;
  alDeshacer?: Accion;
  alListo?: () => void;
  children: ReactNode;
  /** Lo que dice mientras trabaja: «Quitando…». */
  pendiente: ReactNode;
  tipo?: "primario" | "suave" | "liso" | "peligro";
  chico?: boolean;
  className?: string;
  etiqueta?: string;
  dataPatty?: string;
}) {
  const { ocupado, hacer } = useAccion();
  return (
    <button
      type="button"
      className={["u-boton", className].filter(Boolean).join(" ")}
      data-tipo={tipo}
      data-tamano={chico ? "chico" : undefined}
      data-patty={dataPatty}
      aria-label={etiqueta}
      aria-busy={ocupado}
      disabled={ocupado}
      onClick={() => hacer(accion, datos, { alDeshacer, alListo })}
    >
      {ocupado ? pendiente : children}
    </button>
  );
}
