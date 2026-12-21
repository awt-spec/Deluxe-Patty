import type { NextRequest } from "next/server";
import { enviarRecordatorios } from "@/lib/agenda/recordatorios";
import { preguntarPorVisitas } from "@/lib/agenda/seguimiento-visitas";
import { dependencias } from "@/lib/asistente/dependencias";
import { avisarSinRespuesta } from "@/lib/asistente/sin-respuesta";
import { tareaProgramada } from "@/lib/monitoreo/cron";

export const runtime = "nodejs";
export const maxDuration = 60;

// Vercel Cron llama cada hora (vercel.json) con Authorization: Bearer $CRON_SECRET: recordatorios de las visitas
// que vienen y, de las que ya terminaron, "¿Cómo te fue?" al corredor. Además, los chats donde un cliente quedó sin
// respuesta (la función se cortó a medias) se le avisan al corredor.
export function GET(req: NextRequest) {
  return tareaProgramada(req, "recordatorios", async () => {
    const deps = dependencias();
    // Cada tarea por su lado: si una se cae, las otras corren igual (sobre todo la red de seguridad de chats sin
    // respuesta). Al final, si alguna se cayó, el cron termina en error para que avise a soporte.
    const caidas: unknown[] = [];
    const aparte = async <T,>(tarea: () => Promise<T>): Promise<T | null> => {
      try {
        return await tarea();
      } catch (error) {
        caidas.push(error);
        return null;
      }
    };
    const recordatorios = await aparte(() => enviarRecordatorios(deps));
    const seguimiento = await aparte(() => preguntarPorVisitas(deps));
    const sinRespuesta = await aparte(() => avisarSinRespuesta(deps));
    if (caidas.length > 0) throw caidas[0];
    return {
      enviados: recordatorios?.enviados ?? 0,
      fallidos: (recordatorios?.fallidos ?? 0) + (seguimiento?.fallidos ?? 0),
      seguimiento,
      sinRespuesta,
    };
  });
}
