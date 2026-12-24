"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { almacenSesion, leerAlmacen } from "@/lib/panel/almacen";

// La pantalla no pierde su lugar: ni al guardar algo ni al volver a una lista larga.

const CLAVE = "panel-lugares";
const CUANTOS = 40;
/** Por dónde iba cada pantalla de esta pestaña: su dirección y hasta dónde se había bajado. La última que se movió, al final. */
let lugares = new Map<string, number>();
/** A dónde se está volviendo, y su lugar. */
let vuelta: { a: string; top: number } | null = null;
/** La pantalla a la que se retrocedió: si no se sabe por dónde iba, decide el navegador. */
let atras = "";
/** El último «Atrás» que se atendió. */
let atendido: Event | null = null;

const esLugar = (x: unknown): x is [string, number] => Array.isArray(x) && typeof x[0] === "string" && Number.isFinite(x[1]);

const direccion = ({ pathname, search }: { pathname: string; search: string }) => pathname + search;

/** Se vuelve a esa pantalla: se abre por donde iba, y no desde arriba. */
export function seVuelve(href: string) {
  const a = direccion(new URL(href, window.location.href));
  const top = lugares.get(a);
  vuelta = top === undefined ? null : { a, top };
}

function alRetroceder(e: Event) {
  if (e === atendido) return;
  atendido = e;
  seVuelve(window.location.href);
  atras = direccion(window.location);
}

/** Si la página se cargó entera (se recargó, o «Atrás» vuelve a otra carga), los lugares quedaron guardados en la pestaña. */
function recordar() {
  const guardados = leerAlmacen(almacenSesion(), CLAVE, (x) => (Array.isArray(x) && x.every(esLugar) ? x : null));
  if (!guardados) return;
  lugares = new Map(guardados);
  const [carga] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  if (carga?.type === "back_forward" || carga?.type === "reload") seVuelve(window.location.href);
}

function guardar() {
  try {
    almacenSesion()?.setItem(CLAVE, JSON.stringify([...lugares].slice(-CUANTOS)));
  } catch {
    // Sin almacén: al recargar se empieza desde arriba.
  }
}

/** Hasta aquí, Next cree que el principio de la pantalla se ve; lo tapa la barra de arriba. */
const CASI_ARRIBA = 130;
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
  // Lo que aparezca mientras tanto (una tarjeta que se dibuja un instante después) no corre la página.
  document.documentElement.style.overflowAnchor = "none";
  const soltar = () => {
    cancelAnimationFrame(cuadro);
    document.documentElement.style.overflowAnchor = "";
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
      const aqui = direccion(window.location);
      lugares.delete(aqui);
      lugares.set(aqui, window.scrollY);
    };
    window.addEventListener("scroll", anotar, { passive: true });
    window.addEventListener("popstate", alRetroceder);
    window.addEventListener("pagehide", guardar);
    return () => {
      window.removeEventListener("scroll", anotar);
      window.removeEventListener("popstate", alRetroceder);
      window.removeEventListener("pagehide", guardar);
    };
  }, []);

  useLayoutEffect(() => {
    const { href } = window.location;
    const previa = antes.current;
    antes.current = { vez, href };
    if (!previa || previa.vez === vez || previa.href !== href) return;
    if (window.scrollY === 0 && lugar.current > 0) window.scrollTo({ top: lugar.current, behavior: "instant" });
  }, [vez, ruta, busqueda]);

  const pantalla = useRef<string | null>(null);
  useLayoutEffect(() => {
    const previa = pantalla.current;
    pantalla.current = ruta;
    if (previa === null) recordar();
    // Next atiende «Atrás» primero y puede dibujar la pantalla ahí mismo, antes de que le toque a `alRetroceder`.
    if (window.event?.type === "popstate") alRetroceder(window.event);
    const aqui = direccion(window.location);
    const [v, retrocede] = [vuelta, atras === aqui];
    vuelta = null;
    atras = "";
    // Con un ancla («#historia») manda ella.
    if (window.location.hash) return;
    if (v?.a === aqui) return bajarA(v.top);
    // Una pantalla nueva empieza por su título.
    if (previa !== null && previa !== ruta && !retrocede && window.scrollY > 0 && window.scrollY < CASI_ARRIBA) window.scrollTo({ top: 0, behavior: "instant" });
  }, [ruta, busqueda]);

  return null;
}
