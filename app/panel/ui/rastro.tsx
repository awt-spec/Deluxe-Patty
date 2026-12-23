"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { destinoDeVolver, sumarAlRastro, ultimaVista } from "@/lib/panel/secciones";
import { IconoAtras } from "../iconos";

// Por dónde ha pasado el corredor en esta pestaña, para que "‹ Volver" lleve a donde estaba (con sus filtros) y no siempre al
// mismo lugar. Solo direcciones del panel, en `sessionStorage`; sin almacén, se vuelve a la pantalla de siempre.

const CLAVE = "panel-rastro";

function leer(): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^\/panel(?=[/?#]|$)/.test(x)) : [];
  } catch {
    return [];
  }
}

/** Anota cada pantalla. Va una vez, en el marco (dentro de un `<Suspense>` por `useSearchParams`). */
export function Rastro() {
  const ruta = usePathname();
  const busqueda = useSearchParams().toString();
  useEffect(() => {
    try {
      // El aviso ("Listo, guardado") y el código de envío son de una sola vez: no se vuelven a mostrar al regresar.
      const q = new URLSearchParams(busqueda);
      for (const k of ["aviso", "ok", "envio"]) q.delete(k);
      sessionStorage.setItem(CLAVE, JSON.stringify(sumarAlRastro(leer(), q.size ? `${ruta}?${q}` : ruta)));
      window.dispatchEvent(new Event("panel-rastro"));
    } catch {
      // Sin almacén (navegación privada): volver usa su destino de siempre.
    }
  }, [ruta, busqueda]);
  return null;
}

/** A dónde vuelve esta pantalla. Al cargar, el destino de siempre; ya en el navegador, de donde se vino. */
export function useVolver(porDefecto: { href: string; texto: string }): { href: string; texto: string } {
  const [destino, setDestino] = useState<{ href: string; texto: string } | null>(null);
  const { href, texto } = porDefecto;
  useEffect(() => {
    const ver = () => setDestino(destinoDeVolver(leer(), { href, texto }));
    ver();
    window.addEventListener("panel-rastro", ver);
    return () => window.removeEventListener("panel-rastro", ver);
  }, [href, texto]);
  return destino ?? porDefecto;
}

/** "‹ Clientes": vuelve a donde se estaba. */
export function VolverA({ href, texto, className = "u-volver", soloFlecha }: { href: string; texto: string; className?: string; soloFlecha?: boolean }) {
  const destino = useVolver({ href, texto });
  return (
    <Link href={destino.href} className={className} aria-label={soloFlecha ? `Volver: ${destino.texto}` : undefined}>
      <IconoAtras tamano={20} />
      {!soloFlecha && destino.texto}
    </Link>
  );
}

/** Un lugar de las migas ("Clientes › Laura Méndez"): abre esa pantalla como se dejó, con su pestaña y sus filtros. */
export function EnlaceMiga({ href, children }: { href: string; children: React.ReactNode }) {
  const [destino, setDestino] = useState(href);
  useEffect(() => {
    const ver = () => setDestino(ultimaVista(leer(), href));
    ver();
    window.addEventListener("panel-rastro", ver);
    return () => window.removeEventListener("panel-rastro", ver);
  }, [href]);
  return (
    <Link href={destino} className="u-miga">
      {children}
    </Link>
  );
}
