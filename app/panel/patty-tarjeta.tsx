"use client";

import { IconoCasa, IconoCerrar } from "./iconos";
import { Miniatura } from "./miniatura";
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
  return (
    // Dentro de la conversación, que anuncia lo nuevo: lo que cambia aquí adentro (una lista que carga) no se lee solo.
    <section className="u-patty-tarjeta" aria-label={titulo} aria-live="off">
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
