"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";

/**
 * Descarga una pieza pesada la primera vez que se pide con un evento de la ventana y le repite ese pedido en cuanto está
 * lista. Es lo mismo que hace `patty-carga.tsx` con el chat, para lo que se abre de vez en cuando (el buscador, los avisos).
 */
export function CargaAlPedir<P extends object>({ evento, traer, props }: { evento: string; traer: () => Promise<ComponentType<P>>; props: P }) {
  const [Pieza, setPieza] = useState<ComponentType<P> | null>(null);
  const pendiente = useRef<unknown>(undefined);
  const estado = useRef<"nada" | "pidiendo" | "lista">("nada");

  useEffect(() => {
    const alPedir = (e: Event) => {
      if (estado.current === "lista") return; // ya escucha la pieza
      pendiente.current = (e as CustomEvent).detail ?? null;
      if (estado.current === "pidiendo") return;
      estado.current = "pidiendo";
      traer().then(
        (c) => setPieza(() => c),
        () => {
          // Sin red o versión vieja: el próximo toque lo intenta otra vez.
          estado.current = "nada";
        },
      );
    };
    window.addEventListener(evento, alPedir);
    return () => window.removeEventListener(evento, alPedir);
  }, [evento, traer]);

  useEffect(() => {
    if (!Pieza || estado.current === "lista") return;
    estado.current = "lista";
    window.dispatchEvent(new CustomEvent(evento, { detail: pendiente.current }));
  }, [Pieza, evento]);

  return Pieza ? <Pieza {...props} /> : null;
}
