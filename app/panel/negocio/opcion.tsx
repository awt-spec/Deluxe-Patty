"use client";

import { useLinkStatus } from "next/link";

/** El nombre de una opción de arriba. Al tocarla queda elegida de una vez, aunque sus números tarden un momento: el CSS mira `data-ya`. */
export function Opcion({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return (
    <span className="u-resultados-opcion" data-ya={pending ? "si" : undefined}>
      {children}
    </span>
  );
}
