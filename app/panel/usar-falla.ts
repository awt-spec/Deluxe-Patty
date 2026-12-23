"use client";

import { useRouter } from "next/navigation";
import { startTransition, useSyncExternalStore } from "react";
import { clasificarFalla, codigoDeFalla, type Falla } from "@/lib/panel/fallas";
import { esRutaInterna } from "@/lib/panel/sesion-vencida";

const DICE: Record<Exclude<Falla, "grande">, [titulo: string, texto: string]> = {
  "sin-conexion": ["Parece que no hay conexión", "Lo que escribiste sigue aquí cuando vuelva. Revisa el wifi o los datos y toca «Reintentar»."],
  sesion: ["Puede que tu sesión se haya cerrado", "Entra de nuevo y sigues donde estabas. Lo que escribiste queda guardado en esta pestaña."],
  vieja: ["El panel se actualizó", "Esta página quedó vieja. Recárgala y sigues donde estabas."],
  generica: ["Esta pantalla no abrió bien", "Vuelve a intentarlo. Si sigue pasando, dale a soporte el código de abajo."],
};

const alCambiarLaRed = (avisar: () => void) => {
  window.addEventListener("online", avisar);
  window.addEventListener("offline", avisar);
  return () => {
    window.removeEventListener("online", avisar);
    window.removeEventListener("offline", avisar);
  };
};
const noCambia = () => () => {};
const enEl = { linea: () => navigator.onLine, direccion: () => `${window.location.pathname}${window.location.search}` };

/**
 * Qué decir y qué ofrecer cuando una pantalla falla, dentro del panel (app/panel/error.tsx) o fuera (app/error.tsx). En palabras de
 * todos los días: nada de "TypeError: Failed to fetch"; para soporte, un código corto.
 */
export function useFalla(error: Error & { digest?: string }, reset: () => void) {
  const router = useRouter();
  const enLinea = useSyncExternalStore(alCambiarLaRed, enEl.linea, () => true);
  const ruta = useSyncExternalStore(noCambia, enEl.direccion, () => "");
  const falla = clasificarFalla(error, { enLinea });
  const [titulo, texto] = DICE[falla === "grande" ? "generica" : falla];
  return {
    falla,
    titulo,
    texto,
    nota: falla === "generica" ? `Código para soporte: ${codigoDeFalla(error)}` : undefined,
    entrar: `/entrar?aviso=sesion${esRutaInterna(ruta) ? `&volver=${encodeURIComponent(ruta)}` : ""}`,
    boton: falla === "vieja" ? "Recargar la página" : "Reintentar",
    // Vuelve a pedir los datos al servidor y a pintar la pantalla (reset solo no los pide de nuevo).
    reintentar: () => {
      if (falla === "vieja") return window.location.reload();
      startTransition(() => {
        router.refresh();
        reset();
      });
    },
  };
}
