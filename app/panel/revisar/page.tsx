import type { Metadata } from "next";
import { todas } from "@/lib/datos/todas";
import { atencionDe } from "@/lib/panel/atencion";
import { huellasDe } from "@/lib/panel/chat";
import { porRevisar } from "@/lib/panel/pendientes";
import { casasConClientes } from "@/lib/panel/propuestas";
import { casasDeRevisar, nombresRepetidos, resumenRevisar } from "@/lib/panel/revisar-reglas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { aprobar, atendido, descartar, deshacerChat, escribir, yoLeEscribo } from "../conversaciones/acciones";
import { AlDia } from "../conversaciones/al-dia";
import { descartarPropuesta, deshacerPropuesta, enviarPropuesta, propuestaMandada } from "../propuestas-acciones";
import { Casas } from "./casas";
import { Nada } from "./nada";
import { PorRevisar } from "./por-revisar";
import { Vistas } from "./vistas";
import "./revisar.css";

// Revisar: a quién hay que contestarle, de uno en uno, y las casas nuevas que le sirven a algún cliente. Nada sale sin que la corredora
// lo mande.

export const metadata: Metadata = { title: "Revisar" };

export default async function Revisar({ searchParams }: { searchParams: Promise<{ chat?: string | string[] }> }) {
  const { chat } = await searchParams;
  const { supabase, corredor } = await sesionConCorredor();
  const ahora = new Date();
  const zona = corredor.zona_horaria;
  const [cola, grupos, huellas, avisos, nombres] = await Promise.all([
    porRevisar(supabase, corredor, { chat: typeof chat === "string" ? chat : null, ahora }),
    casasConClientes(supabase, createAdminClient(), corredor.id, ahora),
    huellasDe(supabase, corredor.id, null),
    atencionDe(supabase, corredor),
    todas<{ id: string; nombre: string | null }>("revisar (nombres)", (desde, hasta) =>
      supabase.from("contactos").select("id, nombre").eq("corredor_id", corredor.id).eq("es_corredor", false).not("nombre", "is", null).order("id").range(desde, hasta),
    ),
  ]);
  // Entre todos sus clientes: la otra «Natalia Quesada» puede no estar aquí, y ella igual tiene que saber a cuál le escribe.
  const repetidos = nombresRepetidos(nombres);
  const casas = casasDeRevisar(grupos, ahora, zona, repetidos);
  const sinContestar = avisos.filter((a) => a.tipo === "sin_contestar").length;

  return (
    <>
      <AlDia chat={null} huellas={huellas} />
      <Vistas
        resumen={resumenRevisar({ esperan: cola.total, sinContestar, casas })}
        esperan={cola.total}
        casas={casas.length}
        porRevisar={
          <PorRevisar
            tarjetas={cola.tarjetas}
            total={cola.total}
            elegida={cola.elegida}
            yaNoEspera={cola.yaNoEspera}
            repetidos={cola.tarjetas.map((t) => t.cliente.id).filter((id) => repetidos.has(id))}
            nada={cola.tarjetas.length ? null : <Nada avisos={avisos} casas={casas} />}
            ahora={ahora.toISOString()}
            zona={zona}
            asistente={corredor.nombre_asistente ?? "Patty"}
            acciones={{ aprobar, atendido, descartar, deshacer: deshacerChat, escribir, yoLeEscribo }}
          />
        }
        paraClientes={<Casas casas={casas} yo={corredor.nombre_contacto} acciones={{ enviar: enviarPropuesta, mandada: propuestaMandada, descartar: descartarPropuesta, deshacer: deshacerPropuesta }} />}
      />
    </>
  );
}
