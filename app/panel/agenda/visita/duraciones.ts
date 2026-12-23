import { duracionTexto } from "@/lib/agenda/formato";

/** Cuánto dura una visita, para elegir: las de siempre más las que ya tenga, en orden. */
export const duraciones = (...tambien: number[]) => [...new Set([30, 45, 60, 90, 120, ...tambien])].sort((a, b) => a - b).map((m) => ({ valor: String(m), nombre: duracionTexto(m) }));

/** Para qué casa y cuánto rato son unas horas buenas: si cambia, hay que volver a pedirlas. */
export const claveDeHoras = (casa: string, minutos: number) => `${casa}|${minutos}`;
