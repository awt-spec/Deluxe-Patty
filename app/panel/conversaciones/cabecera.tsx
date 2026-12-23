"use client";

import Link from "next/link";
import { telefonoBonito } from "@/lib/crm/perfil";
import type { Chat } from "@/lib/panel/chat";
import { aQuien } from "@/lib/panel/chat-reglas";
import { telefonoE164 } from "@/lib/whatsapp/telefono";
import { abrirPatty } from "../abrir-patty";
import { IconoAgenda, IconoAsistente, IconoAtras, IconoChats, IconoCheck, IconoDocumento, IconoInfo, IconoMas, IconoPersonas, IconoTelefono } from "../iconos";
import { PattyDibujo } from "../patty-dibujo";
import { EnlaceRapido } from "../ui/enlace-rapido";
import { Menu, OpcionMenu } from "../ui/menu";
import { ChipEtapa, FotoRedonda } from "../ui/piezas";
import { useVolver } from "../ui/rastro";
import { useAccion } from "../ui/usar-accion";
import { archivar, deshacerChat, devolver, tomar } from "./acciones";
import { BotonAccion, conDuda } from "./boton-accion";
import { EnlaceWhatsApp } from "./enlace-whatsapp";
import { CAJA } from "./escribir";
import { nombreChico, RUTA_CHATS } from "./lista-reglas";

/** Con quién se habla, qué se puede hacer y quién le contesta: la asistente o ella. */
export function Cabecera({
  chat,
  asistente,
  resumen,
  alResumen,
  atender,
  alDudar,
}: {
  chat: Chat;
  asistente: string;
  /** Si el resumen del cliente está al lado. null: aquí no hay lugar para él y se abre encima. */
  resumen: boolean | null;
  alResumen: () => void;
  /** Abre «Ya lo atendí». */
  atender: () => void;
  /** Archivar puede contestar con una pregunta. */
  alDudar: (duda: { texto: string; seguir: string }) => void;
}) {
  const { id, cliente, quien } = chat;
  const persona = aQuien(cliente);
  const telefono = telefonoBonito(cliente.telefono);
  const volver = useVolver({ href: RUTA_CHATS, texto: "Chats" });
  const llamar = telefonoE164(cliente.telefono);
  const espera = quien.valor === "hablar" || !!chat.sinContestar;
  const agendar = `/panel/agenda/nueva?${new URLSearchParams({ cliente: cliente.id, ...(chat.casa && { casa: chat.casa.id }), conversacion: id })}`;

  const tomarlo = useAccion();
  const devolverlo = useAccion();
  const archivarlo = useAccion();
  const conDeshacer = { alDeshacer: deshacerChat };
  // Se ve el cambio apenas toca, sin esperar al servidor.
  const lleva = tomarlo.ocupado ? "tu" : devolverlo.ocupado || quien.valor === "sola" || quien.valor === "propone" ? "patty" : "tu";
  const cambiando = tomarlo.ocupado || devolverlo.ocupado;

  return (
    <header className="u-chat-cabeza">
      <div className="u-chat-cabeza-quien">
        <Link href={volver.href} className="u-boton-icono u-chat-volver" aria-label={`Volver: ${volver.texto}`} scroll={false}>
          <IconoAtras tamano={22} />
        </Link>
        <FotoRedonda nombre={cliente.nombre} telefono={cliente.telefono} />
        <div className="u-chat-cabeza-nombres">
          <h1 className="u-chat-cabeza-nombre">
            <EnlaceRapido href={`/panel/clientes/${cliente.id}`} className="u-chat-cabeza-enlace" title={`Abrir la ficha de ${persona}`}>
              {cliente.nombre ?? telefono}
            </EnlaceRapido>
          </h1>
          <p className="u-chat-cabeza-detalle">
            <ChipEtapa etapa={cliente.etapa} />
            {cliente.nombre && <span className="u-chat-cabeza-telefono">{telefono}</span>}
          </p>
        </div>
      </div>

      <div className="u-chat-cabeza-botones">
        {llamar && (
          <a href={`tel:${llamar}`} className="u-boton-icono" aria-label={`Llamar a ${persona}`} title="Llamar">
            <IconoTelefono tamano={20} />
          </a>
        )}
        <EnlaceWhatsApp telefono={cliente.telefono} campo={CAJA} className="u-boton-icono u-chat-desde-640" title="Abrir en tu WhatsApp">
          <IconoChats tamano={20} />
          <span className="u-oculto">Abrir el chat de {persona} en tu WhatsApp</span>
        </EnlaceWhatsApp>
        <Link href={agendar} className="u-boton-icono u-chat-desde-440" aria-label={`Agendarle una visita a ${persona}`} title="Agendar una visita">
          <IconoAgenda tamano={20} />
        </Link>
        <button type="button" className="u-chat-patty" aria-label={`Pregúntale a ${asistente}`} title={`Pregúntale a ${asistente}`} data-patty="chat-preguntar" onClick={() => abrirPatty()}>
          <PattyDibujo estado="quieta" />
        </button>
        <button type="button" className="u-boton-icono u-chat-resumen-boton" aria-pressed={resumen ?? undefined} aria-label={`Resumen de ${persona}`} title={resumen ? "Esconder el resumen" : "Ver el resumen"} onClick={alResumen}>
          <IconoInfo tamano={20} />
        </button>
        <Menu boton={<IconoMas tamano={20} />} etiqueta={`Más de ${persona}`} className="u-boton-icono">
          <span className="u-chat-hasta-440">
            <OpcionMenu Icono={IconoAgenda} href={agendar}>
              Agendar una visita
            </OpcionMenu>
          </span>
          <span className="u-chat-hasta-640">
            <EnlaceWhatsApp telefono={cliente.telefono} campo={CAJA} className="u-menu-opcion">
              <IconoChats tamano={19} />
              <span className="u-menu-texto">Abrir en tu WhatsApp</span>
            </EnlaceWhatsApp>
          </span>
          <span className="u-chat-en-telefono">
            <OpcionMenu Icono={IconoInfo} alTocar={alResumen}>
              Resumen de {persona}
            </OpcionMenu>
          </span>
          <OpcionMenu Icono={IconoPersonas} href={`/panel/clientes/${cliente.id}`}>
            Abrir su ficha
          </OpcionMenu>
          <OpcionMenu Icono={IconoAsistente} alTocar={() => abrirPatty(`¿Cómo sigo con ${cliente.nombre ?? telefono}?`)}>
            Pedirle consejo a {asistente}
          </OpcionMenu>
          {espera && (
            <OpcionMenu Icono={IconoCheck} alTocar={atender}>
              Ya lo atendí
            </OpcionMenu>
          )}
          {quien.valor !== "cerrado" && (
            <OpcionMenu Icono={IconoDocumento} alTocar={() => archivarlo.hacer(conDuda(archivar, alDudar), { conversacion: id }, conDeshacer)} detalle="Vuelve a la lista si te escribe">
              Archivar
            </OpcionMenu>
          )}
        </Menu>
      </div>

      <div className="u-chat-contesta" data-quien={quien.valor}>
        {quien.valor === "hablar" ? (
          <button type="button" className="u-boton" data-tamano="chico" onClick={atender}>
            Ya lo atendí
          </button>
        ) : quien.valor === "cerrado" ? (
          <BotonAccion accion={deshacerChat} datos={{ conversacion: id, estado: "abierta" }} chico pendiente="Un momento…">
            Sacarlo del archivo
          </BotonAccion>
        ) : (
          <div className="u-segmento" role="group" aria-label={`Quién le contesta a ${persona}`} aria-busy={cambiando}>
            <button type="button" className="u-segmento-opcion" aria-pressed={lleva === "patty"} disabled={cambiando} onClick={() => lleva === "tu" && devolverlo.hacer(devolver, { conversacion: id }, conDeshacer)}>
              <span className="u-chat-contesta-nombre">{nombreChico(asistente)}</span>
            </button>
            <button type="button" className="u-segmento-opcion" aria-pressed={lleva === "tu"} disabled={cambiando} onClick={() => lleva === "patty" && tomarlo.hacer(tomar, { conversacion: id }, conDeshacer)}>
              Tú
            </button>
          </div>
        )}
        <p className="u-chat-contesta-dice">{quien.dice}</p>
      </div>
    </header>
  );
}
