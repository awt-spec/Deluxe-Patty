import { leerFranjaNueva } from "../agenda/leer-horario";
import { conPunto, diaLargo, horaConArticulo } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal, minutosDe, minutosLocales } from "../agenda/tiempo";
import { minutosEntre, zonaConocida } from "../agenda/zonas";
import { DIAS_SEMANA, TURNOS, type Franja } from "./formularios";

// Mi horario (/panel/agenda/horario y /bloquear): las horas de cada día en palabras, el tiempo apartado junto en pocos renglones y un
// ejemplo de lo que hace cada dato. Puro: sirve igual en el servidor y en el navegador.

export interface Rato {
  /** "08:00" */
  desde: string;
  hasta: string;
}

/** Lunes primero, como se lee una semana de trabajo; 0 es domingo. */
export const SEMANA = [1, 2, 3, 4, 5, 6, 0] as const;

/** Más de cuatro ratos en un día ya no es un horario. */
export const MAX_RATOS = 4;

const deReloj = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const enLista = (partes: string[]) => (partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`);

// --- Las horas en palabras ------------------------------------------------------------------------

const cifra = (min: number) => `${Math.floor(min / 60) % 12 || 12}${min % 60 ? `:${String(min % 60).padStart(2, "0")}` : ""}`;
const mitad = (min: number) => (min < 12 * 60 ? "a. m." : "p. m.");

/** "8 a. m.", "1:30 p. m." o "mediodía". */
export function horaBreve(hora: string): string {
  const min = minutosDe(hora);
  return min === 12 * 60 ? "mediodía" : `${cifra(min)} ${mitad(min)}`;
}

/** "8 a. m. a mediodía", "1 a 5 p. m." */
export function ratoBreve({ desde, hasta }: Rato): string {
  const [a, b] = [minutosDe(desde), minutosDe(hasta)];
  const juntas = mitad(a) === mitad(b) && a !== 12 * 60;
  return `${juntas ? cifra(a) : horaBreve(desde)} a ${horaBreve(hasta)}`;
}

/** "8 a. m. a mediodía y 1 a 5 p. m."; con `con`, "de 8 a. m. a mediodía y de 1 a 5 p. m." */
export const horasDelDia = (ratos: Rato[], con = ""): string => enLista(ratos.map((r) => con + ratoBreve(r)));

/** "Lunes a viernes", "Lunes, miércoles y sábado" o "Domingo". */
export function nombreDeDias(dias: number[]): string {
  const lugares = SEMANA.map((d, i) => ({ d, i })).filter((x) => dias.includes(x.d));
  const nombres = lugares.map(({ d }, i) => (i ? DIAS_SEMANA[d]!.toLowerCase() : DIAS_SEMANA[d]!));
  const seguidos = lugares.every((x, i) => i === 0 || x.i === lugares[i - 1]!.i + 1);
  return seguidos && nombres.length > 2 ? `${nombres[0]} a ${nombres.at(-1)}` : enLista(nombres);
}

/** La semana en una frase: "Lunes a viernes, de 8 a. m. a mediodía y de 1 a 5 p. m." Con muchas horas distintas, solo los días. */
export function semanaEnUnaFrase(franjas: Franja[]): string {
  const porHoras = new Map<string, number[]>();
  for (const d of SEMANA) {
    const horas = horasDelDia(ratosDelDia(franjas, d), "de ");
    if (horas) porHoras.set(horas, [...(porHoras.get(horas) ?? []), d]);
  }
  const grupos = [...porHoras];
  if (!grupos.length) return "Ningún día para enseñar casas";
  if (grupos.length > 2) return `${nombreDeDias(grupos.flatMap(([, dias]) => dias))}, con horas distintas`;
  return grupos.map(([horas, dias], i) => (i ? `${nombreDeDias(dias).toLowerCase()}, ${horas}` : `${nombreDeDias(dias)}, ${horas}`)).join("; ");
}

export const ratosDelDia = (franjas: Franja[], dia: number): Rato[] =>
  franjas
    .filter((f) => f.dia_semana === dia)
    .map((f) => ({ desde: f.hora_inicio.slice(0, 5), hasta: f.hora_fin.slice(0, 5) }))
    .sort((a, b) => minutosDe(a.desde) - minutosDe(b.desde));

/** Mañana y tarde, las de siempre. */
export const DE_SIEMPRE: Rato[] = [TURNOS.manana, TURNOS.tarde].map((t) => ({ desde: t.hora_inicio, hasta: t.hora_fin }));

/** Con qué horas se prende un día: las que más se repiten en los demás. */
export function horasUsuales(franjas: Franja[]): Rato[] {
  const veces = new Map<string, { ratos: Rato[]; dias: number }>();
  for (const dia of SEMANA) {
    const ratos = ratosDelDia(franjas, dia);
    if (!ratos.length) continue;
    const clave = horasDelDia(ratos);
    veces.set(clave, { ratos, dias: (veces.get(clave)?.dias ?? 0) + 1 });
  }
  return [...veces.values()].sort((a, b) => b.dias - a.dias)[0]?.ratos ?? DE_SIEMPRE;
}

/** Los campos `desde0`, `hasta0`, `desde1`… de un día → sus franjas, con cada error en su campo. Un renglón vacío no cuenta. */
export function leerRatos(f: { get(nombre: string): unknown }, dia: number): { ok: true; franjas: Franja[] } | { ok: false; error: string; campo: string } {
  const franjas: Franja[] = [];
  const llenos = Array.from({ length: MAX_RATOS }, (_, i) => i).filter((i) => f.get(`desde${i}`) || f.get(`hasta${i}`));
  for (const i of llenos.length ? llenos : [0]) {
    const r = leerFranjaNueva(new Map<string, unknown>([["dia", String(dia)], ["desde", f.get(`desde${i}`)], ["hasta", f.get(`hasta${i}`)]]), franjas);
    if (!r.ok) return { ok: false, error: r.error, campo: `${r.campo}${i}` };
    franjas.push(r.franja);
  }
  return { ok: true, franjas: franjas.sort((a, b) => minutosDe(a.hora_inicio) - minutosDe(b.hora_inicio)) };
}

// --- Lo apartado, en pocos renglones --------------------------------------------------------------

export interface RatoApartado {
  id: string;
  inicio: string;
  fin: string;
  motivo: string | null;
}

export interface GrupoApartado {
  ids: string[];
  /** "Viernes 25 de diciembre", "Del viernes 25 al domingo 27 de diciembre" o "Cada martes, hasta el 23 de marzo". */
  cuando: string;
  /** "Todo el día", "2 a 4 p. m." o "2 a 4 p. m. cada día". */
  horas: string;
  motivo: string | null;
  /** Los ratos que junta, para saber qué visitas quedan encima. */
  ratos: { inicio: string; fin: string }[];
}

const ENTEROS = "Días enteros";

/** Cuántos se pueden quitar de una vez (`quitarBloqueoAgenda`, app/panel/agenda/acciones.ts). */
const JUNTOS = 62;

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const sinMes = (dia: string) => dia.replace(/ de \p{L}+$/u, "");
const sinDia = (dia: string) => dia.replace(/^\p{L}+ /u, "");

/** Los que son lo mismo en días seguidos (vacaciones) o cada semana (los martes en la tarde) salen en un solo renglón. */
export function juntarApartado(apartado: RatoApartado[], zona: string): GrupoApartado[] {
  interface Junto {
    ratos: RatoApartado[];
    igual: string;
    /** Días de un rato al siguiente: 1 o 7; null mientras hay uno solo. */
    paso: number | null;
    /** Último día que cubre. */
    hasta: string;
    /** Cada rato es de un solo día: solo así puede ser «cada martes». */
    deUnDia: boolean;
  }
  const grupos: Junto[] = [];
  for (const b of [...apartado].sort((x, y) => x.inicio.localeCompare(y.inicio))) {
    const [inicio, fin] = [new Date(b.inicio), new Date(b.fin)];
    const desde = fechaIso(fechaLocal(inicio, zona));
    const hasta = fechaIso(fechaLocal(new Date(fin.getTime() - 1), zona));
    const igual = [minutosLocales(inicio, zona), minutosLocales(fin, zona), b.motivo ?? ""].join("|");
    // Un rato con horas que pasa de un día a otro (un viaje) no se junta con nada.
    const deUnDia = desde === hasta;
    const suelto = !deUnDia && !esEntero(b, zona);
    const sigue = (g: Junto) => {
      const dias = diasEntreFechas(g.hasta, desde);
      return g.igual === igual && g.ratos.length < JUNTOS && (dias === 1 || (dias === 7 && deUnDia && g.deUnDia)) && (g.paso ?? dias) === dias;
    };
    const con = suelto ? undefined : grupos.find(sigue);
    if (con) {
      con.paso ??= diasEntreFechas(con.hasta, desde);
      con.ratos.push(b);
      con.hasta = hasta;
      con.deUnDia &&= deUnDia;
    } else grupos.push({ ratos: [b], igual: suelto ? b.id : igual, paso: null, hasta, deUnDia });
  }
  return grupos.map(({ ratos, paso }) => {
    const [a, z] = [ratos[0]!, ratos.at(-1)!];
    const [primero, ultimo] = [diaLargo(new Date(a.inicio), zona), diaLargo(new Date(Date.parse(z.fin) - 1), zona)];
    const mismoMes = primero.split(" de ")[1] === ultimo.split(" de ")[1];
    const entero = esEntero(a, zona);
    const cuando =
      paso === 7 ? `Cada ${primero.split(" ")[0]}, hasta el ${sinDia(ultimo)}` : primero === ultimo ? mayuscula(primero) : `Del ${mismoMes ? sinMes(primero) : primero} al ${ultimo}`;
    const horas = entero
      ? paso !== 7 && primero !== ultimo
        ? ENTEROS
        : "Todo el día"
      : ratos.length === 1 && primero !== ultimo
        ? `Desde ${horaConArticulo(new Date(a.inicio), zona)} del primer día hasta ${horaConArticulo(new Date(a.fin), zona)} del último`
        : `${ratoBreve({ desde: deReloj(minutosLocales(new Date(a.inicio), zona)), hasta: deReloj(minutosLocales(new Date(a.fin), zona)) })}${paso === 1 ? " cada día" : ""}`;
    return { ids: ratos.map((r) => r.id), cuando, horas, motivo: a.motivo, ratos: ratos.map(({ inicio, fin }) => ({ inicio, fin })) };
  });
}

/** Para el botón que lo guarda: "el viernes 25 de diciembre, de 2 a 4 p. m.", "del viernes 25 al domingo 27 de diciembre". */
export function apartarEnUnaFrase({ cuando, horas }: Pick<GrupoApartado, "cuando" | "horas">): string {
  const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  const dia = /^(Del|Cada) /.test(cuando) ? minuscula(cuando) : `el ${minuscula(cuando)}`;
  if (horas === ENTEROS) return dia;
  return `${dia}, ${/^(\d|mediodía)/.test(horas) ? "de " : ""}${minuscula(horas)}`;
}

const esEntero = (b: { inicio: string; fin: string }, zona: string) => minutosLocales(new Date(b.inicio), zona) === 0 && minutosLocales(new Date(b.fin), zona) === 0;

/** Las visitas que caen en un tiempo apartado: nadie las cancela, hay que moverlas a mano. */
export const visitasEncima = <V extends { inicio: string; fin: string }>(ratos: { inicio: string; fin: string }[], visitas: V[]): V[] =>
  visitas.filter((v) => ratos.some((r) => Date.parse(v.inicio) < Date.parse(r.fin) && Date.parse(v.fin) > Date.parse(r.inicio)));

// --- Un ejemplo de cada dato ----------------------------------------------------------------------

/** "las 10:30", "la 1" */
const deLas = (min: number) => `${Math.floor(min / 60) % 12 === 1 ? "la" : "las"} ${cifra(min)}`;

/** Lo que tarda en llegar a las zonas de sus casas; null si no se puede calcular. */
export function ejemploDeCamino(base: string, zonas: string[]): string | null {
  if (!zonaConocida(base)) return null;
  const [uno, otro] = zonas
    .map((zona) => ({ zona, min: minutosEntre(base, zona) ?? 0 }))
    .filter((c) => c.min > 0 && c.zona !== base);
  if (!uno) return null;
  return `A ${uno.zona} tardas unos ${uno.min} minutos${otro ? `; a ${otro.zona}, unos ${otro.min}` : ""}.`;
}

export const ejemploDeDuracion = (duracion: number): string => `Una visita a las 9 termina a ${deLas(9 * 60 + duracion)}.`;

export const ejemploDeMargen = (margen: number): string =>
  margen ? `Si una termina a las 10, la siguiente empieza desde ${deLas(10 * 60 + margen)}, o más tarde si el camino es más largo.` : "Una puede empezar cuando termina la otra, si el camino lo permite.";

/** Desde cuándo se le puede ofrecer una visita a quien escribe ahora mismo. */
export function ejemploDeAnticipacion(horas: number, ahora: Date, zona: string): string {
  if (!horas) return "Puede ofrecer una visita para dentro de un rato.";
  const desde = new Date(ahora.getTime() + horas * 3_600_000);
  const dias = diasEntreFechas(fechaIso(fechaLocal(ahora, zona)), fechaIso(fechaLocal(desde, zona)));
  const dia = dias === 0 ? "de hoy" : dias === 1 ? "de mañana" : `del ${sinMes(diaLargo(desde, zona))}`;
  return conPunto(`A quien escriba ahora no le ofrece nada antes ${dia} a ${horaConArticulo(desde, zona)}`);
}

export const ejemploDeHorizonte = (dias: number, ahora: Date, zona: string): string => `Hoy ofrece visitas hasta el ${diaLargo(new Date(ahora.getTime() + dias * 86_400_000), zona)}.`;
