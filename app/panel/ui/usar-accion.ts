"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useCallback, useRef, useTransition } from "react";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { avisar } from "./aviso-flotante";

type Accion = (f: FormData) => Promise<Resultado | void>;

/**
 * Para un botón suelto o una opción de menú, sin formulario: manda la acción sin mover la pantalla y dice cómo salió en el aviso de
 * abajo, con "Deshacer" si la acción lo permite. `ocupado` apaga el botón mientras tanto. Si hay campos, va `Formulario`.
 */
export function useAccion() {
  const router = useRouter();
  const corriendo = useRef(false);
  const [ocupado, empezar] = useTransition();
  const hacer = useCallback(
    (accion: Accion, datos: Record<string, string>, opciones: { alDeshacer?: Accion; alListo?: () => void } = {}) => {
      if (corriendo.current) return;
      if (navigator.onLine === false) {
        avisar({ texto: "No hay conexión. Vuelve a intentarlo.", tono: "mal" });
        return;
      }
      corriendo.current = true;
      empezar(async () => {
        try {
          const r = await accion(aFormulario(datos));
          if (r && !r.ok) {
            avisar({ texto: r.error, tono: "mal" });
            return;
          }
          const { alDeshacer, alListo } = opciones;
          const vuelta = r?.deshacer;
          if (r?.aviso) avisar({ texto: r.aviso, deshacer: vuelta && alDeshacer ? () => alDeshacer(aFormulario(vuelta)) : undefined });
          alListo?.();
          if (r?.ir) router.push(r.ir);
        } catch (e) {
          // Una redirección o la sesión vencida siguen su camino.
          unstable_rethrow(e);
          avisar({ texto: "No se pudo guardar. Revisa la conexión y vuelve a intentarlo.", tono: "mal" });
        } finally {
          corriendo.current = false;
        }
      });
    },
    [router],
  );
  return { ocupado, hacer };
}
