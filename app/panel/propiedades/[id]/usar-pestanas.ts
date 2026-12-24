import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { leerPedido, leerVista, VISTAS, type Pedido, type Vista } from "./opciones";

/** Donde empiezan las pestañas (pestanas.tsx). */
export const INICIO = "partes";

/** Cambia la dirección sin cargar nada: «Atrás» sigue llevando a donde estaba y un enlace guardado abre la misma parte. */
function anotarEnDireccion(cambiar: (u: URL) => void) {
  const u = new URL(window.location.href);
  cambiar(u);
  window.history.replaceState(null, "", u);
}

/**
 * Qué pestaña se ve y cómo se llega a una parte de la ficha (`#interesados`, `#fotos`…) o a una ventana (`?hacer=`) desde un enlace.
 * `?cliente=`: para quién es lo que se pide.
 */
export function usePestanas(alPedir: (p: Pedido, cliente: string | null) => void) {
  const direccion = useSearchParams();
  const pedida = leerVista(direccion.get("ver"));
  const [ver, setVer] = useState(pedida);
  const [alEntrar] = useState<Vista>(direccion.has("hacer") ? "va" : pedida);
  // Un enlace de otra parte del panel (o la guía de Patty) cambió la dirección con la ficha ya abierta.
  const [antes, setAntes] = useState(pedida);
  if (antes !== pedida) {
    setAntes(pedida);
    setVer(pedida);
  }

  /** Solo cambia lo que se ve; la pantalla se queda donde está. */
  const cambiar = useCallback((v: Vista) => {
    setVer(v);
    anotarEnDireccion((u) => {
      if (v === "va") u.searchParams.delete("ver");
      else u.searchParams.set("ver", v);
      // Sin el ancla: el mismo enlace vuelve a servir si se toca otra vez.
      u.hash = "";
    });
  }, []);

  /** Abre una pestaña desde su principio, y baja o sube solo si ese principio no está a la vista. */
  const mostrar = useCallback(
    (v: Vista) => {
      flushSync(() => cambiar(v));
      const inicio = document.getElementById(INICIO);
      if (!inicio) return;
      const { top } = inicio.getBoundingClientRect();
      if (top < parseFloat(getComputedStyle(inicio).scrollMarginTop) - 1 || top > window.innerHeight * 0.6) inicio.scrollIntoView({ block: "start" });
    },
    [cambiar],
  );

  const irA = useCallback(
    (ancla: string) => {
      const vista = VISTAS.find((v) => v.id === ancla);
      if (vista) return mostrar(vista.id);
      const destino = document.getElementById(ancla);
      if (!destino) return;
      const suya = destino.closest<HTMLElement>("[data-tab]")?.dataset.tab;
      // Ya dibujada: si no, no hay a dónde bajar.
      if (suya) flushSync(() => cambiar(leerVista(suya)));
      for (let d = destino.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      destino.scrollIntoView({ block: "start" });
    },
    [cambiar, mostrar],
  );

  const pedido = leerPedido(direccion.get("hacer"));
  const paraQuien = direccion.get("cliente");
  useEffect(() => {
    if (!pedido) return;
    const alLlegar = requestAnimationFrame(() => {
      anotarEnDireccion((u) => {
        u.searchParams.delete("hacer");
        u.searchParams.delete("cliente");
      });
      alPedir(pedido, paraQuien);
    });
    return () => cancelAnimationFrame(alLlegar);
  }, [pedido, paraQuien, alPedir]);

  useEffect(() => {
    const atender = () => {
      const ancla = window.location.hash.slice(1);
      if (!ancla) return;
      irA(ancla);
      anotarEnDireccion((u) => {
        u.hash = "";
      });
    };
    const alLlegar = requestAnimationFrame(() => {
      // «?ver=datos» lleva a los datos, no a la foto: en el teléfono las pestañas empiezan debajo de la primera pantalla. Al recargar o
      // volver «Atrás» el navegador repone dónde estaba, y eso no se toca.
      if (alEntrar !== "va" && !window.location.hash && window.scrollY === 0) mostrar(alEntrar);
      else atender();
    });
    window.addEventListener("hashchange", atender);
    return () => {
      cancelAnimationFrame(alLlegar);
      window.removeEventListener("hashchange", atender);
    };
  }, [irA, mostrar, alEntrar]);

  /** Un enlace a otra parte de esta misma ficha no navega: abre su pestaña, su ventana o baja hasta ahí. */
  const alTocar = useCallback(
    (e: React.MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const enlace = (e.target as Element).closest("a[href]");
      if (!(enlace instanceof HTMLAnchorElement) || enlace.target === "_blank") return;
      const u = new URL(enlace.href);
      if (u.origin !== window.location.origin || u.pathname !== window.location.pathname) return;
      const ancla = u.hash.slice(1);
      const suyo = leerPedido(u.searchParams.get("hacer"));
      if (!ancla && !suyo && !u.searchParams.has("ver")) return;
      e.preventDefault();
      if (suyo) alPedir(suyo, u.searchParams.get("cliente"));
      else if (ancla) irA(ancla);
      else mostrar(leerVista(u.searchParams.get("ver")));
    },
    [alPedir, irA, mostrar],
  );

  return { ver, cambiar, irA, alTocar };
}
