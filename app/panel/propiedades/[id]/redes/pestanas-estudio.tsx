"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { IconoDocumento, IconoPantalla } from "@/app/panel/iconos";
import { IconoImagen, IconoVideo } from "@/app/panel/redes/iconos";
import type { Pestana } from "./tipos";

// Las partes del estudio: Imagen, Video, Texto y la guía para subirlo. Son enlaces (?ver=), así "Atrás" vuelve a la anterior;
// entre las tres primeras se pasa sin pedirle nada al servidor, y lo que se llevaba armado sigue ahí.

const PARTES: { id: Pestana; nombre: string; Icono: typeof IconoImagen }[] = [
  { id: "imagen", nombre: "Imagen", Icono: IconoImagen },
  { id: "video", nombre: "Video", Icono: IconoVideo },
  { id: "texto", nombre: "Texto", Icono: IconoDocumento },
];

export const pestanaDe = (ver: string | null): Pestana => PARTES.find((p) => p.id === ver)?.id ?? "imagen";

export function irA(pestana: Pestana) {
  const u = new URL(window.location.href);
  u.searchParams.set("ver", pestana);
  window.history.pushState(null, "", u);
}

export function PestanasEstudio({ casaId, subir = false }: { casaId: string; subir?: boolean }) {
  const actual = pestanaDe(useSearchParams().get("ver"));
  const base = `/panel/propiedades/${casaId}/redes`;
  return (
    // `data-desliza` lo pone app/panel/tiras.tsx por fuera de React, a veces antes de que esta parte termine de cargar.
    <nav className="u-pestanas tira-desliza" aria-label="Material de la casa" suppressHydrationWarning>
      {PARTES.map((p) => (
        <Link
          key={p.id}
          href={`${base}?ver=${p.id}`}
          className="u-pestana"
          aria-current={!subir && p.id === actual ? "page" : undefined}
          data-patty={`redes-pestana-${p.id}`}
          prefetch={false}
          scroll={false}
          onClick={(e) => {
            // Con Ctrl, Mayús o el botón del medio se abre aparte, como cualquier enlace.
            if (subir || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            if (p.id !== actual) irA(p.id);
          }}
        >
          <p.Icono tamano={17} />
          {p.nombre}
        </Link>
      ))}
      <Link href={`${base}/subir`} className="u-pestana" aria-current={subir ? "page" : undefined} data-patty="redes-pestana-subir">
        <IconoPantalla tamano={17} />
        Cómo subirlo
      </Link>
    </nav>
  );
}
