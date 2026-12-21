import type { Dependencias } from "../asistente/procesar";
import { conPunto, etiquetaHorario } from "./formato";
import { errorSeguro } from "../monitoreo/errores";
import { avisarAlCorredor } from "../asistente/contexto";
import { armarAviso } from "../whatsapp/formato";
import { codigoWhatsApp, esErrorDeConfiguracion, esErrorTransitorio, ErrorWhatsApp, porQueNoLlego } from "../whatsapp/enviar";

const HORA = 60 * 60_000;

export interface ResumenRecordatorios {
  enviados: number;
  fallidos: number;
}

/**
 * Manda el recordatorio de las visitas de las próximas 24 horas. Corre cada hora (Vercel Cron).
 * Solo recuerda citas agendadas con más de un día y medio de anticipación: a las demás no se les
 * prometió recordatorio al confirmarlas.
 *
 * Sale también en piloto en sombra (respuesta_automatica = false): es una plantilla fija armada por el código, y en
 * sombra una cita solo existe si el corredor la aprobó o la agendó él. Si el envío falla por algo pasajero, la cita se
 * desmarca y la próxima corrida lo reintenta; si falla por algo permanente, se le avisa al corredor para que le
 * escriba él (y, si es la cuenta o la plantilla, a soporte).
 */
export async function enviarRecordatorios(
  deps: Pick<Dependencias, "repo" | "whatsapp" | "plantillaRecordatorio" | "registrar" | "ahora"> &
    Partial<Pick<Dependencias, "plantillaAviso">>,
): Promise<ResumenRecordatorios> {
  const ahora = deps.ahora?.() ?? new Date();
  const log = deps.registrar ?? ((evento, datos) => console.info(JSON.stringify({ evento, ...datos })));
  const citas = await deps.repo.citasParaRecordar(new Date(ahora.getTime() + 2 * HORA), new Date(ahora.getTime() + 24 * HORA));

  const resumen = { enviados: 0, fallidos: 0 };
  for (const cita of citas) {
    if (cita.inicio.getTime() - cita.creada.getTime() < 36 * HORA) continue;
    // Se marca antes de enviar: si dos ejecuciones se cruzan, solo una manda el recordatorio.
    if (!(await deps.repo.marcarRecordatorio(cita.corredor_id, cita.id))) continue;

    const cuando = etiquetaHorario(cita.inicio, cita.zona_horaria);
    const propiedad = cita.propiedad_titulo ?? "la propiedad";
    let waId: string;
    try {
      waId = await deps.whatsapp.plantilla(cita.phone_number_id, cita.telefono, deps.plantillaRecordatorio, [
        cita.nombre_contacto,
        cuando,
        propiedad,
      ]);
    } catch (error) {
      await noSalio(deps, log, resumen, cita, cuando, error);
      continue;
    }
    // Ya salió: lo que falle de aquí en adelante (guardar el mensaje, sumar el uso) se registra, pero el recordatorio
    // queda marcado. Si se desmarcara, el cliente lo recibiría otra vez la hora siguiente.
    resumen.enviados++;
    try {
      const conversacionId =
        cita.conversacion_id ?? (await deps.repo.conversacionActiva(cita.corredor_id, cita.contacto_id)).id;
      await deps.repo.guardarMensaje({
        corredor_id: cita.corredor_id,
        conversacion_id: conversacionId,
        direccion: "saliente",
        autor: "sistema",
        tipo: "plantilla",
        contenido: conPunto(`Recordatorio de visita con ${cita.nombre_contacto} el ${cuando} para ver ${propiedad}`),
        wa_message_id: waId,
        estado_entrega: "enviado",
      });
      await deps.repo.registrarUso(cita.corredor_id, { mensajesSalientes: 1 });
    } catch (error) {
      log("error_recordatorio_guardar", { corredorId: cita.corredor_id, citaId: cita.id, error: errorSeguro(error) });
    }
  }
  return resumen;
}

/** El recordatorio no salió: lo pasajero se desmarca para la próxima corrida; lo permanente se le avisa al corredor. */
async function noSalio(
  deps: Parameters<typeof enviarRecordatorios>[0],
  log: NonNullable<Dependencias["registrar"]>,
  resumen: ResumenRecordatorios,
  cita: Awaited<ReturnType<Dependencias["repo"]["citasParaRecordar"]>>[number],
  cuando: string,
  error: unknown,
): Promise<void> {
  resumen.fallidos++;
  const codigo = codigoWhatsApp(error);
  log("error_recordatorio", { corredorId: cita.corredor_id, citaId: cita.id, codigo, error: errorSeguro(error) });
  if (esErrorDeConfiguracion(codigo, error instanceof ErrorWhatsApp ? error.status : undefined)) {
    log("error_whatsapp_config", { corredorId: cita.corredor_id, codigo });
  }
  if (esErrorTransitorio(error) && deps.repo.desmarcarRecordatorio) {
    await deps.repo.desmarcarRecordatorio(cita.corredor_id, cita.id).catch((e: unknown) =>
      log("error_recordatorio", { corredorId: cita.corredor_id, citaId: cita.id, error: errorSeguro(e) }),
    );
  } else if (deps.plantillaAviso && cita.whatsapp_corredor) {
    await avisarAlCorredor(
      { repo: deps.repo, whatsapp: deps.whatsapp, plantillaAviso: deps.plantillaAviso },
      { id: cita.corredor_id, whatsapp_corredor: cita.whatsapp_corredor, whatsapp_phone_number_id: cita.phone_number_id, activo: true },
      armarAviso({
        titulo: `No le llegó el recordatorio de visita a ${cita.nombre_cliente?.trim() || "un cliente"}`,
        porQue: porQueNoLlego(codigo),
        detalles: [`Visita: ${cuando}`],
        queHacer: "escríbele tú para confirmarla",
        telefono: cita.telefono,
      }),
      log,
    );
  }
}
