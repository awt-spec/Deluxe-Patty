"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { rutaAjustes, vistaDelAncla, type VistaAjustes } from "@/lib/panel/ajustes-secciones";

/** Lleva las direcciones con ancla (/panel/ajustes#tono) a su sección y a su tarjeta. `abierta`: la que está a la vista, si se pidió una. */
export function Anclas({ abierta }: { abierta: VistaAjustes | null }) {
  const router = useRouter();
  useEffect(() => {
    const llevar = (ancla: string) => {
      const vista = vistaDelAncla(ancla);
      if (!vista) return;
      if (vista !== abierta) return router.replace(`${rutaAjustes(vista)}${ancla}`, { scroll: false });
      const tarjeta = document.getElementById(ancla.slice(1));
      if (!tarjeta) return;
      tarjeta.tabIndex = -1;
      tarjeta.focus({ preventScroll: true });
      tarjeta.scrollIntoView({ block: "start" });
    };
    llevar(window.location.hash);
    const alCambiar = () => llevar(window.location.hash);
    // Un enlace a un ancla de esta misma pantalla (la campana, el chat) no la vuelve a cargar ni avisa del cambio.
    const alTocar = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (a?.hash && a.pathname === "/panel/ajustes") setTimeout(() => llevar(a.hash), 0);
    };
    window.addEventListener("hashchange", alCambiar);
    window.addEventListener("click", alTocar, true);
    return () => {
      window.removeEventListener("hashchange", alCambiar);
      window.removeEventListener("click", alTocar, true);
    };
  }, [abierta, router]);
  return null;
}
