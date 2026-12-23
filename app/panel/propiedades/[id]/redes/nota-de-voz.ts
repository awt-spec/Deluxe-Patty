"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { transcribirNota } from "@/app/panel/patty-acciones";

const MAX_SEGUNDOS = 120;

/** Grabar un pedido con la voz: vuelve como texto a la caja, para revisarlo antes de mandarlo. */
export function useNotaDeVoz(alTexto: (texto: string) => void, alFallar: (motivo: string) => void) {
  const [estado, setEstado] = useState<"libre" | "grabando" | "transcribiendo">("libre");
  const grabadora = useRef<{ rec: MediaRecorder; flujo: MediaStream; reloj: ReturnType<typeof setTimeout>; cancelado: boolean } | null>(null);

  const parar = useCallback((cancelar: boolean) => {
    const g = grabadora.current;
    if (!g) return;
    g.cancelado = cancelar;
    clearTimeout(g.reloj);
    g.flujo.getTracks().forEach((t) => t.stop());
    if (g.rec.state !== "inactive") g.rec.stop();
  }, []);
  // Si se sale grabando, se suelta el micrófono.
  useEffect(() => () => parar(true), [parar]);

  const pasarATexto = async (trozos: Blob[], tipo: string) => {
    setEstado("transcribiendo");
    try {
      const fd = new FormData();
      fd.append("audio", new File([new Blob(trozos, { type: tipo })], `nota.${tipo.includes("mp4") ? "m4a" : tipo.includes("ogg") ? "ogg" : "webm"}`, { type: tipo }));
      const r = await transcribirNota(fd);
      if (r.ok) alTexto(r.texto);
      else alFallar(r.motivo);
    } catch {
      alFallar("No se pudo mandar el audio. Inténtalo de nuevo.");
    }
    setEstado("libre");
  };

  const empezar = async () => {
    if (grabadora.current) return;
    try {
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(flujo, tipo ? { mimeType: tipo, audioBitsPerSecond: 32_000 } : { audioBitsPerSecond: 32_000 });
      const trozos: Blob[] = [];
      const g = { rec, flujo, reloj: setTimeout(() => parar(false), MAX_SEGUNDOS * 1000), cancelado: false };
      rec.ondataavailable = (e) => e.data.size && trozos.push(e.data);
      rec.onstop = () => {
        grabadora.current = null;
        if (g.cancelado) return;
        if (trozos.length) void pasarATexto(trozos, rec.mimeType || trozos[0].type || "audio/webm");
        else setEstado("libre");
      };
      grabadora.current = g;
      setEstado("grabando");
      rec.start();
    } catch {
      alFallar("No pude usar el micrófono. Revisa que el navegador tenga permiso.");
    }
  };

  return { estado, empezar, terminar: () => parar(false) };
}
