import { useEffect, useSyncExternalStore } from "react";

// Lo que el chat necesita saber de la ventana: si es un teléfono, hasta dónde llega la barra de arriba y cuánto tapa el teclado.

const TELEFONO = "(max-width: 899px)";

export const esTelefono = () => window.matchMedia(TELEFONO).matches;

export function useTelefono(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(TELEFONO);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    esTelefono,
    () => false,
  );
}

/** Lo que va arriba, fijo o no: el chat empieza donde termina lo que se ve de esto. */
const ARRIBA = [".marco.tema > .banda-demo", ".marco.tema > .u-barra"];
export const finDeArriba = () => Math.max(0, ...ARRIBA.map((s) => document.querySelector(s)?.getBoundingClientRect()).map((r) => (r?.height ? r.bottom : 0)));
const NOMBRES = ["--patty-arriba", "--patty-teclado", "--patty-corrido"] as const;

/**
 * Mientras el chat está a la vista deja en <html> dónde termina lo de arriba (`--patty-arriba`), cuánto tapa el teclado del
 * teléfono (`--patty-teclado`) y cuánto corrió el navegador la página para mostrar el campo (`--patty-corrido`). Con el teclado
 * abierto lo que está fijo a la pantalla no se mueve solo: quedaría la caja de escribir detrás.
 */
export function useMedidas(activo: boolean, ruta: string) {
  useEffect(() => {
    if (!activo) return;
    const raiz = document.documentElement;
    const vista = window.visualViewport;
    let cuadro = 0;
    const medir = () => {
      cuadro = 0;
      // Con la página ampliada con los dedos, lo que falta no es teclado.
      const sinAmpliar = !vista || Math.abs(vista.scale - 1) < 0.05;
      const teclado = vista && sinAmpliar ? Math.max(0, window.innerHeight - vista.height - vista.offsetTop) : 0;
      const corrido = vista && sinAmpliar ? Math.max(0, vista.offsetTop) : 0;
      [finDeArriba(), teclado, corrido].forEach((v, i) => raiz.style.setProperty(NOMBRES[i]!, `${Math.round(v)}px`));
    };
    const pedir = () => {
      cuadro ||= requestAnimationFrame(medir);
    };
    medir();
    const tamanos = new ResizeObserver(pedir);
    for (const s of ARRIBA) {
      const el = document.querySelector(s);
      if (el) tamanos.observe(el);
    }
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    vista?.addEventListener("resize", pedir);
    vista?.addEventListener("scroll", pedir);
    return () => {
      cancelAnimationFrame(cuadro);
      tamanos.disconnect();
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
      vista?.removeEventListener("resize", pedir);
      vista?.removeEventListener("scroll", pedir);
      for (const n of NOMBRES) raiz.style.removeProperty(n);
    };
  }, [activo, ruta]);
}
