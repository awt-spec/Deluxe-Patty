"use client";

import { Numero } from "../../ui/piezas";
import { useFicha } from "./contexto";
import { VISTAS, type Vista } from "./opciones";
import { INICIO } from "./usar-pestanas";

/** Cómo va · Datos · Fotos · Promoción. En el teléfono se quedan arriba al bajar. Al tocarlas no se carga nada (usar-pestanas.ts). */
export function Pestanas() {
  const { f, ver } = useFicha();
  return (
    <>
      <span id={INICIO} className="u-casa-pestanas-inicio" />
      <nav className="u-pestanas u-casa-pestanas" aria-label="Partes de la ficha">
        {VISTAS.map((v) => (
          <a key={v.id} href={`?ver=${v.id}`} className="u-pestana" aria-current={ver === v.id ? "page" : undefined}>
            {v.id === "va" && f.cerrada ? "Cómo fue" : v.nombre}
            {v.id === "fotos" && f.fotos.length > 0 && <Numero>{f.fotos.length}</Numero>}
          </a>
        ))}
      </nav>
    </>
  );
}

/**
 * Lo de una pestaña. Las cuatro se dibujan siempre y es un `<details>`: la guía de Patty y los enlaces con ancla la abren como a cualquier
 * plegado, y al abrirse se cambia de pestaña.
 */
export function Seccion({ tab, children }: { tab: Vista; children: React.ReactNode }) {
  const { ver, cambiar } = useFicha();
  return (
    <details
      id={tab}
      className="u-casa-seccion"
      data-tab={tab}
      open={ver === tab}
      onToggle={(e) => {
        // También avisan los plegados de adentro: solo cuenta el suyo.
        if (e.target === e.currentTarget && e.currentTarget.open && ver !== tab) cambiar(tab);
      }}
    >
      <summary hidden className="u-oculto" />
      <div className="u-casa-tarjetas">{children}</div>
    </details>
  );
}
