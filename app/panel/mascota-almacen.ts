// Lo que Patty flotante recuerda en este navegador (posición, si está escondida y de cuántos clientes ya avisó), validado
// con lib/panel/almacen.ts. Lo comparten la mascota y el menú de la cuenta, y cada pestaña se entera de lo de las otras.
import { useSyncExternalStore } from "react";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { CLAVE_MASCOTA, POSICION_INICIAL, preferenciaValida, type PreferenciaMascota } from "@/lib/panel/mascota";

const EVENTO_MASCOTA = "mascota-cambio";
const INICIAL: PreferenciaMascota = { oculta: false, posicion: POSICION_INICIAL };

// Lo último leído, con el texto de donde salió: mientras no cambie se devuelve el mismo objeto.
let ultima: { crudo: string | null; pref: PreferenciaMascota } = { crudo: null, pref: INICIAL };

function crudoGuardado(): string | null {
  try {
    return almacenLocal()?.getItem(CLAVE_MASCOTA) ?? null;
  } catch {
    // Sin permiso para leer: vale lo que haya en memoria.
    return null;
  }
}

export function leerMascota(): PreferenciaMascota {
  const crudo = crudoGuardado();
  if (crudo !== ultima.crudo) ultima = { crudo, pref: leerAlmacen(almacenLocal(), CLAVE_MASCOTA, preferenciaValida) ?? INICIAL };
  return ultima.pref;
}

export function guardarMascota(p: PreferenciaMascota) {
  try {
    almacenLocal()?.setItem(CLAVE_MASCOTA, JSON.stringify(p));
  } catch {
    // Sin almacén (modo privado, sin lugar): se mueve o se esconde ahora, solo que no se recuerda.
  }
  ultima = { crudo: crudoGuardado(), pref: p };
  window.dispatchEvent(new CustomEvent(EVENTO_MASCOTA));
}

function suscribir(cambio: () => void) {
  window.addEventListener(EVENTO_MASCOTA, cambio);
  window.addEventListener("storage", cambio);
  return () => {
    window.removeEventListener(EVENTO_MASCOTA, cambio);
    window.removeEventListener("storage", cambio);
  };
}

export const useMascota = () => useSyncExternalStore(suscribir, leerMascota, () => INICIAL);
