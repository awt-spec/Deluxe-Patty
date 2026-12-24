import type { Metadata } from "next";
import { diaDe, leerPedido, tituloDePestana } from "@/lib/panel/agenda-vista";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { Pantalla } from "./pantalla";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const [q, { corredor }] = await Promise.all([searchParams, sesionConCorredor()]);
  const hoy = diaDe(new Date(), corredor.zona_horaria);
  return { title: tituloDePestana(leerPedido(q, hoy), hoy, corredor.zona_horaria) };
}

export default async function PaginaAgenda({ searchParams }: Props) {
  const [q, { supabase, corredor }] = await Promise.all([searchParams, sesionConCorredor()]);
  const ahora = new Date();
  const hoy = diaDe(ahora, corredor.zona_horaria);
  return <Pantalla supabase={supabase} corredor={corredor} pedido={leerPedido(q, hoy)} ahora={ahora} hoy={hoy} aviso={[q.aviso].flat()[0]} />;
}
