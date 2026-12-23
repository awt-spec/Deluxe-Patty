"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { refrescarChat, type Huellas } from "./pedir";

/** Qué cambió: el chat abierto, la lista, o los dos. */
export interface Cambio {
  chat: boolean;
  lista: boolean;
}

interface Opciones {
  /** El chat abierto; null en la lista sin chat. */
  chat: string | null;
  /** Las de lo que se está viendo: `{ chat: chat.huella, lista }`, con `lista` de `huellasDe` en el servidor. */
  huellas: Huellas;
  cada?: number;
  /** Qué hacer cuando hay algo nuevo; si no se dice, se vuelve a leer la pantalla (lo escrito en las cajas se queda). */
  alCambiar?: (que: Cambio) => void;
}

/** Pregunta si hay algo nuevo cada tanto, solo con la pestaña a la vista, y apenas se vuelve a ella. */
export function useAlDia({ chat, huellas, cada = 12_000, alCambiar }: Opciones) {
  const router = useRouter();
  const vistas = useRef(huellas);
  const hacer = useRef(alCambiar);
  useEffect(() => {
    hacer.current = alCambiar;
  });
  // Lo que acaba de dibujar el servidor ya es lo último.
  useEffect(() => {
    vistas.current = { chat: huellas.chat, lista: huellas.lista };
  }, [huellas.chat, huellas.lista]);

  useEffect(() => {
    let vivo = true;
    let preguntando = false;
    const mirar = async () => {
      if (preguntando || document.visibilityState !== "visible") return;
      preguntando = true;
      const ahora = await refrescarChat(chat);
      preguntando = false;
      if (!vivo || !ahora) return;
      const cambio = { chat: ahora.chat !== vistas.current.chat, lista: ahora.lista !== vistas.current.lista };
      vistas.current = ahora;
      if (!cambio.chat && !cambio.lista) return;
      if (hacer.current) hacer.current(cambio);
      else router.refresh();
    };
    const reloj = setInterval(mirar, cada);
    document.addEventListener("visibilitychange", mirar);
    return () => {
      vivo = false;
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", mirar);
    };
  }, [chat, cada, router]);
}

/** Lo mismo, para ponerlo en una página del servidor: `<AlDia chat={chat.id} huellas={{ chat: chat.huella, lista }} />`. */
export function AlDia(opciones: Omit<Opciones, "alCambiar">) {
  useAlDia(opciones);
  return null;
}
