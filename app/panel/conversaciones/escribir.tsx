"use client";

import { use, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { conPunto } from "@/lib/agenda/formato";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { ACEPTA_ADJUNTOS } from "@/lib/panel/adjuntos-chat";
import type { Chat, MensajeChat } from "@/lib/panel/chat";
import { aQuien, enviadoA } from "@/lib/panel/chat-reglas";
import { miles } from "@/lib/panel/formato-panel";
import { bien, mal, type Resultado } from "@/lib/panel/resultado";
import { LIMITES } from "@/lib/panel/texto-libre";
import { BotonEnviar } from "../boton-enviar";
import { IconoAgenda, IconoAgregar, IconoCamara, IconoCasa, IconoDocumento, IconoEnviar, IconoReloj } from "../iconos";
import { useDudaLeida } from "../revisar/envio";
import { Formulario } from "../ui/formulario";
import { ContextoFormulario, motivoDe } from "../ui/formulario-contexto";
import { Menu, OpcionMenu } from "../ui/menu";
import { Nota } from "../ui/piezas";
import { escribir } from "./acciones";
import { Bandeja, type Adjuntos } from "./adjuntos";
import { conLaRapida, devolver, globoProvisional, RAPIDAS, sinLoObvio } from "./caja-reglas";
import { EnlaceWhatsApp } from "./enlace-whatsapp";
import { NotaDeVoz } from "./nota-voz";

// La caja de escribir, como la de WhatsApp: el texto, «+» para lo demás y, vacía, el micrófono. Lo que falla vuelve a la caja.

/** El id de la caja donde se escribe: la de ella o la respuesta de la asistente, que nunca están las dos. «WhatsApp» lleva lo que haya ahí. */
export const CAJA = "chat-texto";

/** Con menos que esto por escribir se avisa cuánto falta para el tope de WhatsApp. */
const AVISA_CON = 600;

const conRaton = () => window.matchMedia("(pointer: fine)").matches;

/** En la computadora se sigue escribiendo sin tocar nada. En el teléfono no: subiría el teclado. false si no lo puso. */
export function cursorEnLaCaja(): boolean {
  const caja = conRaton() ? document.getElementById(CAJA) : null;
  caja?.focus({ preventScroll: true });
  return caja !== null && document.activeElement === caja;
}

interface Props {
  chat: Chat;
  asistente: string;
  texto: string;
  ponerTexto: (cambio: (antes: string) => string) => void;
  adjuntos: Adjuntos;
  /** Lo que va saliendo, para verlo ya en la conversación. */
  alProvisional: (m: MensajeChat) => void;
  /** Apenas toca Mandar. `dijoAlgo`: va con texto, no solo un archivo. */
  alMandar: (dijoAlgo: boolean) => void;
  /** Le llegó: lo que estaba a medias sobra. */
  alListo: () => void;
  /** Tocó «Abrir WhatsApp». */
  alAbrirWhatsApp: () => void;
  abrirCasa: () => void;
  abrirFicha: () => void;
  /** Acaba de pedir la caja («Escribir otra»): el cursor va en ella. */
  enfocar: boolean;
  /** Está grabando o con una nota de voz lista: la caja se esconde mientras tanto. */
  voz: boolean;
  alVoz: (activa: boolean) => void;
}

/** Por qué no salió. */
function Falla({ id }: { id: string }) {
  const motivo = motivoDe(use(ContextoFormulario), "texto");
  return (
    motivo && (
      <p className="u-campo-error" id={id} role="alert">
        {motivo}
      </p>
    )
  );
}

export function Escribir({ chat, asistente, texto, ponerTexto, adjuntos, alProvisional, alMandar, alListo, alAbrirWhatsApp, abrirCasa, abrirFicha, enfocar, voz, alVoz }: Props) {
  const { cliente, ventana, quien } = chat;
  const persona = aQuien(cliente);
  const caja = useRef<HTMLTextAreaElement>(null);
  const archivos = useRef<HTMLInputElement>(null);
  /** Uno por mensaje: si no se sabe si salió y se vuelve a tocar, no le llega dos veces. */
  const envio = useRef<string | null>(null);
  const porTexto = useDudaLeida(escribir);
  const [fallaVoz, setFallaVoz] = useState<string | null>(null);

  const conArchivos = adjuntos.elegidos.length > 0;
  const hay = conArchivos || texto.trim().length > 0;
  const falta = LIMITES.mensajeCliente - texto.length;
  const problema = fallaVoz ?? adjuntos.problema;

  // Con mala señal se puede empezar a escribir antes de que la página termine de cargar: eso también cuenta.
  const tomarLoEscrito = useEffectEvent(() => {
    const escrito = caja.current?.value ?? "";
    if (escrito && escrito !== texto) ponerTexto((antes) => (antes.endsWith(escrito) ? antes : antes ? devolver(antes, escrito) : escrito));
  });
  useEffect(() => tomarLoEscrito(), []);

  // Crece con lo escrito. Donde el navegador ya lo hace solo (`field-sizing`), no hace falta.
  useLayoutEffect(() => {
    const t = caja.current;
    if (!t || CSS.supports("field-sizing", "content")) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [texto]);

  const mandar = async (f: FormData): Promise<Resultado> => {
    // Lo que diga la caja ahora: «Mandar lo mío» repite el primer intento y ella pudo corregirlo mientras tanto.
    const sale = texto;
    const noSalio = (r: Resultado) => {
      ponerTexto((escrito) => devolver(sale, escrito));
      return r;
    };
    alMandar(sale.trim().length > 0);
    ponerTexto(() => "");
    cursorEnLaCaja();
    try {
      if (conArchivos) {
        const r = await adjuntos.mandar(sale);
        if (r.ok) return sinLoObvio(bien(r.aviso), adjuntos.elegidos.length === 1 ? "Enviado." : `Enviados los ${adjuntos.elegidos.length} archivos.`);
        // El texto va con el primero: si ese salió, no se vuelve a mandar.
        return r.salieron > 0 ? mal(r.motivo) : noSalio(mal(r.motivo));
      }
      envio.current ??= crypto.randomUUID();
      f.set("texto", sale);
      f.set("envio", envio.current);
      alProvisional(globoProvisional(sale.trim(), envio.current, new Date().toISOString()));
      const r = await porTexto(f);
      if (!r.ok) return noSalio(r);
      envio.current = null;
      return sinLoObvio(r, enviadoA(cliente));
    } catch (e) {
      noSalio(mal(""));
      throw e;
    }
  };

  const alTeclear = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Con teclado, Enter manda y Mayúsculas+Enter baja de renglón. En el teléfono Enter baja de renglón y se manda con el botón.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229 || !ventana.abierta || !conRaton()) return;
    e.preventDefault();
    if (hay) e.currentTarget.form?.requestSubmit();
  };
  const alPegar = (e: ClipboardEvent) => {
    // Lo copiado de Word o Excel trae el texto y además una foto de él: ahí vale el texto.
    if (!ventana.abierta || e.clipboardData.files.length === 0 || e.clipboardData.getData("text/plain")) return;
    e.preventDefault();
    adjuntos.elegir(e.clipboardData.files);
  };

  const agendar = `/panel/agenda/nueva?${new URLSearchParams({ cliente: cliente.id, ...(chat.casa && { casa: chat.casa.id }), conversacion: chat.id })}`;
  return (
    <Formulario accion={mandar} alListo={alListo} className="u-chat-escribir" etiqueta={`Escribirle a ${persona}`}>
      <input type="hidden" name="conversacion" value={chat.id} />
      {!ventana.abierta && (
        <Nota tono="ambar" Icono={IconoReloj}>
          {sinPartirHora(ventana.dice)}
        </Nota>
      )}
      {ventana.abierta && !hay && !voz && (
        // `data-desliza` lo pone tiras.tsx por fuera de React, a veces antes de que esta parte termine de cargar.
        <div className="u-chat-rapidas tira-desliza" role="group" aria-label="Respuestas rápidas" suppressHydrationWarning>
          {RAPIDAS.map(([corta, larga]) => (
            <button
              key={corta}
              type="button"
              className="u-chat-rapida"
              title={larga}
              onClick={() => {
                ponerTexto((escrito) => conLaRapida(escrito, larga));
                cursorEnLaCaja();
              }}
            >
              {corta}
            </button>
          ))}
        </div>
      )}
      {conArchivos && <Bandeja adjuntos={adjuntos} />}
      {adjuntos.paso && (
        <p className="u-chat-escribir-paso" role="status">
          {adjuntos.paso}
        </p>
      )}
      {problema && (
        <p className="u-campo-error" role="alert">
          {problema}
        </p>
      )}
      <div className="u-chat-escribir-fila">
        {ventana.abierta && !voz && (
          <>
            <input
              ref={archivos}
              type="file"
              accept={ACEPTA_ADJUNTOS}
              multiple
              hidden
              onChange={(e) => {
                adjuntos.elegir(e.target.files ?? []);
                // Para poder elegir el mismo otra vez.
                e.target.value = "";
              }}
            />
            <Menu boton={<IconoAgregar tamano={22} />} etiqueta={`Mandarle otra cosa a ${persona}`} className="u-boton-icono u-chat-agregar" lado="izquierda">
              <OpcionMenu Icono={IconoCamara} alTocar={() => archivos.current?.click()} detalle="Hasta 5 por vez">
                Fotos o PDF
              </OpcionMenu>
              <OpcionMenu Icono={IconoCasa} alTocar={abrirCasa} detalle="Con sus fotos y su mensaje">
                Una casa
              </OpcionMenu>
              <OpcionMenu Icono={IconoDocumento} alTocar={abrirFicha}>
                Ficha en PDF
              </OpcionMenu>
              <OpcionMenu Icono={IconoAgenda} href={agendar}>
                Ofrecer una visita
              </OpcionMenu>
            </Menu>
          </>
        )}
        <div className="u-chat-escribir-caja" hidden={voz}>
          <label className="u-oculto" htmlFor={CAJA}>
            {ventana.abierta ? `Mensaje para ${persona}` : `Lo que le vas a decir a ${persona}`}
          </label>
          <textarea
            ref={caja}
            id={CAJA}
            name="texto"
            className="u-entrada u-chat-escribir-texto"
            rows={1}
            value={texto}
            placeholder={conArchivos ? "Agrega un mensaje (si quieres)" : `Escríbele a ${persona}`}
            autoFocus={enfocar}
            aria-describedby={`${CAJA}-falla ${CAJA}-pie`}
            enterKeyHint="enter"
            onChange={(e) => ponerTexto(() => e.target.value)}
            onKeyDown={alTeclear}
            onPaste={alPegar}
          />
        </div>
        {!ventana.abierta ? (
          <EnlaceWhatsApp telefono={cliente.telefono} campo={CAJA} className="u-boton u-chat-abrir-wa" alAbrir={alAbrirWhatsApp}>
            Abrir WhatsApp
          </EnlaceWhatsApp>
        ) : voz || !hay ? (
          <NotaDeVoz conversacion={chat.id} persona={persona} alFallar={setFallaVoz} alCambiar={alVoz} />
        ) : (
          // Al tocarlo, el cursor no sale de la caja: en el teléfono el teclado se queda abierto.
          <span className="u-chat-mandar-lugar" onMouseDown={(e) => e.preventDefault()}>
            <BotonEnviar className="u-chat-mandar" texto={<IconoEnviar tamano={21} />} pendiente={<IconoEnviar tamano={21} />} ariaLabel={`Mandar a ${persona}`} title="Mandar" />
          </span>
        )}
      </div>
      <Falla id={`${CAJA}-falla`} />
      {ventana.abierta && !voz && (
        <p className="u-chat-escribir-pie" id={`${CAJA}-pie`}>
          <span className="u-chat-escribir-hasta">
            {sinPartirHora(conPunto(ventana.dice))}
            {(quien.valor === "sola" || quien.valor === "propone") && ` Si le escribes tú, ${asistente} te deja el chat.`}
          </span>
          {falta < AVISA_CON && (
            <span className="u-chat-caja-cuenta" data-pasada={falta < 0 ? "si" : undefined}>
              {falta < 0 ? `Le sobran ${miles(-falta)} letras` : `Quedan ${miles(falta)} letras`}
            </span>
          )}
        </p>
      )}
    </Formulario>
  );
}
