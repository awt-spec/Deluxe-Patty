"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ANCLAS_DE_OTRA_PESTANA } from "@/lib/panel/cerebro-vistas";

/** El lugar que se ve: «Enséñale algo» va al lado en la computadora (#ensenar) y arriba, plegado, en el teléfono (#ensenar-tel). */
const visible = (id: string) => [id, `${id}-tel`].map((x) => document.getElementById(x)).find((el) => el && el.getClientRects().length > 0);

/** Baja hasta un lugar de la pantalla y abre lo plegado que lo contiene. false: aquí no está. */
function bajar(id: string, suave: boolean): boolean {
  const el = visible(id);
  if (!el) return false;
  for (let p: HTMLElement | null = el; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true;
  const quieta = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  requestAnimationFrame(() => el.scrollIntoView({ block: "start", behavior: suave && !quieta ? "smooth" : "auto" }));
  return true;
}

/**
 * Al llegar con un ancla (?ver=errores → correcciones, o un #ensenar en la dirección) baja hasta ella; si ese lugar está en otra
 * pestaña, va ahí. Un enlace al mismo ancla ya puesta no dispara hashchange: también se mira el clic.
 */
export function IrAlAncla({ ancla }: { ancla?: string }) {
  const router = useRouter();
  useEffect(() => {
    const ir = (id: string | undefined, suave: boolean) => {
      if (!id || bajar(id, suave)) return;
      const otra = Object.hasOwn(ANCLAS_DE_OTRA_PESTANA, id) ? ANCLAS_DE_OTRA_PESTANA[id] : undefined;
      if (otra) router.replace(otra);
    };
    const r = requestAnimationFrame(() => ir(window.location.hash.slice(1) || ancla, false));
    const alCambiar = () => ir(window.location.hash.slice(1), true);
    const alTocar = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.("a")?.getAttribute("href") ?? "";
      if (href.startsWith("#")) ir(href.slice(1), true);
    };
    window.addEventListener("hashchange", alCambiar);
    document.addEventListener("click", alTocar);
    return () => {
      cancelAnimationFrame(r);
      window.removeEventListener("hashchange", alCambiar);
      document.removeEventListener("click", alTocar);
    };
  }, [ancla, router]);
  return null;
}
