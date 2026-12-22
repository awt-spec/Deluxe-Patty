// Lo que Patty flotante recuerda en este navegador (posición y si está escondida), validado con lib/panel/almacen.ts.
// Un evento avisa a la mascota y al menú cuando cambia, para que los dos se mantengan al día.
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { CLAVE_MASCOTA, POSICION_INICIAL, preferenciaValida, type PreferenciaMascota } from "@/lib/panel/mascota";

export const EVENTO_MASCOTA = "mascota-cambio";

export function leerMascota(): PreferenciaMascota {
  return leerAlmacen(almacenLocal(), CLAVE_MASCOTA, preferenciaValida) ?? { oculta: false, posicion: POSICION_INICIAL };
}

export function guardarMascota(p: PreferenciaMascota) {
  try {
    almacenLocal()?.setItem(CLAVE_MASCOTA, JSON.stringify(p));
  } catch {
    // Sin almacén (modo privado, cuota): Patty se mueve o se esconde ahora, solo que no se recuerda.
  }
  window.dispatchEvent(new CustomEvent(EVENTO_MASCOTA, { detail: p }));
}
