"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { dondeMasEsta, type OtraPestana } from "@/lib/panel/agenda-otras";
import { Enlace } from "../../ui/piezas";

// Lo escrito en el buscador y la zona elegida solo están en la dirección (la tabla los anota ahí, sin volver a pedir la pantalla): al
// cambiar de pestaña o de casa se llevan, para no perderlos.

const DE_LA_TABLA = ["q", "zona"];

function conLoPuesto(href: string): string {
  const u = new URL(href, window.location.origin);
  const actual = new URLSearchParams(window.location.search);
  for (const clave of DE_LA_TABLA) if (actual.get(clave)) u.searchParams.set(clave, actual.get(clave)!);
  return `${u.pathname}${u.search}`;
}

/** Envuelve enlaces a la misma lista. */
export function ConLoPuesto({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <div
      onClickCapture={(e) => {
        const enlace = (e.target as HTMLElement).closest("a");
        // Abrir en otra pestaña sigue siendo cosa del navegador.
        if (!enlace || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        router.push(conLoPuesto(enlace.href), { scroll: false });
      }}
    >
      {children}
    </div>
  );
}

/** Lo escrito puede estar en otra pestaña: sin decirlo, «Ninguna visita coincide» se lee como que con esa persona no hay visitas. */
export function EnOtrasPestanas({ otras }: { otras: OtraPestana[] }) {
  const puesto = useSearchParams();
  const hay = dondeMasEsta(otras, puesto.get("q") ?? "", puesto.get("zona"));
  return (
    <div role="status">
      {hay.length > 0 && (
        <div className="u-agenda-antes">
          <span>En otras pestañas:</span>
          <ConLoPuesto>
            {hay.map((o) => (
              <Enlace key={o.href} href={o.href}>
                {o.nombre} ({o.cuantas})
              </Enlace>
            ))}
          </ConLoPuesto>
        </div>
      )}
    </div>
  );
}

export function ElegirCasa({ casas, actual }: { casas: { id: string; codigo: string; titulo: string }[]; actual: string | null }) {
  const router = useRouter();
  const [ocupado, empezar] = useTransition();
  return (
    <select
      className="u-entrada u-tabla-filtro u-agenda-casas"
      aria-label="Las visitas de una casa"
      data-puesto={actual ? "si" : undefined}
      aria-busy={ocupado}
      value={actual ?? ""}
      onChange={(e) => {
        const u = new URL(window.location.href);
        if (e.target.value) u.searchParams.set("casa", e.target.value);
        else u.searchParams.delete("casa");
        empezar(() => router.push(`${u.pathname}${u.search}`, { scroll: false }));
      }}
    >
      <option value="">Todas las casas</option>
      {casas.map((c) => (
        <option key={c.id} value={c.id}>
          {c.titulo} ({c.codigo})
        </option>
      ))}
    </select>
  );
}
