import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { leerVista, type Vista } from "./opciones";

// En la computadora la ficha se ve entera; en el teléfono, por pestañas. Aquí, cuál se ve y cómo se llega a una parte desde un enlace.

const TEL = "(max-width: 899px)";
/** Pegado al borde de abajo se pierde; en el teléfono, además, lo tapan las acciones y la barra de navegación. */
const ABAJO = { pc: 60, tel: 150 };
const enTelefono = () => window.matchMedia(TEL).matches;
function alCambiarDeTamano(avisar: () => void) {
  const m = window.matchMedia(TEL);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}

/** Lo que está en juego y cómo cerró nunca salen a la vez: el enlace a uno lleva al que haya. */
const OTRO_LUGAR: Record<string, string> = { juego: "cierre", cierre: "juego", "fc-notas": "notas" };

/**
 * El foco llega con la pantalla: si no, con teclado se queda en el botón que la movió y hay que recorrerlo todo. Va al primer campo de lo
 * que se abrió o, si no hay, a su título. En el teléfono siempre al título: en el campo saldría el teclado encima de los días.
 */
function enfocar(destino: HTMLElement, telefono: boolean) {
  // El de afuera no sirve: cada pestaña de la ficha también es un `<details>`.
  const abierto = destino.matches("details") ? destino : destino.querySelector("details[open]");
  const campo = telefono ? null : abierto?.querySelector<HTMLElement>("input:not([type='hidden'])");
  const lugar = campo ?? destino.querySelector<HTMLElement>("h2, summary") ?? destino;
  if (lugar.tabIndex < 0) lugar.tabIndex = -1;
  lugar.focus({ preventScroll: true });
}

/** Cuál pestaña se ve y cómo se llega a una parte (`#busca`, `#historia`…). `alAnotar`: en el teléfono se anota en una hoja aparte. */
export function usePestanas(inicial: Vista, alAnotar: () => void) {
  const [ver, setVer] = useState(inicial);
  const tel = useSyncExternalStore(alCambiarDeTamano, enTelefono, () => false);

  const cambiar = useCallback((v: Vista) => {
    setVer(v);
    const u = new URL(window.location.href);
    if (v === "resumen") u.searchParams.delete("ver");
    else u.searchParams.set("ver", v);
    // Sin el ancla: el mismo enlace vuelve a servir si se toca otra vez.
    u.hash = "";
    window.history.replaceState(null, "", u);
  }, []);

  const llevar = useCallback(
    (ancla: string, pedido: boolean) => {
      const telefono = enTelefono();
      if (ancla === "anotar" && telefono) return alAnotar();
      const destino = document.getElementById(ancla) ?? document.getElementById(OTRO_LUGAR[ancla] ?? "");
      if (!destino) return;
      for (let d = destino.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      // «Recordármelo» es para poner uno: sale ya abierto.
      const poner = pedido && ancla === "recordatorio" ? destino.querySelector("details") : null;
      if (poner) poner.open = true;
      const suya = destino.closest<HTMLElement>("[data-tab]")?.dataset.tab;
      // Ya dibujada: si no, no hay a dónde bajar.
      if (telefono && suya) flushSync(() => cambiar(leerVista(suya)));
      // Si ya se ve entera, la pantalla no se mueve.
      const { top, bottom } = destino.getBoundingClientRect();
      if (top < parseFloat(getComputedStyle(destino).scrollMarginTop) || bottom > window.innerHeight - (telefono ? ABAJO.tel : ABAJO.pc)) destino.scrollIntoView({ block: "start" });
      if (ancla === "anotar") destino.querySelector("textarea")?.focus({ preventScroll: true });
      else if (pedido) enfocar(destino, telefono);
    },
    [cambiar, alAnotar],
  );
  /** Desde un botón de esta misma ficha. Con un enlace (`#busca`) se llega igual, pero el foco no se mueve. */
  const irA = useCallback((ancla: string) => llevar(ancla, true), [llevar]);

  useEffect(() => {
    const atender = () => {
      const ancla = window.location.hash.slice(1);
      if (!ancla) return;
      llevar(ancla, false);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    };
    const alLlegar = requestAnimationFrame(atender);
    window.addEventListener("hashchange", atender);
    return () => {
      cancelAnimationFrame(alLlegar);
      window.removeEventListener("hashchange", atender);
    };
  }, [llevar]);

  return { ver, tel, cambiar, irA };
}
