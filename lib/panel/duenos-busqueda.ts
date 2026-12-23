import { fechaDeIso } from "../agenda/tiempo";
import { diaEn } from "../formato";
import { diasQuieto, haceCuanto } from "./duenos";
import { DIAS_ENTRE_BUSQUEDAS } from "./extension-hero";

// Cómo va la búsqueda de dueños, en una línea: "Conectada · última ayer: 3 dueños · próxima el lunes". Los días se cuentan por
// calendario en la zona del corredor, como en el resto de la pantalla. `undefined` es «no se pudo leer», que no es «no ha buscado». Puro.

const DIA = 86_400_000;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** La última búsqueda que se conoce: si no quedó anotada (la demo, por ejemplo), la fecha del último dueño que llegó. */
export function ultimaConocida(ultima: string | null | undefined, creados: readonly string[]): string | null | undefined {
  if (ultima !== null) return ultima;
  return creados.reduce<string | null>((mayor, c) => (Number.isFinite(Date.parse(c)) && (!mayor || Date.parse(c) > Date.parse(mayor)) ? c : mayor), null);
}

/** "última ayer: 3 dueños", "última hace 9 días: ninguno nuevo", "todavía no ha buscado". */
export function fraseUltima(ultima: string | null | undefined, duenos: number, ahora: number, zona?: string): string {
  if (ultima === undefined) return "no se pudo leer cuándo buscó";
  const cuando = haceCuanto(ultima, ahora, zona);
  if (!cuando) return "todavía no ha buscado";
  return `última ${cuando}: ${duenos === 0 ? "ninguno nuevo" : duenos === 1 ? "1 dueño" : `${duenos} dueños`}`;
}

/** Cuándo busca sola otra vez: siete días después de la última. `semanal`: null si este navegador no lo sabe. */
export function fraseProxima(o: { ultima: string | null | undefined; ahora: number; conectada: boolean; semanal: boolean | null; zona?: string }): string {
  if (!o.conectada) return "al conectarla, busca sola cada semana";
  if (o.semanal === false) return "la búsqueda de cada semana está apagada";
  if (o.ultima === undefined) return "busca sola cada semana";
  const van = diasQuieto(o.ultima, o.ahora, o.zona);
  const faltan = van === null ? 0 : DIAS_ENTRE_BUSQUEDAS - van;
  if (faltan <= 0) return "próxima hoy, con Chrome abierto";
  if (faltan === 1) return "próxima mañana";
  const dia = fechaDeIso(diaEn(o.zona, 0, new Date(o.ahora + faltan * DIA)))!;
  return `próxima el ${DIAS[dia.diaSemana]}${faltan >= 7 ? ` ${dia.dia}` : ""}`;
}
