import { conPunto, etiquetaHorario } from "./formato";

// Lo que el panel le manda al cliente sobre su visita. Aparte y puro: la pantalla lo muestra antes de enviarlo y es el mismo texto
// que sale. Mientras el cliente no haya dicho que sí se le propone y se le pregunta; «Le confirmo» es solo para lo ya acordado.

export type QueDecir = "proponer" | "agendar_confirmada" | "confirmar" | "mover" | "cancelar";

export interface DatosMensaje {
  inicio: Date;
  /** Al mover: la hora que tenía. */
  antes?: Date;
  casa: string | null;
  /** Zona horaria del corredor. */
  zona: string;
  /** Quién lo va a estar esperando (el nombre de contacto del corredor). */
  quien: string;
}

export function mensajeVisita(que: QueDecir, { inicio, antes, casa, zona, quien }: DatosMensaje): string {
  const cuando = etiquetaHorario(inicio, zona);
  const paraVer = casa ? ` para ver ${casa}` : "";
  switch (que) {
    case "proponer":
      return `${conPunto(`Le propongo la visita${paraVer} el ${cuando}`)} ¿Le queda bien?`;
    case "agendar_confirmada":
      return `${conPunto(`Le confirmo su visita${paraVer} el ${cuando}`)} ${quien} le estará esperando.`;
    case "confirmar":
      return conPunto(`Le confirmo su visita del ${cuando}`);
    case "mover":
      return `${conPunto(`Le escribo para cambiar su visita${casa ? ` a ${casa}` : ""}: ${antes ? `en vez del ${etiquetaHorario(antes, zona)}, ` : ""}sería el ${cuando}`)} ¿Le queda bien?`;
    case "cancelar":
      return `${conPunto(`Le escribo para avisarle que la visita del ${cuando} queda cancelada`)} Con gusto buscamos otro día.`;
  }
}

const DE_VISITA = /^Le (propongo|confirmo|escribo para (cambiar|avisarle)) /;

/**
 * ¿Ya se le confirmó esa hora? `textos`: lo que se le ha escrito, lo más reciente primero. Cuenta lo último que se le dijo de esa
 * hora: si después se le habló de cambiarla, hay que volver a confirmársela.
 */
export function yaSeLeConfirmo(textos: string[], inicio: Date, zona: string): boolean {
  const cuando = etiquetaHorario(inicio, zona);
  return textos.find((t) => DE_VISITA.test(t) && t.includes(cuando))?.startsWith("Le confirmo") ?? false;
}
