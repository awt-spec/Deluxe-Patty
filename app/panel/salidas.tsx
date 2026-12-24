"use client";

import { usePathname } from "next/navigation";
import { listaDe, volverA } from "@/lib/panel/salidas";
import { Pagina } from "./ui/piezas";
import { useVolver } from "./ui/rastro";

/**
 * Una pantalla que no se pudo mostrar (no existe o falló): qué pasó y por dónde seguir. Se vuelve a donde se estaba, con sus
 * filtros, o al Inicio. Son enlaces de siempre, sin la navegación del panel: después de una falla cargan la página de cero.
 */
export function SinPantalla({ icono, titulo, children, accion, nota }: { icono: React.ReactNode; titulo: string; children: React.ReactNode; accion?: React.ReactNode; nota?: string }) {
  const { href, texto } = useVolver(listaDe(usePathname()));
  return (
    <Pagina>
      <section className="u-vacio" aria-labelledby="sin-pantalla">
        <span className="u-vacio-icono" aria-hidden>
          {icono}
        </span>
        <h1 id="sin-pantalla" className="u-cabecera-titulo">
          {titulo}
        </h1>
        <p className="u-vacio-texto">{children}</p>
        <div className="u-vacio-accion">
          {accion}
          <a href={href} className="u-boton" data-tipo={accion ? undefined : "primario"}>
            {volverA(texto)}
          </a>
          {href.split("?")[0] !== "/panel" && (
            <a href="/panel" className="u-boton" data-tipo="liso">
              Ir al Inicio
            </a>
          )}
        </div>
        {nota && <p className="u-suave u-chico">{nota}</p>}
      </section>
    </Pagina>
  );
}
