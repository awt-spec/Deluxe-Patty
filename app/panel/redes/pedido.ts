"use client";

import { useState } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";

/** Lo que devuelven las acciones de la estratega. */
type Respuesta<T> = ({ ok: true; demo: boolean; aviso: string | null } & T) | { ok: false; motivo: string };

/** Un pedido a la IA: si está en eso, qué salió mal y qué avisó. Si falla, queda lo que ya estaba en pantalla. */
export function usePedido() {
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  return {
    trabajando,
    error,
    aviso,
    /** `que`: «armar la estrategia», para decir qué no se pudo si no hay conexión. */
    pedir: async <T,>(accion: () => Promise<Respuesta<T>>, que: string, alListo: (r: { ok: true; demo: boolean } & T) => void) => {
      setTrabajando(true);
      setError(null);
      setAviso(null);
      try {
        const r = await accion();
        if (r.ok) {
          alListo(r);
          // El de la demostración va fijo junto al resultado, también al volver a abrirlo.
          if (!r.demo) setAviso(r.aviso);
        } else setError(r.motivo);
      } catch (e) {
        setError(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), que));
      }
      setTrabajando(false);
    },
  };
}
