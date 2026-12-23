import type { EstadoCita, Intencion, Mensaje } from "../datos/tipos";
import type { Uso } from "./uso";

// Estado de una prueba de la asistente. Sin dependencias de servidor: lo usa también el navegador.

export const MAX_MENSAJES_SIMULACION = 40;
export const MAX_TEXTO_SIMULACION = 1000;

export interface CitaSimulada {
  id: string;
  inicio: string;
  fin: string;
  estado: EstadoCita;
  propiedad_id: string | null;
}

export interface MensajeSimulado {
  direccion: "entrante" | "saliente";
  autor: Mensaje["autor"];
  contenido: string;
  /** No salió: espera el visto bueno del corredor, o la reemplazó una respuesta más nueva. El cliente no la leyó. */
  borrador?: "pendiente" | "descartado";
}

export interface EstadoSimulacion {
  mensajes: MensajeSimulado[];
  citas: CitaSimulada[];
  escalada: boolean;
}

export const ESTADO_INICIAL: EstadoSimulacion = { mensajes: [], citas: [], escalada: false };

export interface TurnoSimulado {
  respuestas: string[];
  /** Una respuesta que no saldría sola: trae una fecha o un monto que no está en los datos y quedaría para revisar. */
  porRevisar: string | null;
  fotos: { url: string; pie: string }[];
  /** Los horarios de la lista de WhatsApp: el cliente toca uno. */
  opciones: { id: string; titulo: string; detalle: string | null }[];
  avisos: string[];
  intencion: Intencion | null;
  resultado: string;
  accionAgenda: string | null;
  /** En qué se basó; null si no contestó nada. */
  uso: Uso | null;
  error: boolean;
  /** Por qué falló la IA, en palabras del corredor (solo si falló). */
  motivoError?: string;
}
