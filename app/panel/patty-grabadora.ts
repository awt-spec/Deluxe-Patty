"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clasificarFalla, mensajeDeFalla } from "@/lib/panel/fallas";
import { transcribirNota } from "./patty-acciones";

// Nota de voz para la asistente: se graba en el teléfono, se pasa a texto y queda en la caja para revisarla antes de mandarla.

const MAX_SEG = 180;
type Grabadora = { rec: MediaRecorder; trozos: Blob[]; flujo: MediaStream; reloj: ReturnType<typeof setInterval>; cancelada: boolean };

export type EstadoVoz = "quieta" | "pidiendo" | "grabando" | "pasando";

export function useNotaDeVoz({ alTexto, alFallar }: { alTexto: (texto: string) => void; alFallar: (motivo: string) => void }) {
  const [estado, setEstado] = useState<EstadoVoz>("quieta");
  const [segundos, setSegundos] = useState(0);
  const viva = useRef<Grabadora | null>(null);
  const salidas = useRef({ alTexto, alFallar });
  useEffect(() => {
    salidas.current = { alTexto, alFallar };
  });

  const parar = useCallback((cancelar: boolean) => {
    const g = viva.current;
    if (!g) return;
    g.cancelada = cancelar;
    clearInterval(g.reloj);
    g.flujo.getTracks().forEach((t) => t.stop());
    if (g.rec.state !== "inactive") g.rec.stop();
  }, []);

  async function pasarATexto(g: Grabadora) {
    const tipo = g.rec.mimeType || g.trozos[0].type || "audio/webm";
    const fd = new FormData();
    fd.append("audio", new File([new Blob(g.trozos, { type: tipo })], `nota.${tipo.includes("mp4") ? "m4a" : tipo.includes("ogg") ? "ogg" : "webm"}`, { type: tipo }));
    setEstado("pasando");
    try {
      const r = await transcribirNota(fd);
      if (r.ok) salidas.current.alTexto(r.texto);
      else salidas.current.alFallar(r.motivo);
    } catch (e) {
      salidas.current.alFallar(mensajeDeFalla(clasificarFalla(e, { enLinea: navigator.onLine }), "mandar el audio"));
    }
    setEstado("quieta");
  }

  async function empezar() {
    if (viva.current || estado !== "quieta") return;
    setEstado("pidiendo");
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(flujo, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: 32_000 });
      let van = 0;
      const g: Grabadora = {
        rec,
        trozos: [],
        flujo,
        cancelada: false,
        reloj: setInterval(() => {
          setSegundos(++van);
          if (van >= MAX_SEG) parar(false);
        }, 1000),
      };
      rec.ondataavailable = (e) => e.data.size && g.trozos.push(e.data);
      rec.onstop = () => {
        viva.current = null;
        if (g.cancelada || g.trozos.length === 0) setEstado("quieta");
        else void pasarATexto(g);
      };
      viva.current = g;
      setSegundos(0);
      setEstado("grabando");
      rec.start();
    } catch {
      setEstado("quieta");
      alFallar("No pude usar el micrófono. Revisa que el navegador tenga permiso para usarlo.");
    }
  }

  const terminar = useCallback(() => parar(false), [parar]);
  const cancelar = useCallback(() => parar(true), [parar]);
  // Al quitar el chat de la pantalla se suelta el micrófono.
  useEffect(() => cancelar, [cancelar]);

  return { estado, segundos, empezar, terminar, cancelar };
}
