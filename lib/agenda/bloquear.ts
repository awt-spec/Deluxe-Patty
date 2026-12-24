import { hayCuando, leerFrase, pedazos, type DiaDicho, type Frase, type HoraDicha, type HorasDichas } from "./cuando";
import { aUtc, diasEntreFechas, fechaDeIso, fechaIso, fechaLocal, sumarDias, type FechaLocal } from "./tiempo";

// "Apartar mañana en la tarde", "aparta tiempo el viernes de 2 a 4", "borra el bloqueo del viernes": el corredor le
// pide a la asistente (por WhatsApp, en el chat del panel o en Apartar tiempo) que aparte un rato de su agenda o que
// quite uno. En el panel se llama "Apartar tiempo"; "bloquear" se sigue entendiendo igual. Lo entiende el código, no el
// modelo: cuando.ts lee las palabras y aquí se vuelven fechas. Si algo puede ser de dos maneras, la respuesta es una
// pregunta con sus opciones, nunca una suposición: un día mal apartado termina con una visita encima de un compromiso.

export type Parte = "manana" | "tarde" | "noche" | "todo";

export const PARTES: Record<Parte, { nombre: string; desde: number; hasta: number }> = {
  manana: { nombre: "en la mañana", desde: 7 * 60, hasta: 12 * 60 },
  tarde: { nombre: "en la tarde", desde: 12 * 60, hasta: 18 * 60 },
  noche: { nombre: "en la noche", desde: 18 * 60, hasta: 22 * 60 },
  todo: { nombre: "todo el día", desde: 0, hasta: 24 * 60 },
};

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** Para quitar, «en la mañana» empieza a medianoche y «en la noche» llega hasta la otra: un rato de 6 a 8 a. m. también es de la mañana. */
export const FRANJA_QUITAR: Record<Parte, { desde: number; hasta: number }> = {
  manana: { desde: 0, hasta: 12 * 60 },
  tarde: { desde: 12 * 60, hasta: 18 * 60 },
  noche: { desde: 18 * 60, hasta: 24 * 60 },
  todo: { desde: 0, hasta: 24 * 60 },
};

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Qué hora(s) se supuso de la tarde porque el corredor no dijo a. m. ni p. m. ("a las 3"): la de inicio, la de fin o ambas. */
export type HoraSupuesta = "inicio" | "fin" | "ambas";

/**
 * Las mismas horas pasadas a la mañana (las supuestas, 12 horas antes), o null si así no cuadran (el fin tiene que
 * quedar después del inicio y todo dentro del día).
 */
export function horasEnManana(h: { desde: number; hasta: number }, en: HoraSupuesta): { desde: number; hasta: number } | null {
  const desde = en === "fin" ? h.desde : h.desde - 12 * 60;
  const hasta = en === "inicio" ? h.hasta : h.hasta - 12 * 60;
  return desde >= 0 && hasta > desde ? { desde, hasta } : null;
}

export interface PedidoBloqueo {
  inicio: Date;
  fin: Date;
  /** "jueves 12 de noviembre en la tarde" (para confirmarle al corredor). */
  dia: FechaLocal;
  /** Último día, si son varios ("del 20 al 25"). */
  hastaDia?: FechaLocal;
  parte: Parte | null;
  horas: { desde: number; hasta: number } | null;
  motivo: string | null;
  /** Se entendió de la tarde sin que lo dijera ("a las 3"): la tarjeta y el resumen se lo dicen para que lo corrija. */
  horaSupuesta?: HoraSupuesta;
}

/** Lo que pide quitar. No comparte campos con PedidoBloqueo a propósito: así no se le puede pasar por error a `apartar()`. */
export interface PedidoQuitar {
  /** null si no dijo de qué día («quita lo que aparté»). */
  quitarDesde: FechaLocal | null;
  quitarHasta: FechaLocal | null;
  /** Minutos del día en que se busca; null = a cualquier hora. */
  tramo: { desde: number; hasta: number } | null;
  /** «En la tarde»: para decirlo con sus palabras. */
  tramoParte: Parte | null;
  /** «Lo de las 3»: el que empieza a esa hora, dure lo que dure. */
  puntual: boolean;
  /** Habló de uno solo («el bloqueo del viernes»): si hay varios, hay que preguntar cuál. */
  uno: boolean;
  /** El compromiso que nombró («ya no tengo dentista mañana»). */
  nombre: string | null;
}

export type Lectura =
  | { accion: "apartar"; pedido: PedidoBloqueo }
  | { accion: "quitar"; pedido: PedidoQuitar }
  | {
      accion: "duda";
      pregunta: string;
      /** Para tocar en la pantalla: la frase vuelve con la opción entre paréntesis y así queda completa. */
      opciones: string[];
      /** Las mismas respuestas como frases completas, para copiar por WhatsApp. */
      ejemplos: string[];
      /** El día y el número que dijo no calzan («el viernes 24»). */
      contradice?: boolean;
    };

/** Lo que puede seguir a "apartar" cuando es de la agenda (y no "aparta la casa para Juan"). */
const RATO_APARTAR =
  "(?:tiempo|un rato|el rato|rato|hoy|manana|pasado|el \\d+|del? \\d+|desde|de las|a las|en la|la manana|la tarde|la noche|todo|este|esta|el (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\\b";

/** Lo que se bloquea o se aparta y no es la agenda: «bloquea ese contacto», «aparta mañana la casa DP-01». */
export const NO_ES_AGENDA =
  /\b(?:casas?|apartamentos?|aptos?|lotes?|propiedad(?:es)?|anuncios?|contactos?|numeros?|telefonos?|celular(?:es)?|clientes?|personas?|usuarios?|duen[oa]s?|corredor(?:es|a|as)?|fotos?|imagen(?:es)?|videos?|chats?|mensajes?|correos?|visitas?|precios?|dp-\w+)\b/;

/**
 * ¿El mensaje pide apartar tiempo de la agenda? Empieza con "apartar", "aparta", "apártame" (seguido de un día o
 * un rato: "aparta la casa" no es de la agenda) o, como antes, "bloquea", "bloquear", "bloquéame"…
 * "Bloquea a Juan", "bloquea al cliente" o "bloquea ese contacto" no son de la agenda. Las demás formas de decirlo
 * (reservar, no puedo, borra lo del viernes…) las reconoce `pideApartarLibre`.
 */
export function pideBloqueo(texto: string): boolean {
  const t = sinTildes(texto);
  const aparta = new RegExp(`^\\s*apart(?:a|ar|ame|en)\\s+(?:(?:tiempo|un rato)\\s+)?${RATO_APARTAR}`, "i").test(t);
  const bloquea = /^\s*bloque(a|ar|ame|en)\b/i.test(t) && !/^\s*bloque\w*\s+(?:a|al)\s+(?!las?\b)/i.test(t) && !NO_ES_AGENDA.test(t);
  if (!aparta && !bloquea) return false;
  // «Bloquea las notificaciones», «aparta mañana la casa DP-01»: se mira en lo primero que dice; lo demás es otro tema.
  const f = leerFrase(pedazos(texto)[0] ?? "");
  return !f.otraCosa && !f.sobran.some((p) => NO_ES_AGENDA.test(p));
}

// --- De palabras a fechas ------------------------------------------------------------------------------------------

/** Lo mismo que Lectura, con la duda todavía sin sus frases para copiar. */
type Duda = { accion: "duda"; pregunta: string; opciones: string[]; contradice?: boolean };
type Leida = Exclude<Lectura, { accion: "duda" }> | Duda;

const duda = (pregunta: string, opciones: string[]): Duda => ({ accion: "duda", pregunta, opciones: [...new Set(opciones)] });
const noCalza = (pregunta: string, opciones: string[]): Duda => ({ ...duda(pregunta, opciones), contradice: true });

/** «El 20 de diciembre» dicho el 23 es un descuido, no el del otro año: más lejos que esto se pregunta. */
const MUY_LEJOS_DIAS = 300;
/** «Del 5 al 3 de enero» no son once meses de vacaciones. */
const MAX_DIAS_SEGUIDOS = 200;

const diaYMes = (d: FechaLocal) => `${d.dia} de ${MESES[d.mes - 1]}`;
const conSemana = (d: FechaLocal) => `${DIA[d.diaSemana]} ${diaYMes(d)}`;
const elDia = (d: FechaLocal) => `El ${conSemana(d)}`;
/** Días de `a` a `b`: negativo si `b` es antes. */
const dias = (a: FechaLocal, b: FechaLocal) => diasEntreFechas(fechaIso(a), fechaIso(b));

/** "Del 23 al 25 de diciembre", "Del 28 de diciembre al 1 de enero" o "Solo el viernes 25 de diciembre". */
function deA(a: FechaLocal, b: FechaLocal): string {
  if (dias(a, b) === 0) return `Solo el ${conSemana(a)}`;
  return `Del ${a.mes === b.mes ? a.dia : diaYMes(a)} al ${diaYMes(b)}`;
}

/** El primer día que cumple, de `desde` en adelante (o hacia atrás con `paso` -1), en hasta `cuantos` días. */
function buscarDia(desde: FechaLocal, cuantos: number, cumple: (d: FechaLocal) => boolean, paso: 1 | -1 = 1): FechaLocal | null {
  for (let i = 0; i <= cuantos; i++) {
    const d = sumarDias(desde, i * paso);
    if (cumple(d)) return d;
  }
  return null;
}

const mismoNumero = (d: DiaDicho, x: FechaLocal) =>
  (d.numero === undefined || x.dia === d.numero) && (d.mes === undefined || x.mes === d.mes) && (d.anio === undefined || x.anio === d.anio);

/** El día que dijo, o la pregunta si puede ser más de uno. null si no existe («el 30 de febrero»). */
function fechaDe(d: DiaDicho, hoy: FechaLocal): FechaLocal | Duda | null {
  if (d.mas !== undefined) {
    const dia = sumarDias(hoy, d.mas);
    const otraSemana = d.semana !== undefined && d.semana !== dia.diaSemana;
    if (!otraSemana && mismoNumero(d, dia)) return dia;
    // «Mañana viernes», y mañana es jueves.
    const dicho = fechaDe({ ...d, mas: undefined }, hoy);
    const nombre = ["Hoy", "Mañana", "Pasado mañana"][d.mas];
    return noCalza(`${nombre} es ${conSemana(dia)}, no ${otraSemana ? DIA[d.semana!] : `el ${d.numero}`}. ¿Qué día es?`, [elDia(dia), ...(dicho && !("accion" in dicho) ? [elDia(dicho)] : [])]);
  }
  if (d.numero !== undefined) {
    if (d.anio !== undefined) {
      const dia = d.mes === undefined ? null : fechaDeIso(`${d.anio}-${String(d.mes).padStart(2, "0")}-${String(d.numero).padStart(2, "0")}`);
      if (!dia) return null;
      if (dias(hoy, dia) < 0) return duda(`El ${diaYMes(dia)} de ${dia.anio} ya pasó. ¿Qué día es?`, []);
      return d.semana === undefined || d.semana === dia.diaSemana ? dia : noCalza(`El ${diaYMes(dia)} de ${dia.anio} es ${DIA[dia.diaSemana]}, no ${DIA[d.semana]}. ¿Qué día es?`, []);
    }
    const lejos = d.mes === undefined ? 62 : 400;
    const primero = buscarDia(hoy, lejos, (x) => mismoNumero(d, x));
    if (!primero) return null;
    // «El domingo 24» dicho un 23 es el del mes que viene, si ese sí cae domingo.
    const dia = d.semana === undefined ? primero : buscarDia(hoy, lejos, (x) => mismoNumero(d, x) && x.diaSemana === d.semana);
    if (dias(hoy, dia ?? primero) > MUY_LEJOS_DIAS) return duda(`El ${diaYMes(primero)} ya pasó. ¿Qué día es?`, []);
    if (dia) return dia;
    const cerca = [1, -1, 2, -2, 3, -3].map((n) => sumarDias(primero, n)).find((x) => x.diaSemana === d.semana && dias(hoy, x) >= 0);
    return noCalza(`El ${diaYMes(primero)} es ${DIA[primero.diaSemana]}, no ${DIA[d.semana!]}. ¿Qué día es?`, [elDia(primero), ...(cerca ? [elDia(cerca)] : [])]);
  }
  if (d.semana === undefined) return null;
  const faltan = (d.semana - hoy.diaSemana + 7) % 7 || 7;
  const dia = sumarDias(hoy, faltan);
  const cual = (a: FechaLocal, b: FechaLocal) => duda(`¿Cuál ${DIA[d.semana!]}?`, [elDia(a), elDia(b)]);
  if (d.cual === "este") return faltan === 7 ? cual(hoy, dia) : dia;
  // «El próximo viernes», dicho un miércoles, para unos es pasado mañana y para otros el de la otra semana.
  const estaSemana = faltan <= (7 - hoy.diaSemana) % 7;
  if (d.cual === "otro" || (d.cual === "proximo" && estaSemana)) return cual(dia, sumarDias(dia, 7));
  return dia;
}

/** Del primer al último día que dijo. Si ya empezó, `desde` queda antes de hoy: quien llama decide qué hacer con eso. */
function rangoDe(a: DiaDicho, b: DiaDicho, hoy: FechaLocal, quita: boolean): { desde: FechaLocal; hasta: FechaLocal } | Duda | null {
  const PREGUNTA = "¿De qué día a qué día?";
  const calza = (d: DiaDicho) => (x: FechaLocal) =>
    d.mas !== undefined ? dias(hoy, x) === d.mas : d.numero !== undefined ? mismoNumero(d, x) : x.diaSemana === d.semana;
  const finDesde = (desde: FechaLocal) => buscarDia(sumarDias(desde, 1), MAX_DIAS_SEGUIDOS, calza(b));

  let desde: FechaLocal | null;
  let hasta: FechaLocal | null;
  if (a.numero === undefined && a.semana === hoy.diaSemana) {
    // «Del miércoles al viernes» dicho un miércoles: ¿desde hoy, o los de la otra semana?
    const otro = sumarDias(hoy, 7);
    const [fin, finOtro] = [finDesde(hoy), finDesde(otro)];
    return fin && finOtro ? duda(PREGUNTA, [deA(hoy, fin), deA(otro, finOtro)]) : null;
  }
  if (a.numero !== undefined && a.mes === undefined && b.mes !== undefined) {
    // «Del 28 al 3 de enero»: el mes solo está en el final, y el inicio es el 28 que queda justo antes.
    hasta = buscarDia(hoy, 400, calza(b));
    desde = hasta && buscarDia(sumarDias(hasta, -1), 62, calza(a), -1);
  } else {
    // Con el mes dicho puede haber empezado ya («del 20 al 27 de diciembre»); sin él se busca de hoy en adelante.
    const primero = a.mes === undefined ? hoy : (buscarDia(hoy, MAX_DIAS_SEGUIDOS, calza(a), -1) ?? hoy);
    const seguido = finDesde(primero);
    desde = calza(a)(primero) && seguido && dias(hoy, seguido) >= 0 ? primero : buscarDia(hoy, 400, calza(a));
    hasta = desde && finDesde(desde);
  }
  if (!desde || !hasta) return null;
  if (dias(hoy, desde) > MUY_LEJOS_DIAS) return duda(`El ${diaYMes(hasta)} ya pasó. ${PREGUNTA}`, []);
  for (const [dicho, d] of [[a, desde], [b, hasta]] as const) {
    if (dicho.numero !== undefined && dicho.semana !== undefined && dicho.semana !== d.diaSemana) {
      return noCalza(`El ${diaYMes(d)} es ${DIA[d.diaSemana]}, no ${DIA[dicho.semana]}. ${PREGUNTA}`, [deA(desde, hasta)]);
    }
  }
  if (a.numero !== undefined && a.mes === undefined && b.mes === undefined && b.numero !== undefined) {
    // «Del 20 al 27» dicho el 23, sin mes: lo que queda de este, o el del mes que viene.
    const antes = buscarDia(sumarDias(hoy, -1), 31, calza(a), -1);
    const fin = antes && finDesde(antes);
    if (antes && fin && dias(hoy, fin) >= (quita ? 0 : 1)) return duda(PREGUNTA, [deA(quita ? antes : hoy, fin), deA(desde, hasta)]);
  }
  return { desde, hasta };
}

/** Los minutos del día que puede ser una hora: «3» son las 3 a. m. o las 3 p. m.; «3 p. m.», una sola. */
function lecturas({ n, min, momento }: HoraDicha): number[] {
  const [am, pm] = [(n % 12) * 60 + min, (n % 12) * 60 + min + 12 * 60];
  if (n > 12 || n === 0) return momento === null || momento === "24h" || (n > 12) === (momento === "pm" || momento === "tarde" || momento === "noche") ? [n * 60 + min] : [];
  // Las 12 de la noche son el final del día, no el principio.
  const medianoche = n === 12 && min === 0 ? [24 * 60] : [];
  switch (momento) {
    case "am":
    case "madrugada":
      return [am, ...medianoche];
    case "pm":
      return [pm];
    case "manana":
      return n === 12 ? [] : [am];
    case "tarde":
      return n === 12 || n <= 7 ? [pm] : [];
    case "noche":
      return n === 12 ? medianoche : n >= 6 ? [pm] : [];
    default:
      return n === 12 ? [pm, ...medianoche] : [am, pm];
  }
}

/** En qué rato cae cada parte del día al leer una hora suelta («en la tarde a las 3»). */
const HORAS_DE: Record<Exclude<Parte, "todo">, [number, number]> = { manana: [4 * 60, 12 * 60], tarde: [12 * 60, 19 * 60], noche: [18 * 60, 24 * 60] };

/**
 * Las horas que dijo, en minutos. Si no aclaró la mitad del día, la toma de lo que sí dijo («de 7 a 9 de la noche», «en
 * la tarde a las 3»); si no hay de dónde, de 1 a 6 es de la tarde, y se marca como supuesta. null si no cuadran.
 */
function horasDe(h: HorasDichas, parte: Parte | null): { desde: number; hasta: number; supuesta: boolean } | null {
  if (parte === "todo") return null;
  const fines = h.hasta ? lecturas(h.hasta) : null;
  if (fines && !fines.length) return null;
  const inicios = lecturas(h.desde).filter((x) => !parte || (x >= HORAS_DE[parte][0] && x < HORAS_DE[parte][1]));
  const sinAclarar = h.desde.momento === null && !parte;
  const deLaTarde = sinAclarar && h.desde.n <= 6;
  let desde: number | undefined;
  let supuesta = false;
  if (sinAclarar && h.hasta && h.hasta.momento !== null) desde = inicios.filter((x) => x < Math.max(...fines!)).at(-1);
  else {
    desde = inicios[deLaTarde ? 1 : 0];
    supuesta = deLaTarde;
  }
  if (desde === undefined || desde >= 24 * 60) return null;
  const inicio = desde;
  const hasta = fines ? fines.find((x) => x > inicio) : Math.min(inicio + 60, 24 * 60);
  return hasta === undefined ? null : { desde: inicio, hasta, supuesta };
}

/** Lo que dijo, con fechas. Quien llama ya revisó si sobran palabras o hay algo raro. */
function interpretar(f: Frase, hoy: FechaLocal, zona: string): Leida | null {
  if (f.contraria) return null;
  // En la pantalla no hace falta el verbo («mañana en la tarde»), pero «el bloqueo del viernes» no dice qué hacer con él.
  if (f.ambigua || (!f.accion && f.objeto)) return duda("¿Quieres apartar ese tiempo o quitar lo que tienes apartado?", ["Apartarlo", "Quitar lo apartado"]);
  const quita = f.accion === "quitar";
  // Varios días con un rato: uno por día, lo arma la IA.
  if ((f.hasta || f.semana) && (f.horas || (f.parte && f.parte !== "todo"))) return null;

  let desde: FechaLocal | null = null;
  let hasta: FechaLocal | null = null;
  if (f.semana) {
    const lunes = sumarDias(hoy, (8 - hoy.diaSemana) % 7 || 7);
    const domingo = sumarDias(lunes, -1);
    if (f.semana === "otra") {
      if (!quita) return null; // ¿de lunes a viernes o hasta el domingo?
      [desde, hasta] = [lunes, sumarDias(lunes, 6)];
    } else if (quita) [desde, hasta] = [hoy, domingo];
    else {
      const viernes = sumarDias(lunes, -3);
      return duda("¿De qué día a qué día?", [...(dias(hoy, viernes) >= 0 ? [deA(hoy, viernes)] : []), deA(hoy, domingo), deA(lunes, sumarDias(lunes, 4))]);
    }
  } else if (f.dia && f.hasta) {
    const r = rangoDe(f.dia, f.hasta, hoy, quita);
    if (!r || "accion" in r) return r;
    // Lo que ya pasó no se aparta; para quitar sí importa desde cuándo venía.
    [desde, hasta] = [!quita && dias(hoy, r.desde) < 0 ? hoy : r.desde, r.hasta];
  } else if (f.dia) {
    const r = fechaDe(f.dia, hoy);
    if (!r || "accion" in r) return r;
    if (f.diaAntes) {
      // La respuesta a una duda no puede cambiar un día que ya estaba claro.
      const antes = fechaDe(f.diaAntes, hoy);
      if (antes && !("accion" in antes) && dias(antes, r) !== 0) return null;
    }
    desde = r;
    if (f.seVa && !f.contestada) {
      if (f.horas || (f.parte && f.parte !== "todo")) return null;
      const domingo = sumarDias(r, (7 - r.diaSemana) % 7);
      return duda("¿Hasta qué día?", [deA(r, r), ...(dias(r, domingo) > 0 ? [`Hasta ${elDia(domingo).toLowerCase()}`] : []), `Hasta ${elDia(sumarDias(r, 7)).toLowerCase()}`]);
    }
  } else if (f.horas || (f.parte && f.parte !== "todo")) desde = hoy; // «apartar de 2 a 4», «no puedo en la tarde»
  else if (!quita || ((!f.objeto || f.objeto === "lo") && !f.evento)) return null;

  const varios = !!desde && !!hasta && dias(desde, hasta) > 0;
  const horas = f.horas ? horasDe(f.horas, f.parte) : null;
  if (f.horas && !horas) return null;
  const parte = horas ? null : f.parte;
  const unRato = !!horas || (parte !== null && parte !== "todo");

  if (quita) {
    const tramoParte = parte && parte !== "todo" ? parte : null;
    return {
      accion: "quitar",
      pedido: {
        quitarDesde: desde,
        quitarHasta: hasta ?? desde,
        tramo: horas ? { desde: horas.desde, hasta: horas.hasta } : tramoParte && FRANJA_QUITAR[tramoParte],
        tramoParte,
        puntual: !!f.horas && !f.horas.hasta,
        uno: f.uno,
        nombre: f.evento && !/^(?:citas?|compromisos?)$/i.test(f.evento.texto) ? f.evento.texto : null,
      },
    };
  }
  if (!desde) return null;
  if (!unRato && !parte) {
    const RATOS = ["En la mañana", "En la tarde", "Todo el día"];
    if (f.corto) return varios ? null : duda(`¿Qué rato del ${conSemana(desde)} aparto?`, RATOS);
    // «Tengo médico mañana» no dice cuánto del día. «El martes dentista», sin verbo, puede ser la mitad de otra frase.
    if (f.evento && !f.evento.entero && f.por !== "orden" && f.por !== "puede") return f.por === null || varios ? null : duda(`¿A qué hora es lo del ${conSemana(desde)}?`, RATOS);
  }
  const rato = horas ?? PARTES[parte ?? "todo"];
  return {
    accion: "apartar",
    pedido: {
      inicio: aUtc(desde, rato.desde, zona),
      fin: aUtc(varios ? hasta! : desde, rato.hasta, zona),
      dia: desde,
      ...(varios ? { hastaDia: hasta! } : {}),
      parte: horas ? null : (parte ?? "todo"),
      horas: horas && { desde: horas.desde, hasta: horas.hasta },
      motivo: f.motivo ?? f.evento?.texto ?? null,
      ...(horas?.supuesta ? { horaSupuesta: "ambas" as const } : {}),
    },
  };
}

/** La misma lectura dicha con todas las letras: el código la vuelve a leer igual. */
const enPalabras = (l: Exclude<Leida, Duda>) =>
  l.accion === "apartar" ? `apartar ${describirBloqueo(l.pedido)}` : `quitar lo ${describirQuitar(l.pedido).replace(/^el /, "del ")}`;

function leer(texto: string, ahora: Date, zona: string, nivel: number): Lectura | null {
  const f = leerFrase(texto);
  if (f.raro || f.otraCosa || f.sobran.length) return null;
  const r = interpretar(f, fechaLocal(ahora, zona), zona);
  if (r?.accion !== "duda") return r;
  // Por WhatsApp no hay opciones que tocar: cada una se da como frase entera (si trae otra duda, la primera salida).
  const ejemplos = nivel >= 2 ? [] : r.opciones.flatMap((o) => {
    const l = leer(`${texto} (${o})`, ahora, zona, nivel + 1);
    return !l ? [] : l.accion === "duda" ? l.ejemplos.slice(0, 1) : [enPalabras(l)];
  });
  return { ...r, ejemplos: [...new Set(ejemplos)] };
}

/**
 * Lee el pedido entero: apartar, quitar o la pregunta que falta. null si hay algo que el código no sabe explicar (dos
 * días sueltos, «los viernes», «después de las 3», palabras de más): eso lo entiende la IA o se le dice que no se entendió.
 */
export function leerPedido(texto: string, ahora: Date, zona: string): Lectura | null {
  return texto.length > 500 ? null : leer(texto, ahora, zona, 0);
}

/** «Hoy solo puedo en la mañana», «mañana trabajo»: dice cuándo sí, lo contrario de apartar. */
const DICE_QUE_SI = /^(?:puedo|podre|podria|trabajo|breteo|atiendo|recibo|libre|disponible|abro|abre|agend[a-z]*)$/;

/**
 * Lo que se alcanza a entender sin la IA (sin presupuesto, o si falló): la frase entera o, si trae más días, el primero
 * (la revisión avisa cuál quedó por fuera). null si algo no está claro, si se corrige a sí mismo o si en algún lado pide
 * quitar: apartar lo contrario de lo pedido, o la mitad sin decirlo, es peor que no entender.
 */
export function entenderBloqueo(texto: string, ahora: Date, zona: string): PedidoBloqueo | null {
  const entera = leerPedido(texto, ahora, zona);
  if (entera) return entera.accion === "apartar" ? entera.pedido : null;
  const frases = pedazos(texto).map(leerFrase);
  if (frases.some((f) => f.accion === "quitar" || f.contraria || f.raro || f.otraCosa)) return null;
  if (/\b(?:mejor|pero|sino|excepto|salvo|menos|[ou])\b/.test(sinTildes(texto))) return null;
  const [primera, ...otras] = frases.filter(hayCuando);
  // Un segundo rato sin su día («… y de 2 a 4») se perdería callado; «mañana y el viernes en la tarde» son dos tardes.
  if (!primera || otras.some((f) => !f.dia || ((f.horas || f.parte) && !primera.horas && !primera.parte))) return null;
  // Con palabras de más («el martes de 2 a 4 llevo a mi mamá») solo si dijo qué día y qué rato: la que no se entiende puede ser el día
  // («mañna en la tarde»), y sin día sería para hoy.
  if (primera.sobran.length && (!primera.dia || (!primera.horas && !primera.parte) || primera.sobran.some((p) => DICE_QUE_SI.test(p)))) return null;
  const r = interpretar(primera, fechaLocal(ahora, zona), zona);
  return r?.accion === "apartar" ? r.pedido : null;
}

/** Los días sueltos que se entienden sin duda en cualquier parte del texto: para avisar si alguno quedó sin tomar. */
export function diasMencionados(texto: string, ahora: Date, zona: string): FechaLocal[] {
  const hoy = fechaLocal(ahora, zona);
  return pedazos(texto).flatMap((p) => {
    const f = leerFrase(p);
    const dia = f.raro || !f.dia || f.hasta ? null : fechaDe(f.dia, hoy);
    return dia && !("accion" in dia) ? [dia] : [];
  });
}

// --- Cómo se dice --------------------------------------------------------------------------------------------------

/** "2:30 p. m." para confirmar; la medianoche del final del día es "12 a. m.". */
function hhmm(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "a. m." : "p. m."}`;
}

const delAl = (a: FechaLocal, b: FechaLocal) => `del ${DIA[a.diaSemana]} ${a.mes === b.mes ? a.dia : diaYMes(a)} al ${conSemana(b)}`;

/** "el jueves 12 de noviembre en la tarde" / "… de 2 p. m. a 4 p. m." */
export function describirBloqueo(p: Pick<PedidoBloqueo, "dia" | "parte" | "horas" | "hastaDia">): string {
  if (p.hastaDia) return `${delAl(p.dia, p.hastaDia)}, días enteros`;
  const fecha = `el ${conSemana(p.dia)}`;
  return p.horas ? `${fecha}, de ${hhmm(p.horas.desde)} a ${hhmm(p.horas.hasta)}` : `${fecha} ${PARTES[p.parte ?? "todo"].nombre}`;
}

/** Lo que se va a buscar para quitar: "el viernes 25 de diciembre en la tarde", "del lunes 28 al miércoles 30 de diciembre". */
export function describirQuitar(p: Pick<PedidoQuitar, "quitarDesde" | "quitarHasta" | "tramo" | "tramoParte" | "puntual">): string {
  if (!p.quitarDesde || !p.quitarHasta) return "que tienes apartado";
  if (dias(p.quitarDesde, p.quitarHasta) !== 0) return delAl(p.quitarDesde, p.quitarHasta);
  const fecha = `el ${conSemana(p.quitarDesde)}`;
  if (p.tramoParte) return `${fecha} ${PARTES[p.tramoParte].nombre}`;
  if (!p.tramo) return fecha;
  if (p.puntual) return `${fecha}, a ${/^1\b/.test(hhmm(p.tramo.desde)) ? "la" : "las"} ${hhmm(p.tramo.desde)}`;
  return `${fecha}, de ${hhmm(p.tramo.desde)} a ${hhmm(p.tramo.hasta)}`;
}

export const AYUDA_BLOQUEO =
  "Para apartar tiempo escríbeme, por ejemplo: «apartar mañana en la tarde», «apartar el viernes de 2 a 4» o «apartar hoy todo el día por una cita médica». Para quitarlo: «quita lo del viernes».";
