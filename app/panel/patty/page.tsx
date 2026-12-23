import type { Metadata } from "next";
import { sesionConCorredor, sesionCorredor } from "@/lib/panel/sesion";
import { PattyPagina } from "../patty";

export async function generateMetadata(): Promise<Metadata> {
  const { corredor } = await sesionCorredor();
  return { title: corredor?.nombre_asistente ?? "Patty" };
}

// El chat con la asistente en su propia pantalla, con las conversaciones anteriores a la izquierda.
export default async function PaginaPatty() {
  const { corredor } = await sesionConCorredor();
  return <PattyPagina nombre={corredor.nombre_asistente ?? "Patty"} corredor={corredor.id} />;
}
