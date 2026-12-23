import type { Metadata } from "next";
import { yaPaso } from "@/lib/agenda/revisar-hora";
import { esHora, fechaDeIso, fechaIso, fechaLocal, instanteLocal } from "@/lib/agenda/tiempo";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { nuevoEnvio } from "@/lib/panel/una-vez";
import { casasParaElegir, clienteDelChat, clientesParaElegir, horasParaElegirDe, visitasPorDelante } from "@/lib/panel/visita-datos";
import { Cabecera, Nota, Pagina } from "../../ui/piezas";
import { claveDeHoras, duraciones } from "../visita/duraciones";
import { Agendar } from "./agendar";
import "../visita/agendar.css";

// Agendar una visita. Se llega desde una hora libre del calendario (trae el día y la hora), desde la ficha de un cliente o de una casa, o
// desde un chat (`conversacion`: el cliente es el de ese chat, y al terminar se vuelve a él).

export const metadata: Metadata = { title: "Agendar visita" };

const ES_ID = /^[0-9a-f-]{36}$/;
interface Parametros {
  cliente?: string;
  casa?: string;
  fecha?: string;
  hora?: string;
  minutos?: string;
  conversacion?: string;
}

export default async function NuevaVisita({ searchParams }: { searchParams: Promise<Parametros> }) {
  const q = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria;
  const ahora = new Date();
  const hoy = fechaIso(fechaLocal(ahora, zona));
  const chat = q.conversacion && ES_ID.test(q.conversacion) ? q.conversacion : null;
  const [clientes, casas, porDelante, delChat] = await Promise.all([
    clientesParaElegir(supabase, corredor),
    casasParaElegir(supabase, corredor, [q.casa]),
    visitasPorDelante(supabase, corredor, ahora),
    chat ? clienteDelChat(supabase, corredor, chat) : null,
  ]);

  const pedido = q.cliente ?? delChat;
  const cliente = clientes.find((c) => c.id === pedido) ?? null;
  // Sin casa en el enlace, la que le interesa a ese cliente.
  const casa = casas.find((c) => c.id === (q.casa ?? cliente?.interes)) ?? null;
  const minutos = Math.min(240, Math.max(15, Math.round(Number(q.minutos)) || corredor.duracion_visita_min));
  // Un día o una hora que ya pasó, o que no existe, no se propone.
  const dia = q.fecha && fechaDeIso(q.fecha) && q.fecha >= hoy ? q.fecha : null;
  const inicio = dia && q.hora && esHora(q.hora) ? instanteLocal(dia, q.hora, zona) : null;
  const hora = inicio && !yaPaso(inicio, ahora) ? q.hora! : "";
  const horas = await horasParaElegirDe(corredor, { casa, minutos, fecha: dia, ahora });

  return (
    <Pagina className="u-visita-agendar">
      <Cabecera migas={[{ texto: "Agenda", href: "/panel/agenda" }, { texto: "Agendar visita" }]} titulo="Agendar visita" />
      {pedido && !cliente && <Nota tono="ambar">Ese cliente ya no está en tu lista: elige con quién es la visita.</Nota>}
      {q.casa && !casa && <Nota tono="ambar">Esa casa ya no está en Mis casas: elige cuál va a ver.</Nota>}
      <Agendar
        clientes={clientes}
        casas={casas}
        porDelante={porDelante}
        inicial={{ cliente: cliente?.id ?? "", casa: casa?.id ?? "", fecha: hora ? dia! : "", hora, minutos }}
        horas={{ clave: claveDeHoras(casa?.id ?? "", minutos), datos: horas }}
        dia={dia}
        duraciones={duraciones(minutos, corredor.duracion_visita_min)}
        envio={nuevoEnvio()}
        zona={zona}
        contacto={corredor.nombre_contacto}
        hoy={hoy}
        ahora={ahora.toISOString()}
        volverA={chat && delChat ? `/panel/conversaciones/${chat}` : null}
      />
    </Pagina>
  );
}
