"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// Teléfono: mientras se escribe en un campo (teclado abierto), el panel le deja el sitio a lo que se está escribiendo.
// Pone `data-teclado="abierto"` en <html> y el CSS (globals.css, bloque "Teclado abierto") apaga la barra de abajo
// y los avisos, y recoge las respuestas rápidas del chat. Sin campo con el foco, o en computadora, no hace nada.

const TELEFONO = "(max-width: 899px)";
const SIN_TECLADO = new Set(["button", "submit", "reset", "checkbox", "radio", "file", "range", "color", "image", "hidden", "date", "time", "datetime-local", "month", "week"]);

/** ¿Es un campo donde se escribe con el teclado? (los de fecha y hora abren su propio selector, no el teclado). */
function escribeEnCampo(e: EventTarget | null): boolean {
  if (!(e instanceof HTMLElement)) return false;
  if (e instanceof HTMLTextAreaElement) return !e.readOnly && !e.disabled;
  if (e instanceof HTMLInputElement) return !SIN_TECLADO.has(e.type) && !e.readOnly && !e.disabled;
  return e.isContentEditable;
}

export function TecladoMovil() {
  const ruta = usePathname();
  const revisar = useRef<() => void>(() => {});
  // Al cambiar de pantalla el campo enfocado puede haber desaparecido sin avisar (el navegador no siempre manda "blur").
  useEffect(() => {
    revisar.current();
  }, [ruta]);

  useEffect(() => {
    const raiz = document.documentElement;
    const telefono = window.matchMedia(TELEFONO);
    let reloj: ReturnType<typeof setTimeout> | undefined;
    /** Hay un toque a medias: el dedo ya enfocó el campo y todavía no llega su «click». */
    let tocando = false;

    const poner = (abierto: boolean) => {
      if (abierto && telefono.matches) raiz.dataset.teclado = "abierto";
      else delete raiz.dataset.teclado;
    };
    const alEntrar = (ev: FocusEvent) => {
      clearTimeout(reloj);
      // Esconder las barras corre la página: en medio de un toque, su «click» caería en otro lado (y lo que se abre al tocar no abría).
      if (escribeEnCampo(ev.target)) {
        if (tocando) reloj = setTimeout(() => poner(true), 300);
        else poner(true);
      }
      // `focusin` llega después de `focusout`: si solo borrara su turno, la barra no volvería al pasar de la caja a un botón.
      else volverARevisar();
    };
    const alSalir = (ev: FocusEvent) => {
      clearTimeout(reloj);
      const siguiente = ev.relatedTarget;
      if (escribeEnCampo(siguiente)) return;
      // Si el foco pasa a un botón o enlace (el toque de "Enviar", "Guardar"), la barra vuelve un momento después:
      // si volviera al instante, la pantalla se movería bajo el dedo y el toque caería en otro lado.
      reloj = setTimeout(() => poner(escribeEnCampo(document.activeElement)), siguiente ? 450 : 150);
    };
    const alCambiarTamano = () => {
      if (!telefono.matches) delete raiz.dataset.teclado;
    };
    const volverARevisar = () => {
      clearTimeout(reloj);
      reloj = setTimeout(() => poner(escribeEnCampo(document.activeElement)), 450);
    };
    revisar.current = volverARevisar;
    const alTocar = () => {
      tocando = true;
      volverARevisar();
    };
    const alSoltar = () => {
      tocando = false;
      if (!escribeEnCampo(document.activeElement)) return;
      clearTimeout(reloj);
      // Cuando el toque ya llegó a donde iba.
      reloj = setTimeout(() => poner(escribeEnCampo(document.activeElement)));
    };
    const alVolver = () => {
      if (document.visibilityState === "hidden") {
        clearTimeout(reloj);
        delete raiz.dataset.teclado;
      } else volverARevisar();
    };
    const alIrse = () => {
      clearTimeout(reloj);
      delete raiz.dataset.teclado;
    };
    document.addEventListener("focusin", alEntrar);
    // Un campo que se deshabilita o se quita con el foco puesto tampoco avisa: se vuelve a mirar tras cada toque.
    document.addEventListener("pointerdown", alTocar, true);
    document.addEventListener("click", alSoltar, true);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("pagehide", alIrse);
    document.addEventListener("focusout", alSalir);
    telefono.addEventListener("change", alCambiarTamano);
    // Una pantalla que ya abre con el campo enfocado (autoFocus).
    if (escribeEnCampo(document.activeElement)) poner(true);
    return () => {
      clearTimeout(reloj);
      revisar.current = () => {};
      document.removeEventListener("focusin", alEntrar);
      document.removeEventListener("pointerdown", alTocar, true);
      document.removeEventListener("click", alSoltar, true);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("pagehide", alIrse);
      document.removeEventListener("focusout", alSalir);
      telefono.removeEventListener("change", alCambiarTamano);
      delete raiz.dataset.teclado;
    };
  }, []);
  return null;
}
