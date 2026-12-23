"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { listaPedida } from "@/lib/panel/duenos-lista";

// Lo que se mira vive en la dirección, para volver con «Atrás» y encontrarlo igual: `?etapa=` la parte de la lista, `?vista=tablero`
// y `#dueno-<id>` la ficha abierta. Los filtros de la tabla los anota ella misma. Nada de esto le pregunta al servidor.

const DUENO = /^#dueno-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;
const hayFicha = () => DUENO.test(window.location.hash);

const oyentes = new Set<() => void>();
const avisarCambio = () => oyentes.forEach((f) => f());

function suscribir(alCambiar: () => void) {
  // Abrir un dueño desde el buscador del panel estando ya aquí cambia la dirección sin avisar; donde el navegador no lo cuenta, se mira.
  const navegacion = (window as Window & { navigation?: EventTarget }).navigation;
  const reloj = navegacion ? undefined : setInterval(alCambiar, 500);
  oyentes.add(alCambiar);
  navegacion?.addEventListener("currententrychange", alCambiar);
  window.addEventListener("popstate", alCambiar);
  window.addEventListener("hashchange", alCambiar);
  return () => {
    clearInterval(reloj);
    oyentes.delete(alCambiar);
    navegacion?.removeEventListener("currententrychange", alCambiar);
    window.removeEventListener("popstate", alCambiar);
    window.removeEventListener("hashchange", alCambiar);
  };
}

export function useDireccion() {
  const pedido = useSearchParams();
  const hash = useSyncExternalStore(
    suscribir,
    () => window.location.hash,
    () => "",
  );
  const abierta = hash.match(DUENO)?.[1]?.toLowerCase() ?? null;
  // Cuenta las veces que cambian los filtros de la dirección por fuera de la tabla: ella solo los lee al empezar.
  const [vuelta, setVuelta] = useState(0);
  /** Los filtros con los que se abrió la ficha: al cerrarla con «Atrás» son los mismos y la lista queda como estaba, con su foco. */
  const alAbrir = useRef<string | null>(null);
  const cerrando = useRef(false);
  const laAbrioAqui = useRef(false);
  useEffect(() => {
    if (abierta === null) cerrando.current = false;
  }, [abierta]);

  useEffect(() => {
    const alVolver = () => {
      const { search } = window.location;
      if (hayFicha()) {
        alAbrir.current = search;
        return;
      }
      if (alAbrir.current !== search) setVuelta((n) => n + 1);
      alAbrir.current = null;
    };
    // Un enlace «#dueno-…» que se abre estando ya aquí no pasa por Next: si no se entera, al primer cambio repone la dirección de antes y
    // la ficha se cierra sola.
    const alAbrirEnlace = () => {
      if (!window.history.state) window.history.replaceState(null, "", window.location.href);
    };
    window.addEventListener("popstate", alVolver);
    window.addEventListener("hashchange", alAbrirEnlace);
    return () => {
      window.removeEventListener("popstate", alVolver);
      window.removeEventListener("hashchange", alAbrirEnlace);
    };
  }, []);

  const abrir = useCallback((id: string) => {
    if (hayFicha()) window.history.replaceState(null, "", `#dueno-${id}`);
    else {
      laAbrioAqui.current = true;
      alAbrir.current = window.location.search;
      window.history.pushState(null, "", `#dueno-${id}`);
    }
    avisarCambio();
  }, []);

  /** Si la ficha se abrió aquí, cerrar es volver atrás; si se llegó con el enlace, solo se quita de la dirección. */
  const cerrar = useCallback(() => {
    if (!hayFicha() || cerrando.current) return;
    if (laAbrioAqui.current) {
      cerrando.current = true;
      laAbrioAqui.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      avisarCambio();
    }
  }, []);

  /** Cambia lo que se mira. `desdeCero`: sin los filtros que haya puestos (las cifras y los enlaces abren su lista exacta). */
  const mirar = useCallback((cambios: Record<string, string | null>, desdeCero = false) => {
    const u = new URL(window.location.href);
    u.hash = "";
    if (desdeCero) u.search = "";
    for (const [k, v] of Object.entries(cambios)) {
      if (v) u.searchParams.set(k, v);
      else u.searchParams.delete(k);
    }
    if (u.href !== window.location.href) window.history.pushState(null, "", u);
    if (desdeCero) setVuelta((n) => n + 1);
  }, []);

  return { lista: listaPedida(pedido.get("etapa")), tablero: pedido.get("vista") === "tablero", abierta, vuelta, abrir, cerrar, mirar };
}
