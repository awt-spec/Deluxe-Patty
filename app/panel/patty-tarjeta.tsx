"use client";

import { useLayoutEffect, useRef } from "react";
import { IconoCasa, IconoCerrar } from "./iconos";
import { Miniatura } from "./miniatura";
import { BotonEnlace } from "./ui/piezas";
import "./patty.css";

/** El marco de lo que se abre dentro de la conversación (una herramienta, subir fotos al sitio): título, de qué casa y cerrar. */
export function MarcoTarjeta({
  titulo,
  detalle,
  alCerrar,
  noEraEso,
  children,
}: {
  titulo: string;
  detalle?: string | null;
  alCerrar?: () => void;
  /** Se abrió por lo que decía el mensaje: por si no era eso lo que se quería. */
  noEraEso?: { nombre: string; alTocar: () => void };
  children: React.ReactNode;
}) {
  const marco = useRef<HTMLElement>(null);
  const tocado = useRef<{ que: Element; renglon: Element | null } | null>(null);
  // Al pasar al siguiente paso se va (o se apaga) lo que se acaba de tocar, y el foco se perdería: sigue en su renglón o en la tarjeta.
  useLayoutEffect(() => {
    const antes = tocado.current;
    const foco = document.activeElement;
    if (!antes || (antes.que.isConnected && !antes.que.matches(":disabled")) || (foco !== document.body && foco !== antes.que)) return;
    tocado.current = null;
    const alLado = antes.renglon?.isConnected ? antes.renglon.querySelector<HTMLElement>("a[href], button:not(:disabled)") : null;
    (alLado ?? marco.current)?.focus({ preventScroll: true });
  });
  return (
    // Dentro de la conversación, que anuncia lo nuevo: lo que cambia aquí adentro (una lista que carga) no se lee solo.
    <section
      ref={marco}
      className="u-patty-tarjeta"
      aria-label={titulo}
      aria-live="off"
      tabIndex={-1}
      onFocus={(e) => {
        if (e.target !== e.currentTarget) tocado.current = { que: e.target, renglon: e.target.closest("li, figure") };
      }}
    >
      <header className="u-patty-tarjeta-cabeza">
        <span className="u-patty-tarjeta-titulos">
          <strong className="u-patty-tarjeta-titulo">{titulo}</strong>
          {detalle && <span className="u-patty-tarjeta-detalle">{detalle}</span>}
        </span>
        {alCerrar && (
          <button type="button" className="u-boton-icono" onClick={alCerrar} aria-label={`Cerrar ${titulo}`}>
            <IconoCerrar tamano={18} />
          </button>
        )}
      </header>
      <div className="u-patty-tarjeta-cuerpo">{children}</div>
      {noEraEso && (
        <button type="button" className="u-patty-tarjeta-otra" onClick={noEraEso.alTocar}>
          ¿No era esto? <span className="u-patty-tarjeta-otra-verbo">Pregúntale a {noEraEso.nombre}</span>
        </button>
      )}
    </section>
  );
}

/** Una casa en un renglón: su foto, el título y el código con la zona. */
export function RenglonCasa({ foto, titulo, detalle }: { foto: string | null; titulo: string; detalle: string }) {
  return (
    <>
      {foto ? (
        <Miniatura className="u-miniatura" src={foto} ancho={160} loading="lazy" />
      ) : (
        <span className="u-miniatura u-patty-sin-foto" aria-hidden>
          <IconoCasa tamano={20} />
        </span>
      )}
      <span className="u-fila-texto">
        <span className="u-fila-titulo">{titulo}</span>
        <span className="u-fila-detalle">{detalle}</span>
      </span>
    </>
  );
}

/** Una herramienta de las casas, sin ninguna todavía. */
export function SinCasas() {
  return (
    <div className="u-patty-sin-nada">
      <p className="u-suave">No tienes casas activas todavía.</p>
      <BotonEnlace href="/panel/propiedades/nueva" chico>
        Agregar una casa
      </BotonEnlace>
    </div>
  );
}
