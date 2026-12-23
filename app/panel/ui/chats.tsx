import { telefonoBonito } from "@/lib/crm/perfil";
import type { ChatEnLista, EstadoChat } from "@/lib/panel/bandeja-reglas";
import type { Entrega } from "@/lib/panel/chat-reglas";
import { IconoAlerta, IconoCheck, IconoDobleCheck } from "../iconos";
import { EnlaceRapido } from "./enlace-rapido";
import { Chip, FotoRedonda, type Tono } from "./piezas";

// Lo que comparten Inicio y Chats: en qué está un chat, si le llegó lo último que se le escribió y el renglón de Inicio.

export const NOMBRE_ESTADO_CHAT: Record<EstadoChat, { texto: string; corto?: string; tono: Tono } | null> = {
  hablar: { texto: "Quiere hablar contigo", corto: "Te busca", tono: "rojo" },
  sin_contestar: { texto: "Sin contestar", tono: "rojo" },
  respuesta: { texto: "Respuesta lista", corto: "Por revisar", tono: "ambar" },
  tuyo: { texto: "Lo llevas tú", corto: "Tuyo", tono: "azul" },
  // Lo normal no lleva etiqueta: así se ven las que importan.
  asistente: null,
  cerrado: { texto: "Archivado", tono: "gris" },
};

export function ChipChat({ estado }: { estado: EstadoChat }) {
  const e = NOMBRE_ESTADO_CHAT[estado];
  return e ? (
    <Chip tono={e.tono} punto>
      {e.corto ? (
        <>
          <span className="u-solo-pc">{e.texto}</span>
          <span className="u-solo-tel">{e.corto}</span>
        </>
      ) : (
        e.texto
      )}
    </Chip>
  ) : null;
}

const ENTREGA: Record<Entrega, { dice: string; Icono: typeof IconoCheck }> = {
  enviado: { dice: "Enviado", Icono: IconoCheck },
  entregado: { dice: "Le llegó", Icono: IconoDobleCheck },
  leido: { dice: "Lo leyó", Icono: IconoDobleCheck },
  fallido: { dice: "No le llegó", Icono: IconoAlerta },
};

/** Los vistos de WhatsApp. `enLista`: pegada a lo último que se dijo. */
export function MarcaEntrega({ entrega, enLista = false }: { entrega: Entrega; enLista?: boolean }) {
  const { dice, Icono } = ENTREGA[entrega];
  return (
    <span className="u-chat-entrega" data-entrega={entrega} data-lista={enLista ? "si" : undefined} role="img" aria-label={dice} title={enLista ? undefined : dice}>
      <Icono tamano={16} />
    </span>
  );
}

export function FilaChat({ chat, cuando, actual = false }: { chat: ChatEnLista; cuando: string; actual?: boolean }) {
  const { contacto, ultimo } = chat;
  const urge = chat.estado === "hablar" || chat.estado === "sin_contestar" || chat.estado === "respuesta";
  return (
    <li className="u-lista-item">
      <EnlaceRapido href={`/panel/conversaciones/${chat.id}`} className="u-fila u-chat-fila" aria-current={actual ? "page" : undefined}>
        <FotoRedonda nombre={contacto.nombre} telefono={contacto.telefono} />
        <span className="u-fila-texto">
          <span className="u-chat-renglon">
            <span className="u-fila-titulo">{contacto.nombre ?? telefonoBonito(contacto.telefono)}</span>
            <span className="u-chat-cuando" data-urge={urge ? "si" : undefined}>
              {cuando}
            </span>
          </span>
          <span className="u-chat-renglon">
            <span className="u-fila-detalle">
              {ultimo?.direccion === "saliente" && ultimo.estado_entrega && <MarcaEntrega entrega={ultimo.estado_entrega} enLista />}
              {chat.vista}
            </span>
            <ChipChat estado={chat.estado} />
          </span>
        </span>
      </EnlaceRapido>
    </li>
  );
}
