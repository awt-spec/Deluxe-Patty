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

function Burbuja({ clave, className, suave }: { clave: ClaveSeccion | "avisos"; className: string; suave?: string }) {
  const c = useContadores()?.[clave];
  if (!c) return null;
  return (
    <span className={`${className}${suave && !c.urgente ? ` ${suave}` : ""}`} aria-label={c.dice} role="img">
      {c.n > 99 ? "99+" : c.n}
    </span>
  );
}

/** El número de una sección; nada mientras no se sepa o si es cero. `suave`: clase para los que solo informan. */
export function Contador(props: { clave: ClaveSeccion | "avisos"; className: string; suave?: string }) {
  return (
    <Suspense fallback={null}>
      <Burbuja {...props} />
    </Suspense>
  );
}
