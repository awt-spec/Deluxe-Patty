"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/**
 * Mientras el anuncio siga por publicar: vuelve a leer la página cada 15 s con la pestaña a la vista, y un botón para no esperar.
 * Cuando la extensión lo lee, la página llega con el anuncio publicado y la guía pasa sola al final.
 */
export function Comprobar({ activo }: { activo: boolean }) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [revisado, setRevisado] = useState(false);
  useEffect(() => {
    if (activo) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15_000);
    return () => window.clearInterval(id);
  }, [activo, router]);
  if (activo) return null;
  return (
    <div className="u-anuncios-comprobar">
      <button
        type="button"
        className="u-boton"
        data-tipo="primario"
        disabled={pendiente}
        aria-busy={pendiente}
        onClick={() =>
          empezar(() => {
            router.refresh();
            setRevisado(true);
          })
        }
        data-patty="anuncio-comprobar"
      >
        {pendiente ? "Comprobando…" : "Ya lo leí, comprobar"}
      </button>
      <p className="u-suave" aria-live="polite">
        {revisado && !pendiente
          ? "Todavía no llega. Revisa que abriste tu anuncio ya publicado y tocaste «Leer este anuncio». Esta página revisa sola cada 15 segundos."
          : "Cuando lo leas, esta página se da cuenta sola y sigue."}
      </p>
    </div>
  );
}
