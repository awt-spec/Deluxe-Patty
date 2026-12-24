"use client";

import { useCallback, useRef } from "react";
import type { Resultado } from "@/lib/panel/resultado";
import { sinPreguntarDosVeces, type DudaLeida } from "@/lib/panel/revisar-reglas";

export type Accion = (f: FormData) => Promise<Resultado>;

/**
 * Un código por mensaje (`envio`, lib/panel/una-vez.ts): dos toques, o volver a mandarlo porque se cayó la conexión, le llegan al
 * cliente una sola vez. Cambia cuando ya salió.
 */
export function useUnaVez(accion: Accion): Accion {
  const codigo = useRef<string | null>(null);
  return useCallback(
    async (f) => {
      codigo.current ??= crypto.randomUUID();
      f.set("envio", codigo.current);
      const r = await accion(f);
      if (r.ok) codigo.current = null;
      return r;
    },
    [accion],
  );
}

/** Al mandar desde el teléfono se cierra el teclado: el iPhone lo deja abierto, y con él puesto la barra de abajo no vuelve. */
export function cerrarTeclado() {
  const caja = document.activeElement;
  if (document.documentElement.dataset.teclado && caja instanceof HTMLTextAreaElement) caja.blur();
}

/** Recién mandado, la barra de abajo tarda un momento en volver (teclado-movil.tsx): lo que se acomoda contra ella la espera. */
export function conLaBarraPuesta(hacer: () => void) {
  const raiz = document.documentElement;
  if (!raiz.dataset.teclado) {
    hacer();
    return;
  }
  const mira = new MutationObserver(() => {
    if (raiz.dataset.teclado) return;
    mira.disconnect();
    hacer();
  });
  mira.observe(raiz, { attributeFilter: ["data-teclado"] });
  // Si ya se puso a escribirle a la que sigue, la pantalla no se le mueve.
  setTimeout(() => mira.disconnect(), 1000);
}

/** Una duda se pregunta una vez, aunque al leerla corrija lo que iba a mandar (`sinPreguntarDosVeces`). */
export function useDudaLeida(accion: Accion): Accion {
  const leida = useRef<DudaLeida | null>(null);
  return useCallback((f) => sinPreguntarDosVeces(accion, f, leida), [accion]);
}
