"use client";

import { useCallback, useRef } from "react";
import type { Resultado } from "@/lib/panel/resultado";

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

/** «Ya lo atendí igual» repite lo del primer intento: si cambió algo en ese formulario mientras leía la duda, va lo de ahora. */
export function conLoDeAhora(f: FormData, id: string): FormData {
  const formulario = document.getElementById(id);
  if (f.get("seguro") === "si" && formulario instanceof HTMLFormElement) new FormData(formulario).forEach((valor, campo) => f.set(campo, valor));
  return f;
}
