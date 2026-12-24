import { useEffect, useLayoutEffect, type RefObject } from "react";

// En la computadora la lista de chats tiene su propia barra, y el marco solo cuida el lugar de la página (ui/sin-saltar.tsx). Al ir a otra
// pantalla la lista se desarma: con «Atrás» tiene que quedar por donde iba. Se anota por cada paso del historial, así que al entrar de
// nuevo desde el menú empieza por el principio, donde están los que esperan.

/** Lo que se usa de `window.navigation`; sin ella (navegadores de hace unos años) la lista solo deja a la vista el chat abierto. */
type ConNavegacion = Window & { navigation?: { currentEntry: { key: string } | null } };
const pasoDeAhora = () => (window as ConNavegacion).navigation?.currentEntry?.key ?? null;

/** Por dónde iba la lista en cada paso, mientras no se recargue la página. */
const lugares = new Map<string, number>();

export function useLugarDeLaLista(rollo: RefObject<HTMLElement | null>, ruta: string) {
  useLayoutEffect(() => {
    const top = lugares.get(pasoDeAhora() ?? "");
    if (top) rollo.current?.scrollTo({ top, behavior: "instant" });
  }, [rollo]);

  useEffect(() => {
    const e = rollo.current;
    if (!e) return;
    const anotar = () => {
      const paso = pasoDeAhora();
      if (paso) lugares.set(paso, e.scrollTop);
    };
    // Al pasar de un chat a otro la lista no se mueve, pero el paso es otro.
    anotar();
    e.addEventListener("scroll", anotar, { passive: true });
    return () => e.removeEventListener("scroll", anotar);
  }, [rollo, ruta]);
}
