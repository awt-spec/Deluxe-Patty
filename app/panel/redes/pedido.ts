"use client";

import { useState } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { avisarFalla } from "../ui/aviso-flotante";

/** Lo que devuelven las acciones de la estratega. */
type Respuesta<T> = ({ ok: true; demo: boolean; aviso: string | null } & T) | { ok: false; motivo: string };

/**
 * Un pedido que no llegó al servidor: qué decir junto al botón. `que`: «armar la estrategia». Si el panel se publicó de nuevo con esta
 * página abierta, repetirlo no sirve: sale además el aviso con «Recargar».
 */
export function porQueNoSalio(e: unknown, que: string): string {
  const falla = clasificarFalla(e, { enLinea: navigator.onLine });
  const motivo = mensajeDeFalla(falla, que);
  if (falla === "vieja") avisarFalla(e, motivo);
  return motivo;
}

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
        setError(porQueNoSalio(e, que));
      }
      setTrabajando(false);
    },
  };
}
