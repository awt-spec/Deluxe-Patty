"use client";

import { unstable_rethrow } from "next/navigation";
import { useTransition, type MouseEvent, type ReactNode } from "react";
import { enlaceWhatsApp } from "@/lib/crm/propuestas";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { avisar, avisarFalla } from "../ui/aviso-flotante";

interface Props {
  telefono: string;
  /** Lo que va escrito. Sin él, lo que haya en la caja `campo` (su id) o en el campo `texto` del formulario que lo rodea. */
  texto?: string;
  campo?: string;
  /** Lo que además se hace al tocarlo (`yoLeEscribo`): recibe `datos` y el texto. */
  accion?: (f: FormData) => Promise<Resultado>;
  datos?: Record<string, string>;
  alDeshacer?: (f: FormData) => Promise<Resultado>;
  /** Al tocarlo, para preguntar después «¿Se la mandaste?». */
  alAbrir?: () => void;
  children: ReactNode;
  className?: string;
  /** Con la clase `u-boton`: del tamaño de los botones chicos del kit. */
  chico?: boolean;
  dataPatty?: string;
  title?: string;
}

/**
 * Abre el WhatsApp de la corredora con el cliente y el texto ya puesto, en otra pestaña. Es un enlace de verdad: la ventana la abre el
 * toque de ella. Si la abriera el código cuando vuelve la acción, el navegador la bloquearía. La acción corre al mismo tiempo y contesta
 * con su aviso.
 */
export function EnlaceWhatsApp({ telefono, texto, campo, accion, datos, alDeshacer, alAbrir, children, className, chico, dataPatty, title }: Props) {
  const [, empezar] = useTransition();
  const loEscrito = (a: HTMLAnchorElement): string => {
    if (texto !== undefined) return texto;
    const caja = campo ? document.getElementById(campo) : a.closest("form")?.elements.namedItem("texto");
    return caja instanceof HTMLTextAreaElement || caja instanceof HTMLInputElement ? caja.value : "";
  };
  // Se pone justo antes de abrirse: así lleva lo que ella acaba de escribir, también con el botón de en medio o «abrir en otra pestaña».
  const poner = (e: { currentTarget: HTMLAnchorElement }) => {
    e.currentTarget.href = enlaceWhatsApp(telefono, loEscrito(e.currentTarget));
  };
  const abrir = (e: MouseEvent<HTMLAnchorElement>) => {
    poner(e);
    alAbrir?.();
    if (!accion) return;
    const f = aFormulario({ ...datos, texto: loEscrito(e.currentTarget) });
    empezar(async () => {
      try {
        const r = await accion(f);
        if (!r.ok) avisar({ texto: r.error, tono: "mal" });
        else if (r.aviso) avisar({ texto: r.aviso, ...(r.deshacer && alDeshacer ? { deshacer: () => alDeshacer(aFormulario(r.deshacer!)) } : {}) });
      } catch (error) {
        unstable_rethrow(error);
        avisarFalla(error, "WhatsApp se abrió, pero aquí no se pudo guardar. Revisa la conexión y vuelve a tocarlo.");
      }
    });
  };
  return (
    <a
      href={enlaceWhatsApp(telefono, texto ?? "")}
      target="_blank"
      rel="noreferrer"
      className={className}
      data-tamano={chico ? "chico" : undefined}
      data-patty={dataPatty}
      title={title}
      onPointerDown={poner}
      onFocus={poner}
      onClick={abrir}
      onAuxClick={(e) => e.button === 1 && abrir(e)}
    >
      {children}
    </a>
  );
}
