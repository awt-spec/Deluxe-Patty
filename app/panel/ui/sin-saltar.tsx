"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

// La pantalla no pierde su lugar: ni al guardar algo ni al volver a una lista larga.

/** Por dónde iba cada pantalla de esta pestaña: su dirección y hasta dónde se había bajado. */
const lugares = new Map<string, number>();
/** A dónde se está volviendo, y su lugar. */
let vuelta: { a: string; top: number } | null = null;

const direccion = ({ pathname, search }: { pathname: string; search: string }) => pathname + search;

/** Se vuelve a esa pantalla: se abre por donde iba, y no desde arriba. */
export function seVuelve(href: string) {
  const a = direccion(new URL(href, window.location.href));
  const top = lugares.get(a);
  vuelta = top === undefined ? null : { a, top };
}

const TOCAR = ["wheel", "touchstart", "pointerdown", "keydown"];
const DIBUJADA_MS = 400;
const ESPERA_MS = 10_000;

/**
 * Baja hasta ahí. El navegador también lo intenta, pero una sola vez: si la lista se está pidiendo de nuevo (se acaba de guardar algo),
 * todavía no hay a dónde bajar y se queda arriba. Se deja apenas la persona toca algo.
 */
function bajarA(top: number): () => void {
  const empezo = performance.now();
  let dibujada = 0;
  let cuadro = 0;
  const soltar = () => {
    cancelAnimationFrame(cuadro);
    for (const e of TOCAR) window.removeEventListener(e, soltar);
  };
  const ir = () => {
    const ahora = performance.now();
    if (!document.querySelector(".u-hueso")) {
      dibujada ||= ahora;
      if (Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: "instant" });
    }
    if ((dibujada && ahora - dibujada > DIBUJADA_MS) || ahora - empezo > ESPERA_MS) soltar();
    else cuadro = requestAnimationFrame(ir);
  };
  for (const e of TOCAR) window.addEventListener(e, soltar, { passive: true });
  ir();
  return soltar;
}

/**
 * Va una vez, en el marco. `vez`: algo que el servidor arma de nuevo cada vez que vuelve a dibujarlo. Al guardar, Next sube la página al
 * principio si antes la dirección cambió aquí mismo (un filtro, una pestaña, el aviso que se quita): se vuelve a su lugar antes de que se
 * vea. Si la dirección cambió (se fue a otra pantalla), no se toca.
 */
export function SinSaltar({ vez }: { vez: unknown }) {
  const ruta = usePathname();
  const busqueda = useSearchParams();
  const lugar = useRef(0);
  const antes = useRef<{ vez: unknown; href: string } | null>(null);

  useEffect(() => {
    const anotar = () => {
      lugar.current = window.scrollY;
      lugares.set(direccion(window.location), window.scrollY);
    };
    const alVolver = () => seVuelve(window.location.href);
    anotar();
    window.addEventListener("scroll", anotar, { passive: true });
    window.addEventListener("popstate", alVolver);
    return () => {
      window.removeEventListener("scroll", anotar);
      window.removeEventListener("popstate", alVolver);
    };
  }, []);

  useLayoutEffect(() => {
    const { href } = window.location;
    const previa = antes.current;
    antes.current = { vez, href };
    if (!previa || previa.vez === vez || previa.href !== href) return;
    if (window.scrollY === 0 && lugar.current > 0) window.scrollTo({ top: lugar.current, behavior: "instant" });
  }, [vez, ruta, busqueda]);

  // Va después del anterior: ya se sabe en qué pantalla se está. Con un ancla («#historia») manda ella.
  useLayoutEffect(() => {
    const v = vuelta;
    vuelta = null;
    if (v && v.a === direccion(window.location) && !window.location.hash) return bajarA(v.top);
  }, [ruta, busqueda]);

  return null;
}
