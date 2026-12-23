"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QUIETA, crearGrabadora, type Grabadora, type Voz } from "@/lib/panel/grabadora";
import { transcribirNota } from "./patty-acciones";

// Nota de voz para la asistente: se graba en el teléfono, se pasa a texto y queda en la caja para revisarla antes de mandarla.

export type { EstadoVoz } from "@/lib/panel/grabadora";

const pasarATexto = (audio: File) => {
  const f = new FormData();
  f.append("audio", audio);
  return transcribirNota(f);
};

export function useNotaDeVoz({ alTexto, alFallar }: { alTexto: (texto: string) => void; alFallar: (motivo: string) => void }) {
  const [voz, setVoz] = useState<Voz>(QUIETA);
  const grabadora = useRef<Grabadora | null>(null);
  const salidas = useRef({ alTexto, alFallar });
  useEffect(() => {
    salidas.current = { alTexto, alFallar };
  });
  // Al quitarse de la pantalla se suelta el micrófono, también si el navegador todavía estaba pidiendo permiso.
  useEffect(() => {
    const g = crearGrabadora({
      pasarATexto,
      alCambiar: setVoz,
      alTexto: (texto) => salidas.current.alTexto(texto),
      alFallar: (motivo) => salidas.current.alFallar(motivo),
    });
    grabadora.current = g;
    return g.cancelar;
  }, []);

  const empezar = useCallback(async () => grabadora.current?.empezar(), []);
  const terminar = useCallback(() => grabadora.current?.terminar(), []);
  const cancelar = useCallback(() => grabadora.current?.cancelar(), []);
  return { ...voz, empezar, terminar, cancelar };
}
