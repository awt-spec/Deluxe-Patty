"use client";

import { useEffect, useRef, useState } from "react";
import type { Chat, MensajeChat } from "@/lib/panel/chat";
import { aQuien, citar } from "@/lib/panel/chat-reglas";
import { loDeAntes } from "@/lib/panel/revisar-reglas";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { IconoAsistente } from "../iconos";
import { Nota } from "../ui/piezas";
import type { Adjuntos } from "./adjuntos";
import { alCambiarRespuesta, conEscrito, pasarALaSuya, siguioEnLaSuya, sinEscritos, type Vista } from "./caja-reglas";
import { CAJA, cursorEnLaCaja, Escribir } from "./escribir";
import { useCorregidas, useEscritos, useSalieron } from "./guardados";
import { RespuestaPatty } from "./respuesta-patty";

// Lo de abajo del chat. Hay una sola cosa que hacer a la vez: la respuesta que propone la asistente o la caja para escribirle ella.

interface Props {
  chat: Chat;
  asistente: string;
  adjuntos: Adjuntos;
  alProvisional: (m: MensajeChat) => void;
  alFinal: () => void;
  abrirCasa: () => void;
  abrirFicha: () => void;
  /** Abre «Ya lo atendí». */
  atender: () => void;
}

export function Abajo({ chat, asistente, adjuntos, alProvisional, alFinal, abrirCasa, abrirFicha, atender }: Props) {
  const { id, cliente, propuesta, ventana, quien } = chat;
  const persona = aQuien(cliente);
  const caja = useRef<HTMLElement>(null);
  const [escritos, setEscritos] = useEscritos();
  const [corregidas, setCorregidas] = useCorregidas();
  const [salieron, setSalieron] = useSalieron();

  const cual = propuesta?.mensaje ?? null;
  /** La última respuesta que ella corrigió, aunque haya recargado. (Con el código del chat, Revisar anota que ahí le escribía ella.) */
  const corregia = corregidas[id] === id ? undefined : corregidas[id];
  /** Si el cliente escribe otra vez y la asistente la cambia, se queda lo suyo y se le ofrece la nueva. */
  const deAntes = cual && corregia ? loDeAntes(escritos, corregia, cual) : undefined;
  /** Ya le puso mano a la respuesta de la asistente. */
  const laToco = cual !== null && (corregia === cual || cual in escritos || deAntes !== undefined);

  /** Está grabando o con una nota de voz lista. */
  const [voz, setVoz] = useState(false);
  /** Tocó la caja de ella: aunque siga vacía, va a escribir. */
  const [tocada, setTocada] = useState(false);
  const [vista, setVista] = useState<Vista>({ cual, elegida: null });
  if (vista.cual !== cual) setVista(alCambiarRespuesta(vista, cual, voz || tocada || adjuntos.elegidos.length > 0 || !!escritos[id]?.trim()));
  else if (siguioEnLaSuya(vista, escritos[id], laToco)) setVista({ cual, elegida: "otra" });
  // Los archivos que llegan por otro lado (soltados, una ficha, «Volver a mandar») se ven en la caja de ella.
  const { tandas } = adjuntos;
  const [vistas, setVistas] = useState(tandas);
  if (vistas !== tandas) {
    setVistas(tandas);
    if (cual) setVista({ cual, elegida: "otra" });
  }
  // A quien quiere hablar con ella se le escribe; lo que la asistente le iba a decir queda al lado. Una nota de voz a medias no se quita.
  const suya = !!propuesta && !voz && (vista.elegida ?? (quien.valor === "hablar" ? "otra" : "patty")) === "patty";
  /** Tocó «Escribir otra»: el cursor va en la caja. */
  const [pidio, setPidio] = useState(false);
  const cambiar = (elegida: "patty" | "otra") => {
    setPidio(elegida === "otra");
    setVista({ cual, elegida });
  };

  /** Lo último que tocó fue de esta caja: solo entonces se le mueve el cursor. */
  const aqui = useRef(false);
  useEffect(() => {
    const mirar = (e: Event) => {
      aqui.current = e.target instanceof Node && !!caja.current?.contains(e.target);
    };
    document.addEventListener("pointerdown", mirar, true);
    document.addEventListener("focusin", mirar);
    return () => {
      document.removeEventListener("pointerdown", mirar, true);
      document.removeEventListener("focusin", mirar);
    };
  }, []);

  // En la computadora el cursor vuelve a la caja al elegir archivos, al acabar con la nota de voz y al irse la respuesta que se mandó. A una
  // respuesta que llegó sola no entra (lo que ella teclea caería ahí): va a su recuadro, como siempre en el teléfono, para no perder el foco.
  const antes = useRef({ suya, voz, tandas });
  const laPidio = vista.elegida === "patty";
  useEffect(() => {
    const a = antes.current;
    antes.current = { suya, voz, tandas };
    const eligio = a.tandas !== tandas;
    const solto = a.voz && !voz;
    if (!eligio && !(aqui.current && (solto || a.suya !== suya))) return;
    const perdido = !document.activeElement || document.activeElement === document.body;
    if ((eligio || solto || perdido) && (!suya || laPidio) && cursorEnLaCaja()) return;
    if (perdido) caja.current?.focus({ preventScroll: true });
  }, [suya, voz, tandas, laPidio]);

  // El aviso con «Deshacer» sale encima de esta caja, mida lo que mida (chats.css).
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const raiz = document.documentElement.style;
    const mide = new ResizeObserver(() => raiz.setProperty("--u-chat-caja", `${el.offsetHeight}px`));
    mide.observe(el);
    return () => {
      mide.disconnect();
      raiz.removeProperty("--u-chat-caja");
    };
  }, []);

  const espera = quien.valor === "hablar" || !!chat.sinContestar;
  const salio = salieron.includes(id);
  // Ya no espera: si vuelve a escribir, la pregunta de antes no viene al caso.
  useEffect(() => {
    if (!espera) setSalieron((s) => (s.includes(id) ? s.filter((x) => x !== id) : s));
  }, [espera, id, setSalieron]);
  // La que corregía ya no está y no viene otra: lo que llevaba escrito no se pierde.
  const { mensajes } = chat;
  useEffect(() => {
    if (cual || !corregia) return;
    setEscritos((e) => pasarALaSuya(e, id, corregia, mensajes));
    setCorregidas((c) => sinEscritos(c, [id]));
  }, [cual, corregia, id, mensajes, setEscritos, setCorregidas]);
  const alAbrirWhatsApp = () => {
    // Después del toque: si el enlace cambia antes, algún navegador no lo abre.
    if (espera) setTimeout(() => setSalieron((s) => (s.includes(id) ? s : [...s, id])));
  };
  const olvidar = (...claves: (string | null)[]) => {
    setCorregidas((c) => sinEscritos(c, [id]));
    setEscritos((e) => sinEscritos(e, claves));
  };

  return (
    <section
      ref={caja}
      className="u-chat-abajo"
      tabIndex={-1}
      aria-label={suya ? `Lo que ${asistente} propone` : `Escribirle a ${persona}`}
      onPointerDown={(e) => setTocada(!suya && e.target instanceof Element && e.target.id === CAJA)}
      onBlur={(e) => {
        // Al tocarla el foco también sale de donde estaba (este mismo recuadro): eso no es dejarla.
        if (e.target.id === CAJA) setTocada(false);
      }}
    >
      {salio && espera && (
        <div className="u-chat-pregunta" role="status">
          <span className="u-chat-pregunta-texto">¿Ya le contestaste a {persona}?</span>
          <button type="button" className="u-boton" data-tipo="suave" data-tamano="chico" onClick={atender}>
            Sí, ya lo atendí
          </button>
          <button type="button" className="u-boton" data-tamano="chico" onClick={() => setSalieron((s) => s.filter((x) => x !== id))}>
            Todavía no
          </button>
        </div>
      )}
      {propuesta && suya ? (
        <>
          {deAntes !== undefined && (
            <Nota tono="azul">
              {mayuscula(persona)} escribió otra vez y {asistente} cambió la respuesta. Aquí sigue lo que llevabas escrito.{" "}
              <button type="button" className="u-enlace" onClick={() => setCorregidas((c) => conEscrito(c, id, propuesta.mensaje))}>
                Ver la nueva
              </button>
            </Nota>
          )}
          <RespuestaPatty
            propuesta={propuesta}
            cliente={cliente}
            asistente={asistente}
            ventana={ventana}
            id={CAJA}
            texto={escritos[propuesta.mensaje] ?? deAntes ?? propuesta.texto}
            alEscribir={(t) => {
              setCorregidas((c) => conEscrito(c, id, propuesta.mensaje));
              setEscritos((e) => conEscrito(e, propuesta.mensaje, t));
            }}
            alResolver={(como) => {
              // Al deshacer «No mandar» vuelve con lo que ella le había cambiado.
              if (como === "mandada") olvidar(cual, corregia ?? null);
              else olvidar();
              if (como === "mandada") alFinal();
            }}
            alAbrirWhatsApp={alAbrirWhatsApp}
            otras={
              <button type="button" className="u-boton" data-tipo="liso" onClick={() => cambiar("otra")}>
                Escribir otra
              </button>
            }
          />
        </>
      ) : (
        <>
          {propuesta && !voz && (
            <button type="button" className="u-chat-propuso" onClick={() => cambiar("patty")}>
              <IconoAsistente tamano={17} />
              <span className="u-chat-propuso-texto">
                {asistente} propuso: {citar(propuesta.texto, 160)}
              </span>
              <span className="u-enlace">Verla</span>
            </button>
          )}
          <Escribir
            chat={chat}
            asistente={asistente}
            texto={escritos[id] ?? ""}
            ponerTexto={(cambio) => setEscritos((e) => (cambio(e[id] ?? "") ? conEscrito(e, id, cambio(e[id] ?? "")) : sinEscritos(e, [id])))}
            adjuntos={adjuntos}
            alProvisional={alProvisional}
            alMandar={(dijoAlgo) => {
              // Con lo suyo ya le contestó: lo que le había cambiado a la otra no tiene que volver a la caja.
              if (dijoAlgo) setCorregidas((c) => sinEscritos(c, [id]));
              alFinal();
            }}
            alListo={() => olvidar(cual, corregia ?? null)}
            alAbrirWhatsApp={alAbrirWhatsApp}
            abrirCasa={abrirCasa}
            abrirFicha={abrirFicha}
            enfocar={pidio}
            voz={voz}
            alVoz={setVoz}
          />
        </>
      )}
    </section>
  );
}
