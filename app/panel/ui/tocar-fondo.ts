import { useRef } from "react";

/**
 * Tocar el fondo oscuro cierra la ventana. Seleccionar un texto de adentro y soltar el ratón afuera no: el navegador también manda ese
 * «click» al fondo, y se perdía lo escrito. Cuenta dónde empezó el toque.
 */
export function useTocarElFondo(ventana: React.RefObject<HTMLDialogElement | null>, alCerrar: () => void) {
  const empezoAhi = useRef(false);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      empezoAhi.current = e.target === ventana.current;
    },
    onClick: (e: React.MouseEvent) => {
      if (e.target === ventana.current && empezoAhi.current) alCerrar();
    },
  };
}
