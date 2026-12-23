import type { CSSProperties } from "react";
import type { MarcaEntrada } from "@/lib/panel/marca";
import "@/app/panel/ui/ui.css";
import "./entrar.css";

/**
 * Marco de las pantallas de entrada (entrar y "Todavía no tienes acceso"): la marca del corredor a un lado (arriba en el
 * teléfono), con su logo y sus colores, y el contenido con las piezas del panel. Sin marca se ve neutro.
 */
export function PantallaEntrada({ marca, children }: { marca: MarcaEntrada | null; children: React.ReactNode }) {
  const c = marca?.colores;
  // El fondo es el del archivo del logo, si difiere del color de la marca: así no se le ve el borde.
  const estilo = c ? ({ "--entrar-fondo": marca?.fondoLogo ?? c.profundo, "--entrar-tinta": c.principal } as CSSProperties) : undefined;
  return (
    <div className="marco tema u-entrar" style={estilo}>
      <header className="u-entrar-marca">
        {marca?.logo ? (
          // El logo oficial va tal cual: no se recorta ni se recrea.
          // eslint-disable-next-line @next/next/no-img-element -- lo sirve /marca/<slug>/logo, ya a su tamaño.
          <img src={marca.logo} alt={marca.nombre} width={240} height={240} className="u-entrar-logo" />
        ) : (
          <p className="u-entrar-nombre">{marca?.nombre ?? "Tu asistente"}</p>
        )}
        {marca?.eslogan && <p className="u-entrar-eslogan">{marca.eslogan}</p>}
      </header>
      <main className="u-entrar-lado">
        <div className="u-entrar-caja">{children}</div>
        <a href="/privacidad" className="u-enlace u-entrar-pie">
          Política de privacidad
        </a>
      </main>
    </div>
  );
}
