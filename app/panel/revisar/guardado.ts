"use client";

import { useCallback, useSyncExternalStore } from "react";
import { almacenSesion, leerAlmacen } from "@/lib/panel/almacen";

// Lo que quedó a medias en Revisar, en esta pestaña del navegador: una respuesta a medio escribir o la pregunta «¿Se la mandaste?».
// El teléfono puede cerrar la pestaña mientras ella escribe en WhatsApp y, al volver, tiene que seguir ahí.

const oyentes = new Set<() => void>();
const enMemoria = new Map<string, unknown>();

const oir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

/** `validar` y `vacio` tienen que ser siempre los mismos (constantes del archivo que lo usa). */
export function useGuardado<T>(clave: string, validar: (v: unknown) => T | null, vacio: T): [T, (cambio: (antes: T) => T) => void] {
  const leer = useCallback((): T => {
    if (!enMemoria.has(clave)) enMemoria.set(clave, leerAlmacen(almacenSesion(), clave, validar) ?? vacio);
    return enMemoria.get(clave) as T;
  }, [clave, validar, vacio]);
  const valor = useSyncExternalStore(oir, leer, () => vacio);
  const poner = useCallback(
    (cambio: (antes: T) => T) => {
      const antes = leer();
      const nuevo = cambio(antes);
      if (nuevo === antes) return;
      enMemoria.set(clave, nuevo);
      try {
        almacenSesion()?.setItem(clave, JSON.stringify(nuevo));
      } catch {
        // Almacén lleno o bloqueado: se recuerda mientras no se recargue la página.
      }
      oyentes.forEach((f) => f());
    },
    [clave, leer],
  );
  return [valor, poner];
}
