import { diaLargo } from "../agenda/formato";

// Cancelar las visitas de un cliente que cerró o se perdió: cuáles son y cómo se le cuenta al corredor. Al cliente no se le escribe.
// Puro; lo que escribe está en app/panel/clientes/guardar.ts.

export const NO_SE_CANCELARON = "No pude cancelar sus visitas: revísalas en la agenda.";

export interface FilaVisitaDelCliente {
  id: string;
  propiedad_id: string | null;
  inicio: string;
  estado: string;
  calendario_sincronizado_at?: string | null;
  propiedades?: { titulo: string } | { titulo: string }[] | null;
}
export interface VisitaQueViene {
  id: string;
  casaId: string | null;
  inicio: string;
  estado: string;
  casa: string | null;
  /** Ya está en su Google Calendar. */
  enGoogle: boolean;
}

/** Las que todavía no empiezan. */
export function visitasQueVienen(filas: FilaVisitaDelCliente[], ahora: Date): VisitaQueViene[] {
  return filas
    .filter((v) => (v.estado === "agendada" || v.estado === "confirmada") && Date.parse(v.inicio) > ahora.getTime())
    .map((v) => ({
      id: v.id,
      casaId: v.propiedad_id,
      inicio: v.inicio,
      estado: v.estado,
      casa: (Array.isArray(v.propiedades) ? v.propiedades[0] : v.propiedades)?.titulo ?? null,
      enGoogle: !!v.calendario_sincronizado_at,
    }));
}

const enLista = (partes: string[]) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`);
/** "su visita del sábado 26 de diciembre", "sus 2 visitas del sábado 26 de diciembre y del lunes 28 de diciembre". */
const cuales = (visitas: Pick<VisitaQueViene, "inicio">[], zona: string) =>
  `${visitas.length === 1 ? "su visita" : `sus ${visitas.length} visitas`} ${enLista(visitas.map((v) => `del ${diaLargo(new Date(v.inicio), zona)}`))}`;

/**
 * "Cancelé su visita del sábado 26 de diciembre: no le escribí." Si la visita está en Google y el cliente tiene correo, Google sí le
 * manda la cancelación: también se dice.
 */
export const avisoCanceladas = (visitas: VisitaQueViene[], e: { zona: string; correo: boolean }): string =>
  `Cancelé ${cuales(visitas, e.zona)}${e.correo && visitas.some((v) => v.enGoogle) ? ". No le escribí, pero Google le manda la cancelación por correo." : ": no le escribí."}`;

/** Cerró o se perdió y todavía tiene visitas: no se cancelan sin que lo pidan, pero se dice. */
export const avisoLeQuedan = (visitas: Pick<VisitaQueViene, "inicio">[], zona: string): string =>
  visitas.length === 1 ? `Todavía tiene una visita el ${diaLargo(new Date(visitas[0]!.inicio), zona)}.` : `Todavía tiene ${visitas.length} visitas en la agenda.`;
