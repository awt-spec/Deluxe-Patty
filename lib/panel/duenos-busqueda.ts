import { fechaDeIso } from "../agenda/tiempo";
import { diaEn } from "../formato";
import { diasQuieto, haceCuanto } from "./duenos";
import { DIAS_ENTRE_BUSQUEDAS } from "./extension-hero";

// Cómo va la búsqueda de dueños, en una línea: "Conectada · Buscó ayer: 3 dueños · buscará otra vez el lunes". Los días se cuentan por
// calendario en la zona del corredor, como en el resto de la pantalla. `undefined` es «no se pudo leer», que no es «no ha buscado». Puro.

const DIA = 86_400_000;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** La última búsqueda que se conoce: si no quedó anotada (la demo, por ejemplo), la fecha del último dueño que llegó. */
export function ultimaConocida(ultima: string | null | undefined, creados: readonly string[]): string | null | undefined {
  if (ultima !== null) return ultima;
  return creados.reduce<string | null>((mayor, c) => (Number.isFinite(Date.parse(c)) && (!mayor || Date.parse(c) > Date.parse(mayor)) ? c : mayor), null);
}

/** "buscó ayer: 3 dueños", "buscó hace 9 días: nada nuevo", "todavía no ha buscado". */
export function fraseUltima(ultima: string | null | undefined, duenos: number, ahora: number, zona?: string): string {
  if (ultima === undefined) return "no se pudo leer cuándo buscó";
  const cuando = haceCuanto(ultima, ahora, zona);
  if (!cuando) return "todavía no ha buscado";
  return `buscó ${cuando}: ${duenos === 0 ? "nada nuevo" : duenos === 1 ? "1 dueño" : `${duenos} dueños`}`;
}

/** Cuándo busca sola otra vez: siete días después de la última. `semanal`: null si este navegador no lo sabe. */
export function fraseProxima(o: { ultima: string | null | undefined; ahora: number; semanal: boolean | null; zona?: string }): string {
  if (o.semanal === false) return "la búsqueda de cada semana está apagada";
  if (o.ultima === undefined) return "busca sola cada semana";
  const van = diasQuieto(o.ultima, o.ahora, o.zona);
  const faltan = van === null ? 0 : DIAS_ENTRE_BUSQUEDAS - van;
  // En futuro: «busca otra vez» parecería una orden para quien lo lee.
  const buscara = o.ultima ? "buscará otra vez" : "buscará sola";
  if (faltan <= 0) return `${buscara} hoy, si Chrome está abierto`;
  if (faltan === 1) return `${buscara} mañana`;
  const dia = fechaDeIso(diaEn(o.zona, 0, new Date(o.ahora + faltan * DIA)))!;
  return `${buscara} el ${DIAS[dia.diaSemana]}${faltan >= 7 ? ` ${dia.dia}` : ""}`;
}

/** La línea entera, como se lee después de la palabra de estado («Conectada», «Demo», «Sin instalar»…). */
export function lineaBusqueda(o: {
  demo: boolean;
  conectada: boolean;
  /** No se pudo leer si está conectada. */
  sinLeer: boolean;
  semanal: boolean | null;
  ultima: string | null | undefined;
  duenos: number;
  asistente: string;
  ahora: number;
  zona?: string;
}): string {
  const partes = o.conectada || o.demo || o.ultima ? [fraseUltima(o.ultima, o.duenos, o.ahora, o.zona)] : [];
  if (o.demo) partes.push("en la demo no se conecta de verdad");
  else if (o.conectada) partes.push(fraseProxima(o));
  else if (o.sinLeer) partes.push("si ya tenías la extensión, sigue instalada");
  else partes.push(`se instala en Chrome de tu computadora, y ${o.asistente} busca sola cada semana`);
  const texto = partes.join(" · ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
