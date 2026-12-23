import type { Metadata } from "next";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { leerHuella, leerLista } from "../datos";
import { ChatsAlDia } from "../huella-lista";
import { Reposo } from "./reposo";

export const metadata: Metadata = { title: "Chats" };

/** Los chats sin ninguno abierto. En el teléfono solo se ve la lista, que pone el layout; en la computadora, al lado, por quién empezar. */
export default async function PaginaChats() {
  const [{ corredor }, chats, huella] = await Promise.all([sesionConCorredor(), leerLista(), leerHuella()]);
  return (
    <div className="u-chat-reposo">
      {/* Si no se pudo leer, ya lo dice la lista. */}
      {chats && <Reposo chats={chats} ahora={new Date()} zona={corredor.zona_horaria} asistente={corredor.nombre_asistente ?? "Patty"} />}
      <ChatsAlDia lista={huella} />
    </div>
  );
}
