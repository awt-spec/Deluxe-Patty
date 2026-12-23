"use client";

import { useRef } from "react";
import { useFicha } from "./contexto";
import { VISTAS, type Vista } from "./opciones";

/** Todo lo de abajo de la cabecera. `data-ver` le dice al CSS qué pestaña va en el teléfono: sin JavaScript, la de `?ver=`. */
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

/**
 * Una parte de la ficha, en su pestaña. Es un `<details>`: la guía de Patty y los enlaces con ancla la abren como a cualquier plegado, y al
 * abrirse se cambia de pestaña.
 */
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
      <summary hidden className="u-oculto" />
      <div className="u-cliente-tarjetas">{children}</div>
    </details>
  );
}
