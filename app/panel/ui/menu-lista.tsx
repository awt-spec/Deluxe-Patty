"use client";

import { useLayoutEffect, useRef } from "react";
import { LugarDelAviso } from "./aviso-flotante";

// El «⋯» de cada renglón de una lista. Es una sola ventana para toda la lista: se pone junto al botón que se tocó (arriba si abajo no cabe)
// y en el teléfono sube desde abajo. Se recorre con las flechas y se cierra con Escape, al tocar fuera o si su botón sale de la vista.
// Adentro van `OpcionMenu` (ui/menu.tsx); un botón con `data-sigue` abre otra página del menú y no lo cierra.

export function MenuDeLista({
  boton,
  pagina,
  etiqueta,
  quien,
  detalle,
  alCerrar,
  children,
}: {
  /** El que se tocó. null: cerrado. */
  boton: HTMLElement | null;
  /** Si tiene varias: al pasar de una a otra el foco va a su primera opción, porque la que se tocó ya no está. */
  pagina?: string;
  etiqueta?: string;
  /** De qué renglón es. Solo se ve en el teléfono, donde el menú lo tapa. */
  quien?: string;
  detalle?: React.ReactNode;
  alCerrar: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!boton) {
      if (d.open) d.close();
      return;
    }
    const seguia = d.open;
    if (!seguia) d.showModal();
    colocar(d, boton);
    if (seguia) d.querySelector<HTMLElement>(".u-menu-opcion")?.focus();
    // La página puede venir deslizándose todavía cuando se toca el botón: el menú se va con él en vez de cerrarse solo.
    const seguir = (e: Event) => {
      if (e.target instanceof Node && !d.contains(e.target) && !colocar(d, boton)) alCerrar();
    };
    document.addEventListener("scroll", seguir, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", seguir, { capture: true });
  }, [boton, pagina, alCerrar]);

  const flechas = (e: React.KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const opciones = [...(ref.current?.querySelectorAll<HTMLElement>(".u-menu-opcion:not(:disabled)") ?? [])];
    const i = opciones.indexOf(document.activeElement as HTMLElement);
    const va = e.key === "Home" ? 0 : e.key === "End" ? opciones.length - 1 : e.key === "ArrowDown" ? (i + 1) % opciones.length : (i - 1 + opciones.length) % opciones.length;
    e.preventDefault();
    opciones[va]?.focus();
  };

  return (
    <dialog
      ref={ref}
      className="u-menu-lista"
      aria-label={etiqueta}
      onClose={(e) => e.target === ref.current && alCerrar()}
      onKeyDown={flechas}
      onClick={(e) => {
        // Tocar fuera, o cualquier opción que ya hace lo suyo.
        if (e.target === ref.current || (e.target as HTMLElement).closest("a, button:not([data-sigue])")) alCerrar();
      }}
    >
      {boton && (
        <div className="u-menu-lista-caja">
          {quien && (
            <p className="u-menu-lista-quien u-solo-tel">
              <strong>{quien}</strong>
              {detalle && <span className="u-suave">{detalle}</span>}
            </p>
          )}
          {children}
        </div>
      )}
      <LugarDelAviso />
    </dialog>
  );
}

/** Debajo del botón y pegado a su derecha; si no cabe, arriba. En el teléfono manda el CSS. Dice si el botón sigue a la vista. */
function colocar(d: HTMLDialogElement, boton: HTMLElement): boolean {
  if (window.matchMedia("(max-width: 899px)").matches) {
    d.style.removeProperty("left");
    d.style.removeProperty("top");
    return true;
  }
  const b = boton.getBoundingClientRect();
  if (!boton.isConnected || b.bottom < 0 || b.top > window.innerHeight) return false;
  const { width, height } = d.getBoundingClientRect();
  const margen = 8;
  const abajo = b.bottom + 6;
  const arriba = b.top - 6 - height;
  const y = abajo + height <= window.innerHeight - margen ? abajo : arriba >= margen ? arriba : window.innerHeight - margen - height;
  d.style.left = `${Math.max(margen, Math.min(b.right - width, window.innerWidth - margen - width))}px`;
  d.style.top = `${Math.max(margen, y)}px`;
  return true;
}
