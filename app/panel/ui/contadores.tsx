"use client";

import { createContext, Suspense, use, useContext } from "react";
import type { ClaveSeccion, Contadores } from "@/lib/panel/secciones";

// Los números del menú, de la barra del teléfono, de la campana y de la asistente flotante. El marco los pide sin esperarlos
// (la promesa viaja al navegador): la pantalla sale de una vez y los números llegan cuando están.

const Contexto = createContext<Promise<Contadores | null> | null>(null);

export function ProveedorContadores({ promesa, children }: { promesa: Promise<Contadores | null>; children: React.ReactNode }) {
  return <Contexto value={promesa}>{children}</Contexto>;
}

/** Dentro de un `<Suspense>`: espera los números. null si no se pudieron leer (no se inventa un cero). */
export function useContadores(): Contadores | null {
  const promesa = useContext(Contexto);
  return promesa ? use(promesa) : null;
}

/** Cambia cada vez que el servidor vuelve a dibujar el marco con números nuevos: quien lee lo suyo aparte lo pide otra vez ahí. */
export const useVezDeLosNumeros = () => useContext(Contexto);

type Props = {
  clave: ClaveSeccion | "avisos";
  className: string;
  /** Clase para los que solo informan. */
  suave?: string;
  /** En la computadora, con sus palabras: «8 clientes te esperan». */
  conPalabras?: boolean;
};

function Burbuja({ clave, className, suave, conPalabras }: Props) {
  const c = useContadores()?.[clave];
  if (!c) return null;
  const n = c.n > 99 ? "99+" : c.n;
  return (
    <span className={`${className}${suave && !c.urgente ? ` ${suave}` : ""}`} aria-label={c.dice} role="img">
      {conPalabras ? (
        <>
          <span className="u-solo-pc">{c.dice}</span>
          <span className="u-solo-tel">{n}</span>
        </>
      ) : (
        n
      )}
    </span>
  );
}

/** Cuánto hay para hoy, dicho con palabras: «20 cosas por hacer hoy» o «Estás al día». Nada si no se pudo leer. */
function Dicho() {
  const c = useContadores();
  return c && (c.avisos?.dice ?? "Estás al día");
}
export const ResumenDeHoy = () => (
  <Suspense fallback={" "}>
    <Dicho />
  </Suspense>
);

/** El número de una sección; nada mientras no se sepa o si es cero. */
export function Contador(props: Props) {
  return (
    <Suspense fallback={null}>
      <Burbuja {...props} />
    </Suspense>
  );
}
