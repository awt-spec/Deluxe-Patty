"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { webmAOgg } from "@/lib/medios/ogg-opus";
import { clasificarFalla } from "@/lib/panel/fallas";
import { IconoCerrar, IconoEnviar, IconoMicrofono } from "../iconos";
import { avisar } from "../ui/aviso-flotante";
import { enviarNotaDeVoz } from "./[id]/adjuntos-acciones";
import { crearGrabadora, type Grabacion, type Grabado, type GrabadoraDeNota } from "./grabar-nota";

// Nota de voz, como en WhatsApp: se graba, se escucha y se manda. Si el navegador graba en WebM (Chrome, Android) se pasa a Ogg/Opus aquí
// mismo, para que le llegue como nota de voz. El audio no se guarda en ningún lado: viaja una vez y sale directo a WhatsApp.

/** Lo que contesta el servidor cuando todo salió bien: la nota ya se ve en la conversación. */
const OBVIO = "Nota de voz enviada.";

interface Nota extends Grabado {
  url: string;
  /** El mismo código si se vuelve a intentar: no le llega dos veces. */
  envio: string;
}
type Estado = Grabacion | { paso: "lista" | "mandando"; nota: Nota };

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
  const grabadora = useRef<GrabadoraDeNota | null>(null);
  const url = useRef<string | null>(null);
  const enPantalla = useRef(false);

  const activa = estado.paso !== "quieta" && estado.paso !== "pidiendo";
  useEffect(() => {
    alCambiar(activa);
    return () => alCambiar(false);
  }, [activa, alCambiar]);

  /** El de la derecha: grabar, terminar o mandar. El que se tocó ya no está: con teclado se sigue en el que quedó en su lugar. */
  const boton = useRef<HTMLButtonElement>(null);
  const antes = useRef(activa);
  useEffect(() => {
    if (antes.current === activa) return;
    antes.current = activa;
    if (!document.activeElement || document.activeElement === document.body) boton.current?.focus({ preventScroll: true });
  }, [activa]);

  const decir = useEffectEvent((motivo: string) => alFallar(motivo));
  // Al salir de la pantalla se suelta el micrófono, también si el navegador todavía estaba pidiendo permiso, y se olvida la nota.
  useEffect(() => {
    const g = crearGrabadora({
      alCambiar: setEstado,
      alTerminar: (grabado) => {
        url.current = URL.createObjectURL(grabado.audio);
        setEstado({ paso: "lista", nota: { ...grabado, url: url.current, envio: crypto.randomUUID() } });
      },
      alFallar: (motivo) => decir(motivo),
    });
    grabadora.current = g;
    enPantalla.current = true;
    return () => {
      enPantalla.current = false;
      g.borrar();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);

  const dejar = () => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setEstado({ paso: "quieta" });
  };

  function empezar() {
    alFallar(null);
    void grabadora.current?.empezar();
  }

  function borrar() {
    alFallar(null);
    if (estado.paso === "grabando") grabadora.current?.borrar();
    else dejar();
  }

  async function mandar() {
    // Dos toques seguidos al parar: que no salga sin haberla podido oír.
    if (estado.paso !== "lista" || grabadora.current?.recien()) return;
    const { nota } = estado;
    alFallar(null);
    setEstado({ paso: "mandando", nota });
    let motivo: string | null;
    let vieja = false;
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
    } catch (e) {
      // La sesión vencida sigue su camino.
      unstable_rethrow(e);
      vieja = clasificarFalla(e) === "vieja";
      motivo = vieja ? "El panel se actualizó: recarga la página y grábala otra vez." : "No se pudo mandar. Revisa la conexión y vuelve a intentarlo.";
    }
    if (motivo === null) return dejar();
    // Ya se fue a otro chat: la nota se perdió y tiene que saberlo.
    if (!enPantalla.current) return avisar({ texto: `La nota de voz para ${persona} no salió. ${motivo}`, tono: "mal", recargar: vieja });
    if (vieja) avisar({ texto: motivo, tono: "mal", recargar: true });
    alFallar(vieja ? "Esta nota ya no se puede mandar. Óyela antes de recargar: no queda guardada." : motivo);
    setEstado({ paso: "lista", nota });
  }

  if (estado.paso === "quieta" || estado.paso === "pidiendo")
    return (
      <button
        ref={boton}
        type="button"
        className="u-chat-mandar"
        data-que="voz"
        aria-label={`Grabar una nota de voz para ${persona}`}
        // Mientras el navegador pide permiso; otro toque no hace nada.
        aria-busy={estado.paso === "pidiendo"}
        title="Nota de voz"
        onClick={empezar}
      >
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
          <span className="u-num">{reloj(estado.segundos)}</span>
        </p>
      ) : mandando ? (
        <p className="u-chat-voz-va" role="status">
          Mandando la nota de voz…
        </p>
      ) : (
        <audio className="u-chat-voz-oir" src={estado.nota.url} controls preload="metadata" aria-label="Tu nota de voz" />
      )}
      {estado.paso === "grabando" ? (
        <button ref={boton} type="button" className="u-chat-mandar" data-que="parar" aria-label="Terminar de grabar" onClick={() => grabadora.current?.terminar()}>
          <span className="u-chat-voz-parar" aria-hidden />
        </button>
      ) : (
        <button ref={boton} type="button" className="u-chat-mandar" aria-label={`Mandarle la nota de voz a ${persona}`} onClick={mandar} disabled={mandando} aria-busy={mandando}>
          <IconoEnviar tamano={21} />
        </button>
      )}
    </div>
  );
}
