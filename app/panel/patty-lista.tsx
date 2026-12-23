"use client";

import { MAX_CONVERSACIONES, cuandoFue, type Conversacion } from "@/lib/panel/patty-conversaciones";
import { IconoBorrar } from "./patty-iconos";

/** Las últimas conversaciones, para volver a una. Van en un panel aparte del chat o, en la pantalla grande, a su izquierda. */
export function ListaConversaciones({
  lista,
  actual,
  trabajando,
  alAbrir,
  alBorrar,
}: {
  lista: Conversacion[];
  actual: string | null;
  /** Dónde está contestando ahora. */
  trabajando: string | null;
  alAbrir: (id: string) => void;
  alBorrar: (id: string) => void;
}) {
  const ahora = new Date();
  return (
    <nav className="u-patty-lista" aria-label="Conversaciones">
      <div className="u-patty-lista-todas">
        {lista.length === 0 ? (
          <p className="u-patty-lista-nada">Aquí quedan tus conversaciones, para volver a ellas.</p>
        ) : (
          <ul className="u-patty-lista-lista">
            {lista.map((c) => (
              <li key={c.id} className="u-patty-lista-una" data-actual={c.id === actual ? "si" : undefined}>
                <button type="button" className="u-patty-lista-abrir" aria-current={c.id === actual ? "true" : undefined} onClick={() => alAbrir(c.id)}>
                  <span className="u-patty-lista-titulo">{c.titulo}</span>
                  <span className="u-patty-lista-cuando">{c.id === trabajando ? "Contestando…" : cuandoFue(c.cuando, ahora)}</span>
                </button>
                <button type="button" className="u-boton-icono" aria-label={`Borrar «${c.titulo}»`} title="Borrar" onClick={() => alBorrar(c.id)}>
                  <IconoBorrar tamano={17} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="u-patty-lista-pie">Se guardan las últimas {MAX_CONVERSACIONES}, solo en este navegador.</p>
    </nav>
  );
}
