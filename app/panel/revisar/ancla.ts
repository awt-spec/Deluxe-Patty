"use client";

import { useSyncExternalStore } from "react";

const oir = (f: () => void) => {
  window.addEventListener("hashchange", f);
  window.addEventListener("popstate", f);
  return () => {
    window.removeEventListener("hashchange", f);
    window.removeEventListener("popstate", f);
  };
};

/** Lo que trae la dirección después del «#»; "" en el servidor. */
export function useAncla(): string {
  // Se lee con una función nueva cada vez: React la vuelve a mirar ya puesta la pantalla, que es cuando Next cambia la dirección.
  return useSyncExternalStore(
    oir,
    () => window.location.hash,
    () => "",
  );
}
