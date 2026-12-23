import type { Metadata } from "next";
import { huellasDe } from "@/lib/panel/chat";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { AlDia } from "../al-dia";
import { leerLista } from "../datos";
import { Reposo } from "./reposo";

export const metadata: Metadata = { title: "Chats" };

/** Los chats sin ninguno abierto. En el teléfono solo se ve la lista, que pone el layout; en la computadora, al lado, por quién empezar. */
export default async function PaginaChats() {
  const { supabase, corredor } = await sesionConCorredor();
  const [chats, huellas] = await Promise.all([leerLista(), huellasDe(supabase, corredor.id, null)]);
  return (
    <div className="u-chat-reposo">
      {/* Si no se pudo leer, ya lo dice la lista. */}
      {chats && <Reposo chats={chats} ahora={new Date()} zona={corredor.zona_horaria} asistente={corredor.nombre_asistente ?? "Patty"} />}
      <AlDia chat={null} huellas={huellas} />
    </div>
  );
}
