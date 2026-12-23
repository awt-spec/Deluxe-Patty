import { diasEntreFechas, fechaIso, fechaLocal, minutosLocales } from "../agenda/tiempo";
import { normalizar } from "../asistente/texto-seguro";
import type { PropuestaChat } from "./chat";

// La respuesta que agenda o mueve una visita se puede corregir antes de mandarla. Si lo que quedó escrito ya no le confirma esa hora al
// cliente («ese día no puedo, ¿le sirve el viernes?»), agendarla igual pondría en la agenda una visita que él no espera. Aquí solo se lee
// el texto; qué pasa con la visita lo pregunta la acción (`aprobar`).

const SEMANA = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NUMEROS = ["una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once", "doce"];

/** «Las 3 fotos» no es una hora. */
const COSAS = "casas?|propiedad(?:es)?|opciones|fotos?|cuartos|habitaciones|banos|personas|cuadras|pisos|plantas|horas?|minutos|dias?|semanas?|mes(?:es)?|menos";
const HORA = new RegExp(
  String.raw`\b(?:(?<las>las?|at) )?(?<h>\d{1,2}(?!\d)|(?:${NUMEROS.join("|")})\b)(?:(?<sep>[:.])(?<m>[0-5]\d)| y (?<y>media|cuarto))?` +
    // «De 10 a 11 am»: la primera también es una hora.
    String.raw`(?: ?(?<ap>am|pm|md)\b| (?<de>de|en|por) la (?<rato>manana|tarde|noche)\b|(?<rango>(?= ?(?:a|-) ?\d{1,2}(?::\d{2})? ?(?:am|pm|md)\b))|)` +
    String.raw`(?!\d|[:.,]\d| (?:${COSAS})\b)`,
  "g",
);
const DIA = new RegExp(
  String.raw`\b(?:(?<semana>${SEMANA.join("|")})s?|(?<pasado>pasado manana)|(?<!\b(?:la|esta|una|cada|media) )(?<manana>manana|tomorrow)|(?<hoy>hoy|today)|(?<n>\d{1,2})(?:ro|º|°)? de (?<mes>${MESES.join("|")}|setiembre))\b`,
  "g",
);
/** En una pregunta, que busca otro momento: «¿otro día?», «¿podría más tarde?». No «¿a qué hora salen de Heredia?». */
const OTRO_MOMENTO =
  /\botr[oa]s? (?:dia|hora|horario|fecha|momento)s?\b|^(?=.*\b(?:queda|sirve|conviene|puede|podria|podriamos|prefiere|gustaria)\b).*(?:\bmas (?:tarde|temprano)\b|\bque (?:dia|hora)\b)/;
/** De una hora o un día: que ya no va a ser. */
const NO_PUEDE =
  /\bno (?:puedo|podemos|podre|podria|podremos|voy a poder|vamos a poder|me sirve|me queda|se puede|se va a poder|va a ser posible|tengo (?:campo|espacio|lugar)|hay (?:campo|espacio|lugar))\b|\bya no\b|\bse me (?:complic|hizo)|\ben (?:vez|lugar) de\b|\bcan ?'?t\b|\bcannot\b/;
/** De una hora o un día: que mejor va a ser ese. */
const MEJOR = /\bmejor\b|\bmas bien\b|\b(?:pas|dej|cambi)(?:amos|emos|arl[ao])\b|\bmov(?:emos|amos|erl[ao])\b|\bcorr(?:emos|amos|erl[ao])\b/;

/** ¿El texto le confirma al cliente la visita de esa hora, y no otra? En la duda, no: la acción pregunta antes de mandar. */
export function confirmaVisita(texto: string, inicio: Date, zona: string, ahora: Date): boolean {
  // Cada renglón es otra frase; «al mediodía» es una hora como las demás.
  const plano = normalizar(texto.replace(/([^.!?\s])\s*\n+/g, "$1. ")).replace(/\bal? medio ?dia\b/g, "a las 12 pm");
  const minutos = minutosLocales(inicio, zona);
  const hora = Math.floor(minutos / 60);
  const visita = fechaLocal(inicio, zona);
  const faltan = diasEntreFechas(fechaIso(fechaLocal(ahora, zona)), fechaIso(visita));

  /** Por cada hora que dice, si es la de la visita. */
  const horas = (t: string) =>
    [...t.matchAll(HORA)].flatMap(({ groups: g = {} }) => {
      // Un número suelto no es una hora, y «el 3 en la tarde» es un día.
      if (!g.las && !g.ap && g.rango === undefined && g.sep !== ":" && g.de !== "de") return [];
      const h = NUMEROS.includes(g.h!) ? NUMEROS.indexOf(g.h!) + 1 : Number(g.h);
      const m = g.y ? (g.y === "media" ? 30 : 15) : Number(g.m ?? 0);
      const tarde = g.ap ? g.ap !== "am" : g.rato ? g.rato !== "manana" : null;
      const cuadra = tarde === null ? h === hora || (h <= 12 && h % 12 === hora % 12) : (h % 12) + (tarde ? 12 : 0) === hora;
      return [cuadra && m === minutos % 60];
    });
  /** Por cada día que nombra, si es el de la visita. */
  const dias = (t: string) =>
    [...t.matchAll(DIA)].map(({ groups: g = {} }) => {
      if (g.semana) return SEMANA.indexOf(g.semana) % 7 === visita.diaSemana;
      if (g.n) return Number(g.n) === visita.dia && (g.mes === "setiembre" ? 9 : MESES.indexOf(g.mes!) + 1) === visita.mes;
      return faltan === (g.pasado ? 2 : g.manana ? 1 : 0);
    });

  const todos = dias(plano);
  const partes = plano.split(/[.;!?](?=\s|$)|,\s|¿|\s(?=pero\b)/);
  const laDice = partes.some((p) => {
    if (!horas(p).includes(true)) return false;
    const suyos = dias(p).length ? dias(p) : todos;
    return suyos.length === 0 || suyos.includes(true);
  });
  const preguntaPorOtra = plano
    .split(/(?<=[.!?])\s|(?=¿)/)
    .some((f) => f.includes("?") && (OTRO_MOMENTO.test(f) || horas(f).includes(false) || dias(f).includes(false)));
  const laCambia = partes.some((p) => {
    const dice = [...horas(p), ...dias(p)];
    return (NO_PUEDE.test(p) && !/^\s*si\b/.test(p) && dice.includes(true)) || (MEJOR.test(p) && dice.includes(false));
  });
  return laDice && !preguntaPorOtra && !laCambia;
}

/** La corrigió y dejó de confirmarle esa hora. Si la propuesta tampoco la decía, no hay con qué comparar. */
export const dejoDeConfirmar = (propuesta: string, texto: string, inicio: Date, zona: string, ahora: Date): boolean =>
  confirmaVisita(propuesta, inicio, zona, ahora) && !confirmaVisita(texto, inicio, zona, ahora);

/** Qué va a pasar al mandar `texto`, para decirlo mientras ella lo corrige: la acción (`aprobar`) decide con la misma regla. */
export const pasaCon = (p: Pick<PropuestaChat, "texto" | "pasa" | "visita">, texto: string, ahora = new Date()): string | null =>
  p.visita && dejoDeConfirmar(p.texto, texto, new Date(p.visita.inicio), p.visita.zona, ahora) ? p.visita.siNo : p.pasa;
