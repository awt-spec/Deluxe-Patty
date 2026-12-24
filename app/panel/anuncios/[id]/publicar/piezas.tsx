"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/**
 * Mientras el anuncio siga por publicar, en cualquier paso: al volver a esta pestaña (de publicarlo o leerlo en Encuentra24) lee la
 * página otra vez. Si la extensión ya lo leyó, llega publicado y la guía pasa sola al final.
 */
export function AlVolver() {
  const router = useRouter();
  const [leyendo, leer] = useTransition();
  useEffect(() => {
    if (leyendo) return;
    const mirar = () => {
      if (document.visibilityState === "visible") leer(() => router.refresh());
    };
    document.addEventListener("visibilitychange", mirar);
    return () => document.removeEventListener("visibilitychange", mirar);
  }, [leyendo, router]);
  return null;
}

/** En el último paso: revisa sola cada 15 segundos con la pestaña a la vista, y un botón para no esperar. */
export function Comprobar() {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  // Aparte de la del botón, que solo dice «Comprobando…» si lo tocaron.
  const [revisando, revisar] = useTransition();
  const [revisado, setRevisado] = useState(false);
  useEffect(() => {
    // Hasta que llegue la anterior no sale otra: con mala señal se irían pisando y ninguna terminaría.
    if (pendiente || revisando) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") revisar(() => router.refresh());
    }, 15_000);
    return () => window.clearInterval(id);
  }, [pendiente, revisando, router]);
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
