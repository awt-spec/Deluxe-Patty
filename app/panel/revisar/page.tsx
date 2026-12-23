import type { Metadata } from "next";
import { atencionDe } from "@/lib/panel/atencion";
import { huellasDe } from "@/lib/panel/chat";
import { porRevisar } from "@/lib/panel/pendientes";
import { propuestasDe } from "@/lib/panel/propuestas";
import { resumenRevisar } from "@/lib/panel/revisar-reglas";
import { sesionConCorredor } from "@/lib/panel/sesion";
import { createAdminClient } from "@/lib/supabase/admin";
import { aprobar, atendido, descartar, deshacerChat, escribir, yoLeEscribo } from "../conversaciones/acciones";
import { AlDia } from "../conversaciones/al-dia";
import { CasasParaClientes } from "../propuestas";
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
  const [cola, propuestas, huellas, avisos] = await Promise.all([
    porRevisar(supabase, corredor, { chat: typeof chat === "string" ? chat : null, ahora }),
    propuestasDe(supabase, createAdminClient(), corredor.id, ahora),
    huellasDe(supabase, corredor.id, null),
    atencionDe(supabase, corredor),
  ]);
  const sinContestar = avisos.filter((a) => a.tipo === "sin_contestar").length;

  return (
    <>
      <AlDia chat={null} huellas={huellas} />
      <Vistas
        resumen={resumenRevisar({ esperan: cola.total, sinContestar, casas: [] })}
        esperan={cola.total}
        casas={new Set(propuestas.map((p) => p.casa.id)).size}
        porRevisar={
          <PorRevisar
            tarjetas={cola.tarjetas}
            total={cola.total}
            elegida={cola.elegida}
            yaNoEspera={cola.yaNoEspera}
            nada={cola.tarjetas.length ? null : <Nada avisos={avisos} casas={[]} />}
            ahora={ahora.toISOString()}
            zona={corredor.zona_horaria}
            asistente={corredor.nombre_asistente ?? "Patty"}
            acciones={{ aprobar, atendido, descartar, deshacer: deshacerChat, escribir, yoLeEscribo }}
          />
        }
        paraClientes={<CasasParaClientes propuestas={propuestas} corredor={corredor} volver="/panel/revisar" />}
      />
    </>
  );
}
