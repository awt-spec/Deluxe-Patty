"use client";

import { useEffect, useRef, useState } from "react";
import type { Chat, MensajeChat } from "@/lib/panel/chat";
import { aQuien, citar } from "@/lib/panel/chat-reglas";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { IconoAsistente } from "../iconos";
import { Nota } from "../ui/piezas";
import type { Adjuntos } from "./adjuntos";
import { alCambiarRespuesta, conEscrito, sinEscritos, type Vista } from "./caja-reglas";
import { CAJA, Escribir } from "./escribir";
import { useEscritos, useSalieron } from "./guardados";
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
  const [salieron, setSalieron] = useSalieron();

  const cual = propuesta?.mensaje ?? null;
  /** Está grabando o con una nota de voz lista. */
  const [voz, setVoz] = useState(false);
  const [vista, setVista] = useState<Vista>({ cual, elegida: null });
  if (vista.cual !== cual) setVista(alCambiarRespuesta(vista, cual, voz || adjuntos.elegidos.length > 0 || !!escritos[id]?.trim()));
  // A quien quiere hablar con ella se le escribe; lo que la asistente le iba a decir queda al lado. Una nota de voz a medias no se quita.
  const suya = !!propuesta && !voz && (vista.elegida ?? (quien.valor === "hablar" ? "otra" : "patty")) === "patty";
  const cambiar = (elegida: "patty" | "otra") => setVista({ cual, elegida });

  // Al cambiar de una caja a la otra, el botón que se tocó ya no está: que el foco no se pierda.
  const antes = useRef(suya);
  useEffect(() => {
    if (antes.current === suya) return;
    antes.current = suya;
    if (!document.activeElement || document.activeElement === document.body) caja.current?.focus({ preventScroll: true });
  }, [suya]);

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

  /** La última respuesta que ella corrigió. Si el cliente escribe otra vez y la asistente la cambia, se queda lo suyo y se le ofrece la nueva. */
  const [corregida, setCorregida] = useState<string | null>(null);
  const deAntes = cual && corregida && corregida !== cual && !(cual in escritos) ? escritos[corregida] : undefined;

  const espera = quien.valor === "hablar" || !!chat.sinContestar;
  const salio = salieron.includes(id);
  // Ya no espera: si vuelve a escribir, la pregunta de antes no viene al caso.
  useEffect(() => {
    if (!espera) setSalieron((s) => (s.includes(id) ? s.filter((x) => x !== id) : s));
  }, [espera, id, setSalieron]);
  const alAbrirWhatsApp = () => {
    // Después del toque: si el enlace cambia antes, algún navegador no lo abre.
    if (espera) setTimeout(() => setSalieron((s) => (s.includes(id) ? s : [...s, id])));
  };
  const olvidar = (...claves: (string | null)[]) => {
    setCorregida(null);
    setEscritos((e) => sinEscritos(e, claves));
  };

  return (
    <section ref={caja} className="u-chat-abajo" tabIndex={-1} aria-label={suya ? `Lo que ${asistente} propone` : `Escribirle a ${persona}`}>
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
              <button type="button" className="u-enlace" onClick={() => setCorregida(null)}>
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
              setCorregida(propuesta.mensaje);
              setEscritos((e) => conEscrito(e, propuesta.mensaje, t));
            }}
            alResolver={(como) => {
              // Al deshacer «No mandar» vuelve con lo que ella le había cambiado.
              if (como === "mandada") olvidar(cual, corregida);
              else setCorregida(null);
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
            alMandar={alFinal}
            alListo={() => olvidar(cual)}
            alAbrirWhatsApp={alAbrirWhatsApp}
            abrirCasa={abrirCasa}
            abrirFicha={abrirFicha}
            enfocar={vista.elegida === "otra"}
            voz={voz}
            alVoz={setVoz}
          />
        </>
      )}
    </section>
  );
}
