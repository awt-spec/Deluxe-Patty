"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useAlDia } from "./al-dia";

// Al pasar de un chat a otro la lista no se vuelve a leer, pero la página nueva trae la huella de ese momento. Si se comparara con esa, un
// mensaje que entró justo antes de pasar no saldría en la lista hasta el siguiente cambio: se compara con la huella con que ella se leyó.

let suya: string | null = null;
const oyentes = new Set<() => void>();
const oir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

/** La lista dice con qué huella se leyó. */
export function useHuellaDeLaLista(huella: string) {
  useEffect(() => {
    suya = huella;
    for (const avisar of oyentes) avisar();
  }, [huella]);
}

/** Pone al día la lista y, si hay uno abierto, el chat. `lista`: la huella que trae la página, mientras la lista no haya dicho la suya. */
export function useChatsAlDia(chat: { id: string; huella: string } | null, lista: string) {
  const laSuya = useSyncExternalStore(
    oir,
    () => suya,
    () => null,
  );
  useAlDia({ chat: chat?.id ?? null, huellas: { chat: chat?.huella ?? null, lista: laSuya ?? lista } });
}

/** Lo mismo, para la página sin chat abierto. */
export function ChatsAlDia({ lista }: { lista: string }) {
  useChatsAlDia(null, lista);
  return null;
}
