import { useEffect, useRef, useState } from "react";
import { mover } from "@/lib/propiedades/orden-fotos";

/** Con el dedo quieto este tiempo se levanta la foto; antes, está bajando la página. */
const QUIETO = 350;
/** Cerca del borde de la pantalla, la página corre sola. */
const BORDE = 110;

export interface EnElAire {
  url: string;
  /** Cómo van quedando mientras se mueve. */
  orden: string[];
  /** Dónde se levantó y de qué ancho es, para la copia que sigue al dedo. */
  x: number;
  y: number;
  ancho: number;
}

/**
 * Ordenar una cuadrícula arrastrando: con el ratón de una vez, con el dedo dejándola apretada (o de una vez, desde su agarradera). Cada
 * casilla lleva `data-foto` con su dirección. Las primeras `fijas` no se mueven ni ceden el lugar.
 */
export function useArrastre({ orden, fijas, alSoltar }: { orden: string[]; fijas: number; alSoltar: (orden: string[]) => void }) {
  const caja = useRef<HTMLUListElement>(null);
  const copia = useRef<HTMLDivElement>(null);
  const levantada = useRef(false);
  /** El clic que sigue a soltarla no es para verla en grande. */
  const recienSoltada = useRef(false);
  const [enElAire, setEnElAire] = useState<EnElAire | null>(null);

  // Con una foto levantada, el dedo la mueve a ella y no a la página. Tiene que estar puesto desde antes de tocar.
  useEffect(() => {
    const ul = caja.current;
    const frenar = (e: TouchEvent) => {
      if (levantada.current) e.preventDefault();
    };
    ul?.addEventListener("touchmove", frenar, { passive: false });
    return () => ul?.removeEventListener("touchmove", frenar);
  }, []);

  const empezar = (e: React.PointerEvent<HTMLElement>, url: string, desdeLaAgarradera = false) => {
    if (e.button !== 0 || !e.isPrimary || levantada.current || orden.indexOf(url) < fijas) return;
    const { pointerId, clientX: x0, clientY: y0 } = e;
    const conDedo = e.pointerType !== "mouse";
    const casilla = e.currentTarget.closest<HTMLElement>("[data-foto]");
    let x = x0;
    let y = y0;
    let ahora = orden;
    let cuadro = 0;

    const seguir = () => {
      if (copia.current) copia.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      const pasado = y < BORDE ? y - BORDE : Math.max(0, y - (window.innerHeight - BORDE));
      if (pasado) {
        window.scrollBy(0, pasado / 6);
        acomodar();
      }
      cuadro = requestAnimationFrame(seguir);
    };
    const levantar = () => {
      levantada.current = true;
      if (conDedo) navigator.vibrate?.(12);
      setEnElAire({ url, orden, x, y, ancho: casilla?.offsetWidth ?? 160 });
      cuadro = requestAnimationFrame(seguir);
    };
    const acomodar = () => {
      const debajo = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-foto]");
      const a = debajo && caja.current?.contains(debajo) ? ahora.indexOf(debajo.dataset.foto ?? "") : -1;
      const de = ahora.indexOf(url);
      if (a < fijas || a === de) return;
      ahora = mover(ahora, de, a);
      setEnElAire((v) => v && { ...v, orden: ahora });
    };
    const terminar = (guardar: boolean) => {
      clearTimeout(reloj);
      cancelAnimationFrame(cuadro);
      window.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerup", alLevantarElDedo);
      window.removeEventListener("pointercancel", alCortarse);
      window.removeEventListener("keydown", alTeclear, true);
      if (!levantada.current) return;
      levantada.current = false;
      recienSoltada.current = true;
      setTimeout(() => {
        recienSoltada.current = false;
      });
      setEnElAire(null);
      if (guardar && ahora !== orden) alSoltar(ahora);
    };
    const alMover = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      x = ev.clientX;
      y = ev.clientY;
      if (levantada.current) return acomodar();
      if (Math.hypot(x - x0, y - y0) < (conDedo ? 10 : 6)) return;
      if (conDedo && !desdeLaAgarradera) return terminar(false);
      levantar();
      acomodar();
    };
    const alLevantarElDedo = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) terminar(true);
    };
    const alCortarse = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) terminar(false);
    };
    const alTeclear = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !levantada.current) return;
      ev.preventDefault();
      ev.stopPropagation();
      terminar(false);
    };
    const reloj = conDedo && !desdeLaAgarradera ? setTimeout(levantar, QUIETO) : undefined;
    window.addEventListener("pointermove", alMover);
    window.addEventListener("pointerup", alLevantarElDedo);
    window.addEventListener("pointercancel", alCortarse);
    window.addEventListener("keydown", alTeclear, true);
  };

  const alHacerClic = (e: React.MouseEvent) => {
    if (!recienSoltada.current) return;
    e.preventDefault();
    e.stopPropagation();
  };
  return { caja, copia, enElAire, empezar, alHacerClic };
}
