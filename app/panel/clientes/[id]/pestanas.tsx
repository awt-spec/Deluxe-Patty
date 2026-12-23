"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useFicha } from "./contexto";
import { leerVista, VISTAS, type Vista } from "./opciones";

// En la computadora la ficha se ve entera; en el teléfono, por pestañas. Cada parte es un `<details>`: la guía de Patty y los enlaces
// con ancla la abren como a cualquier plegado, y al abrirse se cambia de pestaña. Sin JavaScript se ve la de `?ver=`.

const TEL = "(max-width: 899px)";
const enTelefono = () => window.matchMedia(TEL).matches;
function alCambiarDeTamano(avisar: () => void) {
  const m = window.matchMedia(TEL);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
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

  const irA = useCallback(
    (ancla: string) => {
      const telefono = enTelefono();
      const destino = document.getElementById(ancla);
      if (ancla === "anotar" && telefono) return alAnotar();
      if (!destino) return;
      for (let d = destino.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      const suya = destino.closest<HTMLElement>("[data-tab]")?.dataset.tab;
      // Ya dibujada: si no, no hay a dónde bajar.
      if (telefono && suya) flushSync(() => cambiar(leerVista(suya)));
      destino.scrollIntoView({ block: "start" });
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

/** Todo lo de abajo de la cabecera. `data-ver` le dice al CSS qué pestaña va en el teléfono. */
export function Cuerpo({ children }: { children: React.ReactNode }) {
  const { ver } = useFicha();
  return (
    <div className="u-cliente-cuerpo" data-ver={ver}>
      {children}
    </div>
  );
}

export function Pestanas() {
  const { ver, cambiar } = useFicha();
  const inicio = useRef<HTMLSpanElement>(null);
  const barra = useRef<HTMLElement>(null);
  const tocar = (v: Vista) => {
    cambiar(v);
    // Si ya se había bajado, la pestaña nueva empieza desde su principio.
    if (inicio.current && barra.current && inicio.current.getBoundingClientRect().top < barra.current.getBoundingClientRect().top - 1) inicio.current.scrollIntoView({ block: "start" });
  };
  return (
    <>
      <span ref={inicio} className="u-cliente-pestanas-inicio u-solo-tel" />
      <nav ref={barra} className="u-pestanas u-cliente-pestanas u-solo-tel" aria-label="Partes de la ficha">
        {VISTAS.map((v) => (
          <a
            key={v.id}
            href={v.id === "resumen" ? "?" : `?ver=${v.id}`}
            className="u-pestana"
            aria-current={ver === v.id ? "page" : undefined}
            onClick={(e) => {
              e.preventDefault();
              tocar(v.id);
            }}
          >
            {v.nombre}
          </a>
        ))}
      </nav>
    </>
  );
}

/** Una parte de la ficha, en su pestaña. */
export function Seccion({ tab, className, children }: { tab: Vista; className: string; children: React.ReactNode }) {
  const { ver, tel, cambiar } = useFicha();
  return (
    <details
      className={`u-cliente-seccion ${className}`}
      data-tab={tab}
      open={!tel || ver === tab}
      onToggle={(e) => {
        // También avisan los plegados de adentro: solo cuenta el suyo.
        if (e.target === e.currentTarget && e.currentTarget.open && tel && ver !== tab) cambiar(tab);
      }}
    >
      <summary hidden />
      {children}
    </details>
  );
}
