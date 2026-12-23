"use client";

import { use, useId, type ReactNode } from "react";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import type { PropuestaChat } from "@/lib/panel/chat";
import { aQuien, citar, resumenCuerpo, type Persona, type VentanaChat } from "@/lib/panel/chat-reglas";
import { pasaCon } from "@/lib/panel/confirma-visita";
import { miles } from "@/lib/panel/formato-panel";
import { LIMITES } from "@/lib/panel/texto-libre";
import { mayuscula } from "@/lib/panel/visita-reglas";
import { BotonEnviar } from "../boton-enviar";
import { IconoAgenda, IconoAlerta, IconoInfo } from "../iconos";
import { useDudaLeida } from "../revisar/envio";
import { Formulario } from "../ui/formulario";
import { ContextoFormulario } from "../ui/formulario-contexto";
import { Nota } from "../ui/piezas";
import { aprobar, descartar, deshacerChat, usarAnterior } from "./acciones";
import { BotonAccion } from "./boton-accion";
import { EnlaceWhatsApp } from "./enlace-whatsapp";
import "./chats.css";

// La respuesta que propone la asistente: qué entendió, el texto para corregirlo y qué va a pasar al mandarla. Nada sale sin que la
// corredora toque Mandar.

/** Con menos que esto por escribir se avisa cuánto falta para el tope de WhatsApp. */
const AVISA_CON = 600;

/**
 * La caja sin sus salidas: va adentro del `<Formulario>` de quien la usa, que trae el campo oculto `mensaje`. El error de `texto` sale
 * debajo de la caja. Si la respuesta de antes tocaba una visita y se quitó sola, ofrece volver a ella.
 */
export function CajaRespuesta({
  propuesta,
  cliente,
  asistente,
  texto,
  alEscribir,
  id,
  dataPatty,
}: {
  propuesta: PropuestaChat;
  cliente: Persona;
  asistente: string;
  texto: string;
  alEscribir: (texto: string) => void;
  /** El de la caja de texto, para llevar el foco o para `EnlaceWhatsApp campo`. */
  id?: string;
  dataPatty?: string;
}) {
  const propio = useId();
  const caja = id ?? propio;
  const { error, pendiente } = use(ContextoFormulario);
  const malo = error?.campo === "texto" && !error.seguir && !error.enlace ? error.texto : null;
  const persona = aQuien(cliente);
  const { anterior, despues } = propuesta;
  const falta = LIMITES.mensajeCliente - texto.length;
  const avisa = falta < AVISA_CON;
  const pasa = propuesta.impedimento ? null : pasaCon(propuesta, texto);
  /** La corrigió y ya no le confirma esa hora: la visita se queda como estaba. */
  const sinVisita = !!pasa && pasa === propuesta.visita?.siNo;
  return (
    <div className="u-chat-caja">
      <div className="u-chat-caja-cabeza">
        <label className="u-campo-nombre" htmlFor={caja}>
          Respuesta de {asistente} para {persona}
        </label>
        {propuesta.entendio && <span className="u-chat-caja-entendio">Entendió: {propuesta.entendio}</span>}
      </div>
      {propuesta.vieja && despues.length > 0 && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          <span className="u-chat-caja-nota">
            <span className="u-chat-caja-nota-titulo">
              {mayuscula(persona)} escribió {despues.length === 1 ? "algo más" : `${despues.length} mensajes más`} y {asistente} no lo tomó en cuenta:
            </span>
            {despues.slice(-3).map((m) => (
              <span key={m.id} className="u-chat-caja-cita">
                {citar(resumenCuerpo(m.cuerpo), 220)}
              </span>
            ))}
          </span>
        </Nota>
      )}
      {anterior && (
        <Nota tono="azul" Icono={IconoInfo}>
          <span className="u-chat-caja-nota">
            <span className="u-chat-caja-nota-titulo">
              La respuesta de antes se quitó sola cuando {persona} volvió a escribir. {anterior.pasa}
            </span>
            <span className="u-chat-caja-cita">{citar(anterior.texto, 220)}</span>
            <BotonAccion accion={usarAnterior} datos={{ mensaje: anterior.mensaje }} alDeshacer={usarAnterior} pendiente="Un momento…" chico>
              Usar la anterior
            </BotonAccion>
          </span>
        </Nota>
      )}
      <div className="u-campo" data-error={malo ? "si" : undefined}>
        <textarea
          id={caja}
          name="texto"
          className="u-entrada u-chat-caja-texto"
          rows={4}
          value={texto}
          readOnly={pendiente}
          aria-invalid={malo ? true : undefined}
          aria-describedby={[malo && `${caja}-error`, avisa && `${caja}-cuenta`, pasa && `${caja}-pasa`].filter(Boolean).join(" ") || undefined}
          data-patty={dataPatty}
          onChange={(e) => alEscribir(e.target.value)}
          onKeyDown={(e) => {
            // Enter baja de renglón, porque aquí se corrige; con Ctrl o ⌘ se manda.
            if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
        />
        {avisa && (
          <span className="u-chat-caja-cuenta" id={`${caja}-cuenta`} data-pasada={falta < 0 ? "si" : undefined}>
            {falta < 0 ? `Le sobran ${miles(-falta)} letras` : `Quedan ${miles(falta)} letras`}
          </span>
        )}
        {malo && (
          <p className="u-campo-error" id={`${caja}-error`} role="alert">
            {malo}
          </p>
        )}
      </div>
      {pasa && (
        <p className="u-chat-caja-pasa" id={`${caja}-pasa`} data-ojo={sinVisita ? "si" : undefined}>
          {sinVisita ? <IconoAlerta tamano={18} /> : <IconoAgenda tamano={18} />}
          <span className="u-chat-caja-pasa-texto">{sinPartirHora(pasa)}</span>
        </p>
      )}
      {propuesta.impedimento && (
        <Nota tono="ambar" Icono={IconoAlerta}>
          {propuesta.impedimento}
        </Nota>
      )}
    </div>
  );
}

/** La caja con sus salidas: Mandar y No mandar o, si WhatsApp ya no deja contestarle desde aquí, abrir el de ella con el texto puesto. */
export function RespuestaPatty({
  propuesta,
  cliente,
  asistente,
  ventana,
  texto,
  alEscribir,
  alResolver,
  alAbrirWhatsApp,
  otras,
  id,
  className,
}: {
  propuesta: PropuestaChat;
  cliente: Persona;
  asistente: string;
  ventana: VentanaChat;
  texto: string;
  alEscribir: (texto: string) => void;
  /** Quedó resuelta: se mandó o se quitó. */
  alResolver?: (como: "mandada" | "quitada") => void;
  /** Tocó «Abrir WhatsApp», para preguntarle después si le escribió. */
  alAbrirWhatsApp?: () => void;
  /** Más botones para la fila: «Escribir otra». */
  otras?: ReactNode;
  /** El de la caja de texto. */
  id?: string;
  className?: string;
}) {
  const persona = aQuien(cliente);
  const mandar = useDudaLeida((f) => {
    // «Mandarla igual» repite lo que se mandó al principio: si mientras tanto la corrigió, sale lo corregido.
    f.set("texto", texto);
    return aprobar(f);
  });
  return (
    <section className={["u-chat-respuesta", className].filter(Boolean).join(" ")} aria-label={`Respuesta de ${asistente} para ${persona}`}>
      <Formulario accion={mandar} alListo={() => alResolver?.("mandada")} className="u-chat-respuesta-forma">
        <input type="hidden" name="mensaje" value={propuesta.mensaje} />
        <CajaRespuesta propuesta={propuesta} cliente={cliente} asistente={asistente} texto={texto} alEscribir={alEscribir} id={id} />
        {!propuesta.impedimento && <BotonEnviar tipo="primario" texto="Mandar" pendiente="Mandando…" ariaLabel={`Mandar esta respuesta a ${persona}`} />}
        {!ventana.abierta && (
          <EnlaceWhatsApp telefono={cliente.telefono} texto={texto} className="u-boton u-chat-abrir-wa" alAbrir={alAbrirWhatsApp}>
            Abrir WhatsApp
          </EnlaceWhatsApp>
        )}
      </Formulario>
      <BotonAccion
        accion={descartar}
        datos={{ mensaje: propuesta.mensaje }}
        alDeshacer={deshacerChat}
        alListo={() => alResolver?.("quitada")}
        pendiente="Quitando…"
        etiqueta={`No mandar esta respuesta a ${persona}`}
      >
        No mandar
      </BotonAccion>
      {otras}
    </section>
  );
}
