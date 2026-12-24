// La casa que se está agregando: lo contado y la ficha a medias se recuerdan en este navegador, por corredor, y se borran al guardarla
// (lib/propiedades/contar-casa.ts dice qué se guarda y lo revisa al volver). Las tres formas de agregarla escriben aquí.
import { useCallback, useSyncExternalStore } from "react";
import { almacenLocal, leerAlmacen } from "@/lib/panel/almacen";
import { altaGuardada, altaParaGuardar, altaVacia, claveAlta, hayAlgo, type Alta } from "@/lib/propiedades/contar-casa";

const EVENTO = "casa-nueva-cambio";
const VACIA = altaVacia();

export interface EnCurso {
  alta: Alta;
  /** Sube cuando la casa cambió por fuera de la ficha completa (empezar de nuevo, deshacer, otra pestaña): hay que volver a llenar sus campos. */
  vez: number;
  /** Sube al empezar de nuevo y al deshacerlo: es otra casa. */
  casa: number;
}
const NADA: EnCurso = { alta: VACIA, vez: 0, casa: 0 };

// Lo último leído, con el texto de donde salió: mientras no cambie se devuelve el mismo objeto. Sin almacén, vale lo que haya aquí.
let ultima: EnCurso & { clave: string; crudo: string | null } = { ...NADA, clave: "", crudo: null };

function crudoDe(clave: string): string | null {
  try {
    return almacenLocal()?.getItem(clave) ?? null;
  } catch {
    // Sin permiso para leer: vale lo que haya en memoria.
    return null;
  }
}

export function leerEnCurso(corredorId: string): EnCurso {
  const clave = claveAlta(corredorId);
  const crudo = crudoDe(clave);
  if (clave !== ultima.clave || crudo !== ultima.crudo) {
    const alta = leerAlmacen(almacenLocal(), clave, (x) => altaGuardada(x)) ?? VACIA;
    // Lo que no servía se acaba de borrar: se vuelve a mirar qué quedó.
    ultima = { ...ultima, clave, crudo: crudoDe(clave), alta, vez: alta === ultima.alta ? ultima.vez : ultima.vez + 1 };
  }
  return ultima;
}
export const leerAlta = (corredorId: string): Alta => leerEnCurso(corredorId).alta;

/** `de`: quién la cambió. Lo que se escribió en la ficha completa ya está en sus campos; «otra» es empezar con otra casa. */
export function guardarAlta(corredorId: string, alta: Alta, de?: "campos" | "otra") {
  const clave = claveAlta(corredorId);
  try {
    if (hayAlgo(alta)) almacenLocal()?.setItem(clave, altaParaGuardar(alta));
    else almacenLocal()?.removeItem(clave);
  } catch {
    // Sin almacén (modo privado, sin lugar): se sigue igual, solo que al recargar no está.
  }
  ultima = { clave, crudo: crudoDe(clave), alta, vez: ultima.vez + (de === "campos" ? 0 : 1), casa: ultima.casa + (de === "otra" ? 1 : 0) };
  window.dispatchEvent(new CustomEvent(EVENTO));
}

export const olvidarAlta = (corredorId: string) => guardarAlta(corredorId, VACIA, "otra");

function suscribir(cambio: () => void) {
  window.addEventListener(EVENTO, cambio);
  window.addEventListener("storage", cambio);
  return () => {
    window.removeEventListener(EVENTO, cambio);
    window.removeEventListener("storage", cambio);
  };
}

export type CambiarAlta = (cambio: (a: Alta) => Alta) => void;

export function useAlta(corredorId: string): { enCurso: EnCurso; cambiar: CambiarAlta } {
  const enCurso = useSyncExternalStore(suscribir, () => leerEnCurso(corredorId), () => NADA);
  const cambiar = useCallback<CambiarAlta>((cambio) => guardarAlta(corredorId, cambio(leerAlta(corredorId))), [corredorId]);
  return { enCurso, cambiar };
}
