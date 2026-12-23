"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

// La conversación abre en lo último y sigue ahí cuando llega algo. A quien lee más arriba no se le mueve nada: se le ofrece bajar.
//
// La caja es una columna al revés (`.u-chat-rollo`, chats.css), con el cero abajo: abre en lo último sin esperar a que cargue el código, y
// lo que se trae con «Ver anteriores» crece hacia arriba sin mover lo que se está leyendo.

/** Más arriba que esto (en píxeles) ya no se está viendo lo último. */
const LEJOS = 160;

const ultimoGlobo = (caja: HTMLElement) => [...caja.querySelectorAll<HTMLElement>("[id^='mensaje-']")].at(-1) ?? null;
/** Cuánto hay debajo de ese mensaje. */
const debajoDe = (caja: HTMLElement, globo: HTMLElement) => caja.firstElementChild!.getBoundingClientRect().bottom - globo.getBoundingClientRect().bottom;
const suave = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");

/** `ids`: los mensajes que se ven, del más viejo al más nuevo. */
export function useRollo(ids: string[]) {
  const caja = useRef<HTMLDivElement>(null);
  const ancla = useRef<{ globo: HTMLElement; debajo: number } | null>(null);
  const [lejos, setLejos] = useState(false);
  /** El último que había cuando ella subió: lo que llegue después es nuevo. */
  const [visto, setVisto] = useState<string | null>(null);
  const ultimo = ids.at(-1) ?? null;

  const alMover = useCallback(() => {
    const si = !!caja.current && -caja.current.scrollTop > LEJOS;
    setLejos(si);
    setVisto((v) => (si ? (v ?? ultimo) : null));
  }, [ultimo]);

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const antes = ancla.current;
    if (antes?.globo.isConnected && -el.scrollTop > LEJOS) el.scrollTop -= debajoDe(el, antes.globo) - antes.debajo;
    const globo = ultimoGlobo(el);
    ancla.current = globo && { globo, debajo: debajoDe(el, globo) };
  }, [ids]);

  const alFinal = useCallback(() => caja.current?.scrollTo({ top: 0, behavior: suave() }), []);
  /** Lleva a un mensaje. false si no está entre los que se ven. */
  const irA = useCallback((id: string): boolean => {
    const globo = document.getElementById(`mensaje-${id}`);
    globo?.scrollIntoView({ block: "center" });
    return !!globo;
  }, []);

  const desde = visto ? ids.lastIndexOf(visto) : -1;
  return { caja, alMover, alFinal, irA, lejos, nuevos: lejos && desde >= 0 ? ids.length - 1 - desde : 0 };
}
