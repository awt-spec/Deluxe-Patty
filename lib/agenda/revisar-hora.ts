import { diaConAnio, horaConArticulo } from "./formato";
import { fechaLocal, minutosDe, minutosLocales } from "./tiempo";
import { minutosEntre } from "./zonas";

// Revisión de una visita que el corredor agenda o mueve a mano desde el panel. Es su agenda: fuera de su horario, en un rato que
// apartó o sin tiempo de llegar no se le impide, pero se le dice antes de guardar y él decide. Lo que sí se rechaza es una hora
// que ya pasó o encima de otra visita (encimadas, tampoco las deja la base).

/** La base no dejó encimarla con otra. */
export const OCUPADO = "A esa hora ya hay otra visita. Elige otra hora.";

/** Minutos de gracia para "ya pasó": el formulario pudo quedar abierto un rato. */
export const MARGEN_PASADO_MIN = 10;

/** Desde aquí, lo más probable es que se haya escrito mal el año. */
const LEJOS_DIAS = 183;

const MIN = 60_000;

export interface FranjaHorario {
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
}

/** Otra visita en pie: con su zona se ve si da tiempo de ir de una a otra. */
export interface OtraVisita {
  inicio: string;
  fin: string;
  zona: string | null;
}

export const yaPaso = (inicio: Date, ahora: Date) => inicio.getTime() < ahora.getTime() - MARGEN_PASADO_MIN * MIN;

/** La visita que ocupa ese rato, o null. Una que termina justo cuando empieza la otra no choca. */
export function visitaEncima<V extends { inicio: string; fin: string }>(v: { inicio: Date; fin: Date }, otras: V[]): V | null {
  return otras.find((o) => Date.parse(o.inicio) < v.fin.getTime() && Date.parse(o.fin) > v.inicio.getTime()) ?? null;
}

/** Lo que conviene saber antes de guardar, una frase por duda; vacío si no hay ninguna. */
export function dudasDeVisita(v: {
  inicio: Date;
  fin: Date;
  ahora: Date;
  /** Zona horaria del corredor. */
  zona: string;
  franjas: FranjaHorario[];
  bloqueos: { inicio: string; fin: string }[];
  /** Zona (o cantón) de la casa que se va a enseñar; null si no se sabe: entonces no se habla del traslado. */
  zonaCasa: string | null;
  otras: OtraVisita[];
}): string[] {
  return [dondeCae(v), ...traslados(v), lejos(v)].filter((d): d is string => d !== null);
}

type Revisada = Parameters<typeof dudasDeVisita>[0];

function dondeCae(v: Revisada): string | null {
  const donde: string[] = [];
  // Sin horario guardado no hay con qué comparar (la puesta en marcha ya se lo pide).
  if (v.franjas.length > 0) {
    const dia = fechaLocal(v.inicio, v.zona).diaSemana;
    const desde = minutosLocales(v.inicio, v.zona);
    const hasta = desde + Math.round((v.fin.getTime() - v.inicio.getTime()) / MIN);
    const cabe = v.franjas.some((f) => f.dia_semana === dia && desde >= minutosDe(f.hora_inicio) && hasta <= minutosDe(f.hora_fin));
    if (!cabe) donde.push("fuera de tu horario de visitas");
  }
  if (visitaEncima(v, v.bloqueos)) donde.push("en un rato que apartaste");
  return donde.length ? `Eso cae ${donde.join(" y ")}.` : null;
}

/** Con la visita de justo antes y la de justo después: si el camino entre las dos casas no cabe, cuántos minutos faltan. */
function traslados(v: Revisada): (string | null)[] {
  const antes = v.otras.filter((o) => Date.parse(o.fin) <= v.inicio.getTime()).sort((a, b) => Date.parse(b.fin) - Date.parse(a.fin))[0];
  const despues = v.otras.filter((o) => Date.parse(o.inicio) >= v.fin.getTime()).sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))[0];
  const tarde = (otra: OtraVisita | undefined, libre: number) => {
    const camino = otra ? minutosEntre(otra.zona, v.zonaCasa) : null;
    return camino === null ? 0 : Math.max(0, camino - Math.floor(libre / MIN));
  };
  const alLlegar = tarde(antes, antes ? v.inicio.getTime() - Date.parse(antes.fin) : 0);
  const alSalir = tarde(despues, despues ? Date.parse(despues.inicio) - v.fin.getTime() : 0);
  return [
    alLlegar > 0 ? `Llegarías unos ${alLlegar} min tarde: antes tienes una visita en ${antes.zona} que termina a ${horaConArticulo(new Date(antes.fin), v.zona)}` : null,
    alSalir > 0 ? `Llegarías unos ${alSalir} min tarde a la visita de ${horaConArticulo(new Date(despues.inicio), v.zona)} en ${despues.zona}.` : null,
  ];
}

function lejos(v: Revisada): string | null {
  if (v.inicio.getTime() - v.ahora.getTime() <= LEJOS_DIAS * 24 * 60 * MIN) return null;
  return `Es para el ${diaConAnio(v.inicio, v.zona)}: falta más de medio año.`;
}
