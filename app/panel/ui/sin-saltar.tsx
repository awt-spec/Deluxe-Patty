"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Al guardar algo la página se queda donde estaba. Next la sube al principio cuando contesta una acción si antes la dirección cambió
 * aquí mismo (un filtro, una pestaña, el aviso que se quita): se vuelve a su lugar antes de que se vea. Va una vez, en el marco.
 * `vez`: algo que el servidor arma de nuevo cada vez que vuelve a dibujar el marco. Si la dirección cambió (se fue a otra pantalla), no se toca.
 */
export function SinSaltar({ vez }: { vez: unknown }) {
  const ruta = usePathname();
  const busqueda = useSearchParams();
  const lugar = useRef(0);
  const antes = useRef<{ vez: unknown; href: string } | null>(null);

  useEffect(() => {
    const anotar = () => {
      lugar.current = window.scrollY;
    };
    anotar();
    window.addEventListener("scroll", anotar, { passive: true });
    return () => window.removeEventListener("scroll", anotar);
  }, []);

  useLayoutEffect(() => {
    const { href } = window.location;
    const previa = antes.current;
    antes.current = { vez, href };
    if (!previa || previa.vez === vez || previa.href !== href) return;
    if (window.scrollY === 0 && lugar.current > 0) window.scrollTo({ top: lugar.current, behavior: "instant" });
  }, [vez, ruta, busqueda]);

  return null;
}
