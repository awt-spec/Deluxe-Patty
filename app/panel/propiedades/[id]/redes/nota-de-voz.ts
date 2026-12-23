"use client";

import { useNotaDeVoz as useGrabadora } from "@/app/panel/patty-grabadora";

const DICHO = { quieta: "libre", pidiendo: "libre", grabando: "grabando", pasando: "transcribiendo" } as const;

/** La grabadora común del panel, con los nombres de «Pídeselo a …» y de Agregar casa: lo dicho vuelve como texto a la caja, para revisarlo. */
export function useNotaDeVoz(alTexto: (texto: string) => void, alFallar: (motivo: string) => void) {
  const voz = useGrabadora({ alTexto, alFallar });
  return { estado: DICHO[voz.estado], empezar: voz.empezar, terminar: voz.terminar, cancelar: voz.cancelar };
}
