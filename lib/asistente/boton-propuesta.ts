import { clavePropuesta, botonesPropuesta, leerIdPropuesta, type AccionPropuesta } from "../crm/propuestas";
import type { Intencion, Propiedad } from "../datos/tipos";
import { errorSeguro } from "../monitoreo/errores";
import { armarAviso } from "../whatsapp/formato";
import type { MensajeBotones } from "../whatsapp/interactivo";
import { proponerVisitaDeCasa, type ResultadoAgenda } from "./agenda";
import type { Contexto } from "./contexto";
import { mandarFotosQueFaltan } from "./fotos-casa";

// El cliente tocó un botón de una propuesta de casa ("prop:<casa>:<ver|fotos|no>"). Todo lo decide el código: no se llama
// al modelo. La casa se vuelve a buscar entre las del corredor (activas o reservadas); si no está, el id no sirve y el
// mensaje sigue el flujo normal con el título del botón como texto.

const MINUTOS_MARCA = 30 * 24 * 60;

export const TEXTO_NO_GRACIAS = "Gracias por avisarme. Si te interesa algo distinto, cuéntame y te busco opciones.";

export interface ResultadoBoton {
  accion: AccionPropuesta;
  intencion: Intencion;
  /** Qué pasó, con la forma que ya usa el flujo de agenda (`escalar` lleva el aviso para el corredor). */
  resultado: ResultadoAgenda;
}

/** Pregunta corta con "Quiero verla" (y "No, gracias"); en texto plano va sin las opciones numeradas. */
function preguntaVerla(casaId: string, cuerpo: string): MensajeBotones {
  const [ver, , no] = botonesPropuesta(casaId);
  return { tipo: "botones", cuerpo, botones: [ver, no], textoAlterno: cuerpo };
}

/** null si el id no es de una propuesta o la casa no es de este corredor / no está disponible. */
export async function atenderBotonPropuesta(
  ctx: Contexto,
  entrada: { contactoId: string; nombreCliente: string },
  idBoton: string,
): Promise<ResultadoBoton | null> {
  const leido = leerIdPropuesta(idBoton);
  if (!leido) return null;
  const { corredor, deps } = ctx;

  if (leido.accion === "ver") {
    const resultado = await proponerVisitaDeCasa(ctx, entrada, leido.casaId);
    return resultado ? { accion: "ver", intencion: "agendar_visita", resultado } : null;
  }

  const casa: Propiedad | undefined = (await deps.repo.propiedadesActivas(corredor.id)).find((p) => p.id === leido.casaId);
  if (!casa) return null;

  if (leido.accion === "no") {
    const borrador = await ctx.responderCliente(TEXTO_NO_GRACIAS, "consulta_propiedad");
    // Queda "no es para este cliente" (la misma marca del panel) y una línea en su Historia, una sola vez.
    if (await ctx.unaVez(clavePropuesta("no", corredor.id, entrada.contactoId, casa.id), MINUTOS_MARCA)) {
      try {
        await deps.repo.anotarActividad(corredor.id, entrada.contactoId, "mensaje", `No le interesó ${casa.titulo.trim()} (${casa.codigo})`, "asistente");
      } catch (e) {
        ctx.log("error_historia_propuesta", { corredorId: corredor.id, error: errorSeguro(e) });
      }
    }
    return { accion: "no", intencion: "consulta_propiedad", resultado: { tipo: "respondido", borrador } };
  }

  // "Más fotos"
  const titulo = casa.titulo.trim();
  if (!corredor.respuesta_automatica) {
    // En piloto en sombra las fotos no salen solas: queda el borrador de texto y el corredor las manda desde el chat.
    const borrador = await ctx.responderCliente(`Con gusto, le comparto más fotos de ${titulo}.`, "consulta_propiedad");
    await ctx.avisarCorredor(
      armarAviso({
        titulo: `Un cliente pidió más fotos de ${titulo}`,
        porQue: "tocó «Más fotos» en la propuesta",
        queHacer: "mándaselas desde el chat",
        telefono: ctx.telefonoCliente,
      }),
    );
    return { accion: "fotos", intencion: "consulta_propiedad", resultado: { tipo: "respondido", borrador } };
  }
  const { estado, enviadas } = await mandarFotosQueFaltan(ctx, casa);
  // Otro toque idéntico en curso o que acaba de fallar: no se le dice nada nuevo al cliente.
  if (estado === "repetido") return { accion: "fotos", intencion: "consulta_propiedad", resultado: { tipo: "respondido", borrador: false } };
  if (estado === "fallo") {
    // Había fotos por mandar y WhatsApp no las aceptó: lo ve el corredor.
    return {
      accion: "fotos",
      intencion: "consulta_propiedad",
      resultado: {
        tipo: "escalar",
        aviso: armarAviso({
          titulo: `No pude mandar más fotos de ${titulo}`,
          porQue: "WhatsApp no aceptó las fotos",
          queHacer: "mándaselas desde el chat",
          telefono: ctx.telefonoCliente,
        }),
      },
    };
  }
  const cuerpo =
    estado === "ya"
      ? "Ya te las mandé arriba. ¿Te gustaría verla en persona?"
      : enviadas > 0
        ? "¿Te gustaría verla en persona?"
        : `Esas son todas las fotos que tengo de ${titulo}. ¿Te gustaría verla en persona?`;
  const borrador = await ctx.responderInteractivo(preguntaVerla(casa.id, cuerpo), "consulta_propiedad");
  return { accion: "fotos", intencion: "consulta_propiedad", resultado: { tipo: "respondido", borrador } };
}
