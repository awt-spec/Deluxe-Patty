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

  const irA = useCallback(
    (ancla: string) => {
      const telefono = enTelefono();
      if (ancla === "anotar" && telefono) return alAnotar();
      const destino = document.getElementById(ancla) ?? document.getElementById(OTRO_LUGAR[ancla] ?? "");
      if (!destino) return;
      for (let d = destino.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      const suya = destino.closest<HTMLElement>("[data-tab]")?.dataset.tab;
      // Ya dibujada: si no, no hay a dónde bajar.
      if (telefono && suya) flushSync(() => cambiar(leerVista(suya)));
      // Si ya se ve entera, la pantalla no se mueve.
      const { top, bottom } = destino.getBoundingClientRect();
      if (top < parseFloat(getComputedStyle(destino).scrollMarginTop) || bottom > window.innerHeight - (telefono ? ABAJO.tel : ABAJO.pc)) destino.scrollIntoView({ block: "start" });
      if (ancla === "anotar") destino.querySelector("textarea")?.focus({ preventScroll: true });
    },
    [cambiar, alAnotar],
  );

  useEffect(() => {
    const atender = () => {
      const ancla = window.location.hash.slice(1);
      if (!ancla) return;
      irA(ancla);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    };
    const alLlegar = requestAnimationFrame(atender);
    window.addEventListener("hashchange", atender);
    return () => {
      cancelAnimationFrame(alLlegar);
      window.removeEventListener("hashchange", atender);
    };
  }, [irA]);

  return { ver, tel, cambiar, irA };
}
