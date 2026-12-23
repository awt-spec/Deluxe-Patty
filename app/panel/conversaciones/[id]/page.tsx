import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { telefonoBonito } from "@/lib/crm/perfil";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { ChatAbierto } from "../chat";
import { leerCasas, leerChat, leerHuella } from "../datos";
import { Ficha, FichaCargando, OtrosLaQuieren } from "../ficha";
import { nombreChico } from "../lista-reglas";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const cliente = (await leerChat((await params).id))?.cliente;
  return { title: cliente ? (cliente.nombre ?? telefonoBonito(cliente.telefono)) : "Chat" };
}

/** Donde el navegador sabe, el teclado del teléfono achica la pantalla en vez de taparla: la cabecera y la caja se quedan a la vista. */
export const viewport: Viewport = { interactiveWidget: "resizes-content" };

export default async function PaginaChat({ params }: Props) {
  const { id } = await params;
  const [{ corredor }, chat, lista] = await Promise.all([sesionConCorredor(), leerChat(id), leerHuella()]);
  if (!chat) notFound();
  // De un nombre larguísimo, el primero: entero le quita dos renglones a la conversación en el teléfono.
  const completo = corredor.nombre_asistente ?? "Patty";
  const asistente = nombreChico(completo);
  return (
    <ChatAbierto
      // Cada chat con lo suyo: lo traído con «Ver anteriores», los archivos elegidos y las ventanas no pasan de uno a otro.
      key={chat.id}
      chat={{ ...chat, quien: { ...chat.quien, dice: chat.quien.dice.replace(completo, asistente) } }}
      lista={lista}
      ahora={new Date().toISOString()}
      zona={corredor.zona_horaria}
      asistente={asistente}
      // No se esperan: el chat abre ya y ellas llegan después.
      casas={leerCasas(chat.cliente.id)}
      otros={
        <Suspense fallback={null}>
          <OtrosLaQuieren id={chat.id} />
        </Suspense>
      }
      ficha={
        <Suspense fallback={<FichaCargando />}>
          <Ficha id={chat.id} />
        </Suspense>
      }
    />
  );
}
