"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useTransition, type ReactNode } from "react";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { avisar } from "../ui/aviso-flotante";

type Accion = (f: FormData) => Promise<Resultado | void>;

/**
 * Corre una acción sin formulario: una a la vez, con su aviso y su «Deshacer». `alDudar`: para la que puede contestar con una pregunta; se
 * vuelve a correr con los mismos datos y `seguro: "si"`.
 */
export function useAccion(accion: Accion, { alDeshacer, alListo, alDudar }: { alDeshacer?: Accion; alListo?: () => void; alDudar?: (duda: { texto: string; seguir: string }) => void } = {}) {
  const ocupado = useRef(false);
  const [pendiente, empezar] = useTransition();
  const correr = (datos: Record<string, string>) => {
    if (ocupado.current) return;
    if (navigator.onLine === false) return avisar({ texto: "No hay conexión. Vuelve a intentarlo.", tono: "mal" });
    ocupado.current = true;
    empezar(async () => {
      try {
        const r = await accion(aFormulario(datos));
        if (r && !r.ok) return r.seguir && alDudar ? alDudar({ texto: r.error, seguir: r.seguir }) : avisar({ texto: r.error, tono: "mal" });
        const vuelta = r?.deshacer;
        if (r?.aviso) avisar({ texto: r.aviso, deshacer: vuelta && alDeshacer ? () => alDeshacer(aFormulario(vuelta)) : undefined });
        alListo?.();
      } catch (e) {
        unstable_rethrow(e);
        avisar({ texto: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.", tono: "mal" });
      } finally {
        ocupado.current = false;
      }
    });
  };
  return { correr, pendiente };
}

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
  pendiente: mientras,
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
  const { correr, pendiente } = useAccion(accion, { alDeshacer, alListo });
  return (
    <button
      type="button"
      className={["u-boton", className].filter(Boolean).join(" ")}
      data-tipo={tipo}
      data-tamano={chico ? "chico" : undefined}
      data-patty={dataPatty}
      aria-label={etiqueta}
      aria-busy={pendiente}
      disabled={pendiente}
      onClick={() => correr(datos)}
    >
      {pendiente ? mientras : children}
    </button>
  );
}
