import { horaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import type { Paso } from "../crm/cartera";
import { haceDias, haceRato } from "./atencion-reglas";

// Lo próximo que toca con un cliente, en palabras: el mismo texto en Inicio, en la lista, en el tablero y en su ficha. Puro.

export interface TextoPaso {
  /** Qué hay que hacer: "Contéstale", "Mandarle el plano", "Visita mañana, 9:00 a. m.". */
  texto: string;
  /** Desde cuándo o para cuándo: "hace 3 h", "atrasado 4 días", "confirmada". */
  detalle: string | null;
  tono: "rojo" | "ambar" | "verde" | "gris";
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "hoy", "mañana", "el viernes", "el 15 ene": para lo que viene. */
function cuandoViene(iso: string, ahora: Date, zona: string): string {
  const dia = fechaLocal(new Date(iso), zona);
  const faltan = diasEntreFechas(fechaIso(fechaLocal(ahora, zona)), fechaIso(dia));
  if (faltan <= 0) return "hoy";
  if (faltan === 1) return "mañana";
  return faltan < 7 ? `el ${DIAS[dia.diaSemana]}` : `el ${dia.dia} ${MESES[dia.mes - 1]}`;
}

export function textoPaso(paso: Paso | null, ahora: Date, zona: string): TextoPaso | null {
  if (!paso) return null;
  switch (paso.tipo) {
    case "contestar":
      return {
        texto: paso.que === "hablar" ? "Quiere hablar contigo" : paso.que === "respuesta" ? "Revisa la respuesta" : "Contéstale",
        detalle: haceRato(paso.desde, ahora, zona),
        tono: paso.que === "respuesta" ? "ambar" : "rojo",
      };
    case "resultado":
      return { texto: "Anota cómo salió la visita", detalle: haceDias(diasEntreFechas(fechaIso(fechaLocal(new Date(paso.inicio), zona)), fechaIso(fechaLocal(ahora, zona)))), tono: "ambar" };
    case "recordatorio":
      return {
        texto: paso.nota?.trim() || "Llamar",
        detalle: paso.cuando === "hoy" ? "hoy" : paso.cuando === "futuro" ? haceDias(-paso.dias) : paso.dias === 1 ? "era para ayer" : `atrasado ${paso.dias} días`,
        tono: paso.cuando === "atrasado" ? "rojo" : paso.cuando === "hoy" ? "ambar" : "gris",
      };
    case "visita":
      return {
        texto: `Visita ${cuandoViene(paso.inicio, ahora, zona)}, ${horaCorta(new Date(paso.inicio), zona)}`,
        detalle: paso.confirmada ? "confirmada" : "por confirmar",
        tono: paso.confirmada ? "verde" : "ambar",
      };
    case "enfriado":
      return { texto: "Se está enfriando", detalle: paso.dias === 1 ? "1 día sin moverse" : `${paso.dias} días sin moverse`, tono: "ambar" };
    case "ninguno":
      return { texto: "Ponle un próximo paso", detalle: null, tono: "gris" };
  }
}
