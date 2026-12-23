"use client";

import { useEffect, useRef, useState } from "react";
import { webmAOgg } from "@/lib/medios/ogg-opus";
import { IconoCerrar, IconoEnviar, IconoMicrofono } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import { enviarNotaDeVoz } from "./[id]/adjuntos-acciones";

// Nota de voz, como en WhatsApp: se graba, se escucha y se manda. Si el navegador graba en WebM (Chrome, Android) se pasa a Ogg/Opus aquí
// mismo, para que le llegue como nota de voz. El audio no se guarda en ningún lado: viaja una vez y sale directo a WhatsApp.

const MAX_SEGUNDOS = 5 * 60;
const FORMATOS = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4"];
/** Lo que contesta el servidor cuando todo salió bien: la nota ya se ve en la conversación. */
const OBVIO = "Nota de voz enviada.";

interface Nota {
  audio: Blob;
  url: string;
  segundos: number;
  /** El mismo código si se vuelve a intentar: no le llega dos veces. */
  envio: string;
}
type Estado = { paso: "quieta" } | { paso: "grabando"; desde: number } | { paso: "lista" | "mandando"; nota: Nota };

const reloj = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Ogg/Opus siempre que se pueda; si no, MP4 (Safari), que WhatsApp acepta como audio. null si no sirve ninguno. */
async function paraWhatsApp(audio: Blob): Promise<File | null> {
  const tipo = audio.type.split(";")[0];
  if (tipo === "audio/ogg") return new File([audio], "nota.ogg", { type: tipo });
  if (tipo === "audio/mp4") return new File([audio], "nota.m4a", { type: tipo });
  if (tipo !== "audio/webm") return null;
  try {
    return new File([webmAOgg(new Uint8Array(await audio.arrayBuffer())) as BlobPart], "nota.ogg", { type: "audio/ogg" });
  } catch {
    return null;
  }
}

export function NotaDeVoz({
  conversacion,
  persona,
  alFallar,
  alCambiar,
}: {
  conversacion: string;
  persona: string;
  alFallar: (motivo: string | null) => void;
  /** Está grabando o con una nota lista: la caja de escribir se esconde mientras tanto. */
  alCambiar: (activa: boolean) => void;
}) {
  const [estado, setEstado] = useState<Estado>({ paso: "quieta" });
  const [van, setVan] = useState(0);
  const grabadora = useRef<MediaRecorder | null>(null);
  const cancelada = useRef(false);
  const url = useRef<string | null>(null);

  const activa = estado.paso !== "quieta";
  useEffect(() => alCambiar(activa), [activa, alCambiar]);

  const desde = estado.paso === "grabando" ? estado.desde : null;
  useEffect(() => {
    if (desde === null) return;
    const t = setInterval(() => {
      const s = (Date.now() - desde) / 1000;
      setVan(s);
      if (s >= MAX_SEGUNDOS) grabadora.current?.stop();
    }, 250);
    return () => clearInterval(t);
  }, [desde]);

  // Al salir de la pantalla se suelta el micrófono y la nota.
  useEffect(
    () => () => {
      cancelada.current = true;
      grabadora.current?.stream.getTracks().forEach((t) => t.stop());
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  const dejar = () => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setEstado({ paso: "quieta" });
  };

  async function empezar() {
    alFallar(null);
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return alFallar("Este navegador no deja grabar audio. Prueba con Chrome o Safari actualizados.");
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return alFallar("No pude usar el micrófono. Revisa el permiso del navegador para este sitio.");
    }
    const tipo = FORMATOS.find((t) => MediaRecorder.isTypeSupported(t));
    const rec = tipo ? new MediaRecorder(stream, { mimeType: tipo, audioBitsPerSecond: 32_000 }) : new MediaRecorder(stream);
    const partes: Blob[] = [];
    const inicio = Date.now();
    cancelada.current = false;
    rec.ondataavailable = (e) => e.data.size && partes.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (cancelada.current) return setEstado({ paso: "quieta" });
      const audio = new Blob(partes, { type: rec.mimeType || tipo || "" });
      const segundos = (Date.now() - inicio) / 1000;
      if (segundos < 1 || audio.size < 200) {
        alFallar("La nota quedó muy corta. Graba un poco más antes de parar.");
        return setEstado({ paso: "quieta" });
      }
      url.current = URL.createObjectURL(audio);
      setEstado({ paso: "lista", nota: { audio, url: url.current, segundos, envio: crypto.randomUUID() } });
    };
    grabadora.current = rec;
    rec.start(250);
    setVan(0);
    setEstado({ paso: "grabando", desde: inicio });
  }

  function borrar() {
    alFallar(null);
    if (estado.paso !== "grabando") return dejar();
    cancelada.current = true;
    grabadora.current?.stop();
  }

  async function mandar() {
    if (estado.paso !== "lista") return;
    const { nota } = estado;
    alFallar(null);
    setEstado({ paso: "mandando", nota });
    let motivo: string | null;
    try {
      const archivo = await paraWhatsApp(nota.audio);
      if (!archivo) motivo = "Este navegador graba en un formato que WhatsApp no acepta. Prueba con Chrome o Safari.";
      else {
        const f = new FormData();
        f.set("conversacion", conversacion);
        f.set("envio", nota.envio);
        f.set("segundos", String(Math.round(nota.segundos)));
        f.set("audio", archivo);
        const r = await enviarNotaDeVoz(f);
        motivo = r.ok ? null : r.motivo;
        if (r.ok && r.aviso !== OBVIO) avisar({ texto: r.aviso });
      }
    } catch {
      motivo = "No se pudo mandar. Revisa la conexión y vuelve a intentarlo.";
    }
    if (motivo === null) return dejar();
    alFallar(motivo);
    setEstado({ paso: "lista", nota });
  }

  if (estado.paso === "quieta")
    return (
      <button type="button" className="u-chat-mandar" data-que="voz" aria-label={`Grabar una nota de voz para ${persona}`} title="Nota de voz" onClick={empezar}>
        <IconoMicrofono tamano={21} />
      </button>
    );

  const mandando = estado.paso === "mandando";
  return (
    <div className="u-chat-voz" role="group" aria-label="Nota de voz">
      <button type="button" className="u-boton-icono" aria-label="Borrar la nota de voz" onClick={borrar} disabled={mandando}>
        <IconoCerrar tamano={20} />
      </button>
      {estado.paso === "grabando" ? (
        <p className="u-chat-voz-va">
          <span className="u-chat-voz-punto" aria-hidden />
          <span role="status">Grabando</span>
          <span className="u-num">{reloj(van)}</span>
        </p>
      ) : mandando ? (
        <p className="u-chat-voz-va" role="status">
          Mandando la nota de voz…
        </p>
      ) : (
        <audio className="u-chat-voz-oir" src={estado.nota.url} controls preload="metadata" aria-label="Tu nota de voz" />
      )}
      {estado.paso === "grabando" ? (
        <button type="button" className="u-chat-mandar" data-que="parar" aria-label="Terminar de grabar" onClick={() => grabadora.current?.stop()}>
          <span className="u-chat-voz-parar" aria-hidden />
        </button>
      ) : (
        <button type="button" className="u-chat-mandar" aria-label={`Mandarle la nota de voz a ${persona}`} onClick={mandar} disabled={mandando} aria-busy={mandando}>
          <IconoEnviar tamano={21} />
        </button>
      )}
    </div>
  );
}
