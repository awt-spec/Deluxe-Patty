import { telefonoBonito } from "@/lib/crm/perfil";
import type { ChatEnLista, EstadoChat } from "@/lib/panel/bandeja-reglas";
import { IconoDobleCheck } from "../iconos";
import { EnlaceRapido } from "./enlace-rapido";
import { Chip, FotoRedonda, type Tono } from "./piezas";

// Un chat en una lista (Inicio y Chats): foto, nombre, lo último que se dijo, hace cuánto y en qué está.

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
              {ultimo?.direccion === "saliente" && (
                <>
                  <span className="u-chat-visto" data-leido={ultimo.estado_entrega === "leido" ? "si" : undefined} aria-hidden>
                    <IconoDobleCheck tamano={16} />
                  </span>
                  <span className="u-oculto">Le escribiste: </span>
                </>
              )}
              {chat.vista}
            </span>
            <ChipChat estado={chat.estado} />
          </span>
        </span>
      </EnlaceRapido>
    </li>
  );
}
