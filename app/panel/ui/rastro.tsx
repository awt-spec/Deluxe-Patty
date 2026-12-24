"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { antesDeEsta, destinoDeVolver, pasosHasta, sumarAlRastro, ultimaVista } from "@/lib/panel/secciones";
import { IconoAtras } from "../iconos";
import { seVuelve } from "./sin-saltar";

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

/** Lo que se usa de `window.navigation`; los navegadores de hace unos años no la tienen. */
type ConNavegacion = Window & { navigation?: { currentEntry: { index: number } | null; entries(): { url: string | null }[] } };

/** El historial de esta pestaña y cuál de sus pantallas se está viendo. */
function historial(): { entradas: (string | null)[]; actual: number } {
  const { navigation } = window as ConNavegacion;
  return navigation?.currentEntry ? { entradas: navigation.entries().map((x) => x.url), actual: navigation.currentEntry.index } : { entradas: [], actual: 0 };
}

/**
 * Esa pantalla como se vio la última vez, con sus filtros. El rastro solo no alcanza: al volver a entrar a un detalle que ya se había visto,
 * olvida la lista que quedó en medio.
 */
function comoSeDejo(href: string): string {
  const { entradas, actual } = historial();
  return ultimaVista([...leer(), ...antesDeEsta(entradas, actual)], href);
}

/** Se retrocedió con un «volver» del panel, y esa pantalla se ve como estaba. */
let alDiaAlLlegar = false;

/** Anota cada pantalla. Va una vez, en el marco (dentro de un `<Suspense>` por `useSearchParams`). */
export function Rastro() {
  const router = useRouter();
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
  // Sale al instante, como se dejó, y por detrás se pide de nuevo: pudo escribir alguien mientras tanto. Si ya venía en camino, no hace falta.
  useEffect(() => {
    if (!alDiaAlLlegar) return;
    alDiaAlLlegar = false;
    if (!document.querySelector(".u-hueso")) router.refresh();
  }, [ruta, busqueda, router]);
  return null;
}

/** A dónde vuelve esta pantalla. Al cargar, el destino de siempre; ya en el navegador, de donde se vino. */
export function useVolver(porDefecto: { href: string; texto: string }): { href: string; texto: string } {
  const [destino, setDestino] = useState<{ href: string; texto: string } | null>(null);
  const { href, texto } = porDefecto;
  useEffect(() => {
    const ver = () => setDestino(destinoDeVolver(leer(), { href: comoSeDejo(href), texto }));
    ver();
    window.addEventListener("panel-rastro", ver);
    return () => window.removeEventListener("panel-rastro", ver);
  }, [href, texto]);
  return destino ?? porDefecto;
}

/**
 * Para el toque en un enlace que vuelve: si ya se pasó por esa pantalla, retrocede hasta ella en vez de abrirla otra vez. Queda en el mismo
 * renglón de la lista, y el «Atrás» del teléfono no regresa a lo que se acaba de cerrar. Si no, el enlace la abre.
 */
export function useRegresar(href: string) {
  return (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const { entradas, actual } = historial();
    const pasos = pasosHasta(entradas, actual, new URL(href, window.location.href).href);
    if (!pasos) return seVuelve(href);
    e.preventDefault();
    alDiaAlLlegar = true;
    window.history.go(pasos);
  };
}

/** "‹ Clientes": vuelve a donde se estaba. */
export function VolverA({ href, texto, className = "u-volver", soloFlecha }: { href: string; texto: string; className?: string; soloFlecha?: boolean }) {
  const destino = useVolver({ href, texto });
  const regresar = useRegresar(destino.href);
  return (
    <Link href={destino.href} className={className} aria-label={soloFlecha ? `Volver: ${destino.texto}` : undefined} onClick={regresar}>
      <IconoAtras tamano={20} />
      {!soloFlecha && destino.texto}
    </Link>
  );
}

/** Un lugar de las migas ("Clientes › Laura Méndez"): abre esa pantalla como se dejó, con su pestaña y sus filtros. */
export function EnlaceMiga({ href, children }: { href: string; children: React.ReactNode }) {
  const [destino, setDestino] = useState(href);
  useEffect(() => {
    const ver = () => setDestino(comoSeDejo(href));
    ver();
    window.addEventListener("panel-rastro", ver);
    return () => window.removeEventListener("panel-rastro", ver);
  }, [href]);
  const regresar = useRegresar(destino);
  return (
    <Link href={destino} className="u-miga" onClick={regresar}>
      {children}
    </Link>
  );
}
