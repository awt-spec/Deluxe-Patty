import { ChipChat } from "../../ui/chats";
import { EnlaceRapido } from "../../ui/enlace-rapido";
import { BotonEnlace, FotoRedonda, Tarjeta, Vacio } from "../../ui/piezas";
import { IconoCheck } from "../../iconos";
import { telefonoBonito } from "@/lib/crm/perfil";
import { haceRato } from "@/lib/panel/atencion-reglas";
import { repartirChats, type ChatEnLista } from "@/lib/panel/bandeja-reglas";
import { aQuien } from "@/lib/panel/chat-reglas";
import { direccionDeChat } from "../lista-reglas";

const CUANTOS = 5;

/** Lo que hay al lado de la lista cuando no se ha abierto ningún chat (computadora): por quién empezar. */
export function Reposo({ chats, ahora, zona, asistente }: { chats: ChatEnLista[]; ahora: Date; zona: string; asistente: string }) {
  const { esperan } = repartirChats(chats);
  const [primero] = esperan;
  if (!primero)
    return (
      <div className="u-chat-reposo-caja">
        <Vacio Icono={IconoCheck} titulo="Estás al día" accion={<BotonEnlace href="/panel">Ver tu día en Inicio</BotonEnlace>}>
          {chats.length > 0 ? `Nadie espera respuesta tuya. Abre un chat para ver qué le contestó ${asistente}.` : `Cuando un cliente le escriba a ${asistente} por WhatsApp, lo ves aquí.`}
        </Vacio>
      </div>
    );
  return (
    <div className="u-chat-reposo-caja">
      <Tarjeta
        titulo={esperan.length === 1 ? "Un cliente espera respuesta tuya" : `${esperan.length} clientes esperan respuesta tuya`}
        apoyo={esperan.length > CUANTOS ? `Estos ${CUANTOS} son los que más llevan esperando` : "Primero quien más lleva esperando"}
        sinRelleno
        pie={
          <div className="u-chat-reposo-botones">
            <BotonEnlace href={direccionDeChat(primero.id)} tipo="primario">
              {esperan.length === 1 ? "Abrir el chat de" : "Empezar por"} {aQuien(primero.contacto)}
            </BotonEnlace>
            {esperan.length > 1 && <BotonEnlace href="/panel/revisar">Verlos de uno en uno</BotonEnlace>}
          </div>
        }
      >
        <ul className="u-chat-turnos">
          {esperan.slice(0, CUANTOS).map((c) => (
            <li key={c.id} className="u-chat-turnos-uno">
              <EnlaceRapido href={direccionDeChat(c.id)} className="u-chat-turno" scroll={false}>
                <FotoRedonda nombre={c.contacto.nombre} telefono={c.contacto.telefono} />
                <span className="u-chat-turno-texto">
                  <span className="u-chat-turno-nombre">{c.contacto.nombre ?? telefonoBonito(c.contacto.telefono)}</span>
                  <span className="u-chat-turno-dicho">{c.vista}</span>
                </span>
                <span className="u-chat-turno-lado">
                  <ChipChat estado={c.estado} />
                  {haceRato(c.sinContestar?.desde ?? c.cuando, ahora, zona)}
                </span>
              </EnlaceRapido>
            </li>
          ))}
        </ul>
      </Tarjeta>
    </div>
  );
}
