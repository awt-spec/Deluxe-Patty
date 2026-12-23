import { diasMencionados, entenderBloqueo, FRANJA_QUITAR, horasEnManana, leerPedido, NO_ES_AGENDA, PARTES, type HoraSupuesta, type Lectura, type Parte, type PedidoBloqueo } from "./bloquear";
import { hayCuando, leerFrase, pedazos, type Frase } from "./cuando";
import { aUtc, fechaIso, fechaLocal, minutosLocales, sumarDias, type FechaLocal } from "./tiempo";

// "Apartar tiempo" con IA: el corredor lo dice con sus palabras ("el martes tengo dentista de 2 a 4 y el viernes no
// trabajo") y el modelo devuelve operaciones (solo fechas ISO y horas HH:MM). Aquí, en código y sin efectos, se
// validan, se expanden las repeticiones a días concretos y se arman los textos que ve el corredor: el modelo nunca
// escribe una fecha que se muestre. También vive aquí la regla que decide si un mensaje es de la agenda propia y si
// el intérprete de código lo entendió entero (entonces no hace falta el modelo).

export type Rato = Parte | "horas";
export const RATOS_IA: Rato[] = ["todo", "manana", "tarde", "noche", "horas"];

/** Lo que devuelve el modelo (o el intérprete de la demo), sin revisar. */
export interface OperacionApartarCruda {
  tipo: "apartar" | "quitar" | "duda";
  desde?: string | null;
  hasta?: string | null;
  rato?: Rato | null;
  hora_inicio?: string | null;
  hora_fin?: string | null;
  repetir?: { dias_semana: number[]; hasta: string } | null;
  motivo?: string | null;
  pregunta?: string | null;
  opciones?: string[] | null;
  /** Qué hora(s) se supuso de la tarde sin que el corredor dijera a. m. ni p. m. (si falta, se busca en su texto). */
  hora_supuesta?: HoraSupuesta | null;
  /** El corredor ya dijo el periodo (tocó «¿Era de la mañana?»): no se supone ni se duda de la madrugada. */
  periodo_confirmado?: boolean;
  /** Quitar «lo de las 3»: el que empieza a esa hora, dure lo que dure. */
  puntual?: boolean;
  /** El código leyó con esto la frase entera: al abrirla desde un enlace no se vuelve a leer («mañana» ya sería otro día). */
  leida?: boolean;
}

/** Un rato concreto ya revisado (un día, o varios días enteros seguidos). */
export interface Apartado {
  clave: string;
  desde: string;
  hasta: string;
  rato: Rato;
  hora_inicio: string | null;
  hora_fin: string | null;
  motivo: string | null;
  /** Instantes UTC en ISO. */
  inicio: string;
  fin: string;
  /** "Martes 17 de noviembre · 2:00 a 4:00 p. m. · Dentista" (armado aquí). */
  texto: string;
  /** Hora que se entendió de la tarde sin que lo dijera: la tarjeta lo muestra con «¿Era de la mañana?». */
  hora_supuesta?: HoraSupuesta;
  /** El corredor ya eligió el periodo de esas horas. */
  hora_confirmada?: boolean;
}

export interface RangoQuitar {
  desde: string;
  hasta: string;
  inicio: string;
  fin: string;
  texto: string;
  /** «Lo de las 3»: el que empieza a esa hora, dure lo que dure. */
  puntual?: true;
}

export interface Duda {
  pregunta: string;
  opciones: string[];
}

export interface Revisado {
  apartados: Apartado[];
  quitar: RangoQuitar[];
  dudas: Duda[];
  /** Lo que se descartó y por qué, para decírselo al corredor. */
  notas: string[];
}

export const MAX_PEDIDO_APARTAR = 500;
export const DIAS_ADELANTE = 60;
export const DIAS_REPETIR = 90;
export const MAX_APARTADOS = 40;

const DIA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIA_SIN = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Texto de afuera que se muestra: sin etiquetas, sin saltos ni caracteres de control, recortado. */
export const textoLimpio = (t: unknown, max: number) =>
  String(t ?? "")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/**
 * Lo que escribió el corredor, para repetírselo en "Esto entendí": tal cual (React lo muestra escapado), solo sin
 * caracteres de control. A diferencia de `textoLimpio` conserva «<» y «>» (antes «<b>urgente</b>» se veía «burgente/b»);
 * al modelo sigue yendo la versión limpia.
 */
export const textoEco = (t: unknown, max: number) =>
  String(t ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** "2026-11-17" → fecha real (o null si no existe, como el 31 de noviembre). */
export function fechaDeIso(s: unknown): FechaLocal | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [a, m, d] = s.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  return { anio: a, mes: m, dia: d, diaSemana: f.getUTCDay() };
}

const diasEntre = (a: FechaLocal, b: FechaLocal) => Math.round((Date.UTC(b.anio, b.mes - 1, b.dia) - Date.UTC(a.anio, a.mes - 1, a.dia)) / 86_400_000);

/** "14:30" → minutos, solo en pasos de 15 minutos. */
function minutosHora(s: unknown): number | null {
  if (typeof s !== "string" || !/^\d{2}:\d{2}$/.test(s)) return null;
  const [h, m] = s.split(":").map(Number);
  if (h > 23 || m > 59 || m % 15 !== 0) return null;
  return h * 60 + m;
}

const hhmmIso = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** "martes 17 de noviembre" */
export const fechaTexto = (f: FechaLocal) => `${DIA[f.diaSemana]} ${f.dia} de ${MES[f.mes - 1]}`;

const sufijo = (min: number) => (min < 12 * 60 ? "a. m." : "p. m.");
const reloj = (min: number) => {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(min % 60).padStart(2, "0")}`;
};

/** "2:00 a 4:00 p. m." o "11:00 a. m. a 1:00 p. m." */
export function rangoHorasTexto(desde: number, hasta: number): string {
  return sufijo(desde) === sufijo(hasta)
    ? `${reloj(desde)} a ${reloj(hasta)} ${sufijo(hasta)}`
    : `${reloj(desde)} ${sufijo(desde)} a ${reloj(hasta)} ${sufijo(hasta)}`;
}

const RATO_TEXTO: Record<Parte, string> = {
  todo: "Todo el día",
  manana: "En la mañana (7 a 12)",
  tarde: "En la tarde (12 a 6)",
  noche: "En la noche (6 a 10)",
};

function textoApartado(desde: FechaLocal, hasta: FechaLocal, rato: Rato, horas: [number, number] | null, motivo: string | null): string {
  const partes =
    diasEntre(desde, hasta) > 0
      ? [`Del ${fechaTexto(desde)} al ${fechaTexto(hasta)}`, "Días enteros"]
      : [cap(fechaTexto(desde)), horas ? rangoHorasTexto(horas[0], horas[1]) : RATO_TEXTO[rato as Parte]];
  return [...partes, motivo].filter(Boolean).join(" · ");
}

/** Arma un apartado concreto (un día, o días enteros seguidos) con sus instantes y su texto. */
function armar(desde: FechaLocal, hasta: FechaLocal, rato: Rato, horas: [number, number] | null, motivo: string | null, zona: string): Apartado {
  const enteros = rato === "todo" || diasEntre(desde, hasta) > 0;
  const tramo = horas ?? [PARTES[(rato === "horas" ? "todo" : rato) as Parte].desde, PARTES[(rato === "horas" ? "todo" : rato) as Parte].hasta];
  const inicio = aUtc(desde, enteros ? 0 : tramo[0], zona);
  const fin = aUtc(enteros ? sumarDias(hasta, 1) : hasta, enteros ? 0 : tramo[1], zona);
  const r: Rato = enteros ? "todo" : rato;
  return {
    clave: `${fechaIso(desde)}|${fechaIso(hasta)}|${r}|${horas ? `${hhmmIso(horas[0])}-${hhmmIso(horas[1])}` : ""}`,
    desde: fechaIso(desde),
    hasta: fechaIso(hasta),
    rato: r,
    hora_inicio: !enteros && horas ? hhmmIso(horas[0]) : null,
    hora_fin: !enteros && horas ? hhmmIso(horas[1]) : null,
    motivo,
    inicio: inicio.toISOString(),
    fin: fin.toISOString(),
    texto: textoApartado(desde, hasta, r, enteros ? null : horas, motivo),
  };
}

/** Lo que aclara la mitad del día después de una hora. */
const DICE_CUAL = "(?:a\\.?\\s?m\\b|p\\.?\\s?m\\b|(?:de|en|por) la (?:manana|tarde|noche))";

/**
 * ¿Qué hora(s) dijo el corredor sin a. m./p. m. y quedaron de la tarde (1 a 6 p. m.)? Se busca en su texto "a las 3",
 * "de 2 a 4" y no "a las 3 pm", "de 2 a 4 pm", "a las 15" ni "3 de la tarde". El fin que no aparece en el texto (una hora derivada del
 * inicio) se mueve junto con el inicio.
 */
export function detectarHoraSupuesta(texto: string, inicio: number, fin: number): HoraSupuesta | undefined {
  const t = ` ${sinTildes(texto)} `;
  const sin = (min: number) => {
    const h = Math.floor(min / 60);
    if (h < 13 || h > 18) return false;
    const m = String(min % 60).padStart(2, "0");
    return new RegExp(
      `(?:\\b(?:a|de|desde|hasta)\\s+(?:las?\\s+)?|\\blas?\\s+)${h - 12}(?::${m})?\\b(?!\\s*(?:${DICE_CUAL}|:|(?:a|hasta|y|-)\\s*(?:las?\\s+)?\\d{1,2}(?::\\d{2})?\\s*${DICE_CUAL}))`,
    ).test(t);
  };
  const ini = sin(inicio);
  let f = sin(fin);
  const hf = Math.floor(fin / 60);
  if (ini && !f && hf >= 13 && hf <= 18 && !new RegExp(`\\b${hf - 12}\\b`).test(t)) f = true;
  const en: HoraSupuesta | undefined = ini && f ? "ambas" : ini ? "inicio" : f ? "fin" : undefined;
  return en && horasEnManana({ desde: inicio, hasta: fin }, en) ? en : undefined;
}

/** La operación que pasa el renglón a la mañana (las horas supuestas, 12 horas antes), o null si así no cuadra. */
export function operacionEnManana(a: Partial<Apartado>): OperacionApartarCruda | null {
  const ini = minutosHora(a.hora_inicio);
  const fin = minutosHora(a.hora_fin);
  const en = a.hora_supuesta;
  if (ini === null || fin === null || (en !== "inicio" && en !== "fin" && en !== "ambas")) return null;
  const h = horasEnManana({ desde: ini, hasta: fin }, en);
  if (!h) return null;
  return { tipo: "apartar", desde: a.desde, hasta: a.desde, rato: "horas", hora_inicio: hhmmIso(h.desde), hora_fin: hhmmIso(h.hasta), motivo: a.motivo ?? null, periodo_confirmado: true };
}

/**
 * Los días que nombró el corredor («mañana», «el viernes»), si no dijo también números, semanas ni rangos: con eso se
 * revisa que la IA no se haya ido a otro día. null si no alcanza para saberlo.
 */
function diasNombrados(texto: string, hoy: FechaLocal): { nombre: string; es: (d: FechaLocal) => boolean; fecha: FechaLocal }[] | null {
  const t = ` ${sinTildes(texto)} `;
  if (
    /\b(?:semana|mes|quincena|dias?\s+\d|el\s+\d{1,2}\b|(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+\d{1,2}\b|del?\s+\d{1,2}\s+(?:al|de|hasta)\b|\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre))/.test(t)
  )
    return null;
  // «La mañana» y «esta mañana» son un rato; «mañana» sola es el día.
  const sinRatos = t.replace(/\b(?:la|esta)\s+manana\b/g, " ");
  const relativos = [
    { nombre: "hoy", mas: 0, re: /\b(?:hoy|ahorita|esta\s+(?:manana|tarde|noche))\b/ },
    { nombre: "pasado mañana", mas: 2, re: /\bpasado\s+manana\b/ },
    { nombre: "mañana", mas: 1, re: /\bmanana\b/ },
  ].filter(({ nombre, re }) => re.test(nombre === "mañana" ? sinRatos.replace(/\bpasado\s+manana\b/g, " ") : nombre === "hoy" ? t : sinRatos));
  // «Hasta mañana», «de mañana en ocho»: nombra un día pero habla de otros.
  if (relativos.length && /\b(?:hasta|desde|partir|entre|en (?:ocho|quince))\b/.test(t)) return null;
  const dichos = relativos.map(({ nombre, mas }) => {
    const fecha = sumarDias(hoy, mas);
    return { nombre, fecha, es: (d: FechaLocal) => diasEntre(fecha, d) === 0 };
  });
  DIA_SIN.forEach((d, i) => {
    if (new RegExp(`\\b${d}s?\\b`).test(t)) dichos.push({ nombre: DIA[i], fecha: proximo(sumarDias(hoy, 1), i), es: (x) => x.diaSemana === i });
  });
  return dichos.length ? dichos : null;
}

/** El próximo día de la semana `ds` desde `hoy` (hoy incluido). */
const proximo = (hoy: FechaLocal, ds: number) => sumarDias(hoy, (ds - hoy.diaSemana + 7) % 7);

/**
 * Revisa lo que devolvió el modelo: fechas reales y no pasadas, hasta 60 días adelante (90 si es una repetición
 * explícita), horas en pasos de 15 minutos con el inicio antes del fin, horas de madrugada como duda, repeticiones
 * expandidas a días concretos, hasta 40 apartados por pedido, y un día que no coincide con el que dijo el corredor como
 * duda. Lo que no sirve se descarta con una nota.
 *
 * Si el código lee la frase entera y pide quitar, o le falta un dato, manda esa lectura: la IA no puede volver apartar
 * un «borra lo del viernes» ni escoger por su cuenta la hora de «mañana tengo médico».
 */
export function revisarOperaciones(crudas: unknown, ctx: { ahora: Date; zona: string; texto: string }): Revisado {
  const { ahora, zona } = ctx;
  const hoy = fechaLocal(ahora, zona);
  const limite = sumarDias(hoy, DIAS_ADELANTE);
  const limiteRepetir = sumarDias(hoy, DIAS_REPETIR);
  const ahoraMin = minutosLocales(ahora, zona);
  const nombrados = diasNombrados(ctx.texto, hoy);
  const out: Revisado = { apartados: [], quitar: [], dudas: [], notas: [] };
  const nota = (t: string) => !out.notas.includes(t) && out.notas.push(t);
  let lista: OperacionApartarCruda[] = Array.isArray(crudas) ? crudas.slice(0, 30) : [];
  let soloPidio: "apartar" | "quitar" | null = null;
  if (!lista.some((c) => c?.leida)) {
    const l = leerPedido(ctx.texto, ahora, zona);
    if (l?.accion === "quitar" || (l?.accion === "duda" && !l.contradice)) lista = [operacionDeLectura(l)];
    const f = leerFrase(ctx.texto);
    if (f.por === "orden" && !f.contraria && !f.cuandoAntes) soloPidio = f.accion;
  }
  const entera = lista.some((c) => c?.leida);
  const vistos = new Set<string>();
  let recortado = false;
  const poner = (a: Apartado) => {
    if (vistos.has(a.clave)) return;
    if (out.apartados.length >= MAX_APARTADOS) {
      recortado = true;
      return;
    }
    vistos.add(a.clave);
    out.apartados.push(a);
  };
  /** Un día suelto que no es ninguno de los que dijo: se pregunta. */
  const esOtroDia = (d: FechaLocal) => {
    if (entera || !nombrados || nombrados.some((n) => n.es(d))) return false;
    out.dudas.push({
      pregunta: `Dijiste ${nombrados.map((n) => n.nombre).join(" o ")}, pero el ${d.dia} de ${MES[d.mes - 1]} es ${DIA[d.diaSemana]}. ¿Qué día es?`,
      opciones: nombrados.map((n) => `El ${fechaTexto(n.fecha)}`).slice(0, 3),
    });
    return true;
  };
  /** De 1 a 5 de la mañana casi siempre es de la tarde: se pregunta. */
  const esMadrugada = (c: OperacionApartarCruda, inicio: number, dia: FechaLocal) => {
    if (inicio >= 6 * 60 || c.periodo_confirmado) return false;
    out.dudas.push({
      pregunta: `¿Las ${reloj(inicio)} del ${fechaTexto(dia)} son de la mañana o de la tarde?`,
      opciones: [`A las ${reloj(inicio)} de la mañana`, `A las ${reloj(inicio)} de la tarde`],
    });
    return true;
  };
  /** «Todos los viernes hasta…»: qué días de la semana y hasta cuándo. null si no se entiende. */
  const repeticion = (r: NonNullable<OperacionApartarCruda["repetir"]>, desde: FechaLocal) => {
    const dias = (Array.isArray(r.dias_semana) ? r.dias_semana : []).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7).map((n) => n % 7);
    const fin = fechaDeIso(r.hasta);
    if (dias.length && fin && diasEntre(desde, fin) >= 0) return { dias, fin };
    nota("No entendí hasta cuándo se repite; esa parte no la tomé.");
    return null;
  };
  /** ¿Ese rato de hoy ya terminó? */
  const yaPaso = (f: FechaLocal, finMin: number) => fechaIso(f) === fechaIso(hoy) && finMin <= ahoraMin;

  for (const c of lista) {
    if (!c || typeof c !== "object") continue;
    if (c.tipo === "duda") {
      const pregunta = textoLimpio(c.pregunta, 200);
      if (!pregunta) continue;
      const opciones = (Array.isArray(c.opciones) ? c.opciones : []).map((o) => textoLimpio(o, 40)).filter(Boolean).slice(0, 4);
      out.dudas.push({ pregunta, opciones });
      continue;
    }
    const desde = fechaDeIso(c.desde);
    const hasta = c.hasta ? fechaDeIso(c.hasta) : desde;
    if (!desde || !hasta || diasEntre(desde, hasta) < 0) {
      nota("Una parte traía una fecha que no existe; esa no la tomé.");
      continue;
    }
    if (soloPidio && (c.tipo === "apartar" || c.tipo === "quitar") && c.tipo !== soloPidio) {
      out.dudas.push({ pregunta: `¿El ${fechaTexto(desde)} quieres apartarlo o quitar lo que tienes apartado?`, opciones: ["Apartarlo", "Quitar lo apartado"] });
      continue;
    }
    if (c.tipo === "quitar") {
      const r = c.repetir && typeof c.repetir === "object" ? repeticion(c.repetir, desde) : undefined;
      if (r === null) continue;
      const ultimo = r?.fin ?? hasta;
      if (diasEntre(hoy, ultimo) < 0) {
        nota(`Lo del ${fechaTexto(ultimo)} ya pasó: no hay nada que quitar.`);
        continue;
      }
      const d = diasEntre(hoy, desde) < 0 ? hoy : desde;
      const h = diasEntre(d, ultimo) > DIAS_REPETIR ? sumarDias(d, DIAS_REPETIR) : ultimo;
      if (!r && diasEntre(d, h) === 0 && esOtroDia(d)) continue;
      const enParte = c.rato && c.rato !== "todo" ? c.rato : null;
      if (enParte || r) {
        // «Quita lo del viernes en la tarde»: la mañana sigue apartada. «Lo de los viernes»: el sábado de en medio también.
        const [a, b] = !enParte ? [0, 24 * 60] : enParte === "horas" ? [minutosHora(c.hora_inicio), minutosHora(c.hora_fin)] : [FRANJA_QUITAR[enParte]?.desde ?? null, FRANJA_QUITAR[enParte]?.hasta ?? null];
        if (a === null || b === null || b <= a) {
          nota(`No entendí qué horas quitar del ${fechaTexto(d)}; ahí no quité nada.`);
          continue;
        }
        if (enParte === "horas" && esMadrugada(c, a, d)) continue;
        const rato = !enParte ? "" : enParte === "horas" ? ` (${rangoHorasTexto(a, b)})` : ` ${PARTES[enParte].nombre}`;
        for (let x = d; diasEntre(x, h) >= 0 && out.quitar.length < MAX_APARTADOS; x = sumarDias(x, 1)) {
          if (r && !r.dias.includes(x.diaSemana)) continue;
          out.quitar.push({ desde: fechaIso(x), hasta: fechaIso(x), inicio: aUtc(x, a, zona).toISOString(), fin: aUtc(x, b, zona).toISOString(), texto: `${cap(fechaTexto(x))}${rato}`, ...(c.puntual && enParte === "horas" ? { puntual: true as const } : {}) });
        }
        continue;
      }
      out.quitar.push({
        desde: fechaIso(d),
        hasta: fechaIso(h),
        inicio: aUtc(d, 0, zona).toISOString(),
        fin: aUtc(sumarDias(h, 1), 0, zona).toISOString(),
        texto: diasEntre(d, h) > 0 ? `Del ${fechaTexto(d)} al ${fechaTexto(h)}` : cap(fechaTexto(d)),
      });
      continue;
    }
    if (c.tipo !== "apartar") {
      nota("Una parte no la entendí.");
      continue;
    }
    const rato = RATOS_IA.includes(c.rato as Rato) ? (c.rato as Rato) : null;
    if (!rato) {
      nota(`No entendí qué parte del día del ${fechaTexto(desde)}.`);
      continue;
    }
    let horas: [number, number] | null = null;
    if (rato === "horas") {
      const a = minutosHora(c.hora_inicio);
      const b = minutosHora(c.hora_fin);
      if (a === null || b === null || b <= a) {
        nota(`Las horas del ${fechaTexto(desde)} no cuadran (tienen que ser en cuartos de hora y la primera antes que la segunda).`);
        continue;
      }
      if (esMadrugada(c, a, desde)) continue;
      horas = [a, b];
    }
    // Hora que se entendió de la tarde sin que lo dijera: se marca para que la tarjeta se lo muestre.
    let supuesta: HoraSupuesta | undefined;
    if (horas && !c.periodo_confirmado) {
      const dada = c.hora_supuesta;
      const en = dada === undefined ? detectarHoraSupuesta(ctx.texto, horas[0], horas[1]) : dada === "inicio" || dada === "fin" || dada === "ambas" ? dada : undefined;
      if (en && horasEnManana({ desde: horas[0], hasta: horas[1] }, en)) supuesta = en;
    }
    const marcas = (x: Apartado): Apartado => ({ ...x, ...(supuesta ? { hora_supuesta: supuesta } : {}), ...(c.periodo_confirmado && horas ? { hora_confirmada: true } : {}) });
    const motivo = textoLimpio(c.motivo, 60) || null;
    if (c.repetir && typeof c.repetir === "object") {
      const r = repeticion(c.repetir, desde);
      if (!r) continue;
      let { fin } = r;
      if (diasEntre(hoy, fin) > DIAS_REPETIR) {
        fin = limiteRepetir;
        nota(`Lo que se repite lo aparté hasta el ${fechaTexto(fin)} (máximo ${DIAS_REPETIR} días).`);
      }
      for (let d = diasEntre(hoy, desde) < 0 ? hoy : desde; diasEntre(d, fin) >= 0; d = sumarDias(d, 1)) {
        if (!r.dias.includes(d.diaSemana)) continue;
        if (yaPaso(d, horas ? horas[1] : rato === "horas" ? 24 * 60 : PARTES[rato as Parte].hasta)) continue;
        poner(marcas(armar(d, d, rato, horas, motivo, zona)));
      }
      continue;
    }
    if (diasEntre(hoy, hasta) < 0 || (diasEntre(hoy, desde) < 0 && desde === hasta)) {
      nota(`El ${fechaTexto(desde)} ya pasó; no lo aparté.`);
      continue;
    }
    if (diasEntre(hoy, hasta) > DIAS_ADELANTE) {
      nota(`Solo aparto hasta ${DIAS_ADELANTE} días adelante (hasta el ${fechaTexto(limite)}); lo del ${fechaTexto(hasta)} pídemelo más cerca.`);
      continue;
    }
    const inicioReal = diasEntre(hoy, desde) < 0 ? hoy : desde;
    if (diasEntre(inicioReal, hasta) === 0 && esOtroDia(inicioReal)) continue;
    const finMin = horas ? horas[1] : PARTES[(rato === "horas" ? "todo" : rato) as Parte].hasta;
    if (rato === "todo" || diasEntre(inicioReal, hasta) === 0) {
      if (diasEntre(inicioReal, hasta) === 0 && yaPaso(inicioReal, finMin)) {
        nota(`Ese rato de hoy ya pasó; no lo aparté.`);
        continue;
      }
      poner(marcas(armar(inicioReal, hasta, rato, horas, motivo, zona)));
    } else {
      // La mañana (o unas horas) de varios días: uno por día, como en el formulario.
      for (let d = inicioReal; diasEntre(d, hasta) >= 0; d = sumarDias(d, 1)) {
        if (!yaPaso(d, finMin)) poner(marcas(armar(d, d, rato, horas, motivo, zona)));
      }
    }
  }
  // Guardar la mitad sin decirlo es lo mismo que no apartar la otra: se le avisa qué quedó por fuera.
  if (!entera && out.apartados.length + out.quitar.length > 0 && !out.dudas.length && !out.notas.length) {
    for (const d of diasMencionados(ctx.texto, ahora, zona)) {
      const f = fechaIso(d);
      if (![...out.apartados, ...out.quitar].some((x) => x.desde <= f && x.hasta >= f)) nota(`No tomé lo del ${fechaTexto(d)}: dímelo aparte.`);
    }
  }
  if (recortado) nota(`Aparto hasta ${MAX_APARTADOS} ratos por pedido; el resto pídemelo aparte.`);
  out.apartados.sort((a, b) => a.inicio.localeCompare(b.inicio));
  return out;
}

/** Lo que entendió el intérprete de código, como operación (para pasar por la misma revisión). */
export function operacionDeCodigo(p: PedidoBloqueo): OperacionApartarCruda {
  return {
    tipo: "apartar",
    desde: fechaIso(p.dia),
    hasta: p.hastaDia ? fechaIso(p.hastaDia) : null,
    rato: p.horas ? "horas" : (p.parte ?? "todo"),
    hora_inicio: p.horas ? hhmmIso(p.horas.desde) : null,
    hora_fin: p.horas ? hhmmIso(Math.min(p.horas.hasta, 23 * 60 + 45)) : null,
    motivo: p.motivo,
    // null: el código ya sabe que dijo cuál era («de 2 a 4 pm»); sin el dato, la revisión lo buscaría en el texto.
    ...(p.horas ? { hora_supuesta: p.horaSupuesta ?? null } : {}),
  };
}

/** Cualquier lectura del código como operación: así va por el enlace de Patty y por la misma revisión que lo de la IA. */
export function operacionDeLectura(l: Lectura): OperacionApartarCruda {
  if (l.accion === "apartar") return { ...operacionDeCodigo(l.pedido), leida: true };
  if (l.accion === "duda") return { tipo: "duda", pregunta: l.pregunta, opciones: l.opciones, leida: true };
  const p = l.pedido;
  if (!p.quitarDesde || !p.quitarHasta) return { tipo: "duda", pregunta: "¿De qué día quieres quitarlo?", opciones: ["Hoy", "Mañana"], leida: true };
  return {
    tipo: "quitar",
    desde: fechaIso(p.quitarDesde),
    hasta: fechaIso(p.quitarHasta),
    rato: p.tramoParte ?? (p.tramo ? "horas" : null),
    hora_inicio: p.tramo && !p.tramoParte ? hhmmIso(p.tramo.desde) : null,
    hora_fin: p.tramo && !p.tramoParte ? hhmmIso(Math.min(p.tramo.hasta, 23 * 60 + 45)) : null,
    // El código ya resolvió si era de la mañana o de la tarde.
    ...(p.tramo && !p.tramoParte ? { periodo_confirmado: true, ...(p.puntual ? { puntual: true } : {}) } : {}),
    leida: true,
  };
}

/**
 * ¿Ese rato apartado cabe entero en lo que pidió quitar? Lo que dura más se queda: por «quita lo de mañana» no se van las
 * vacaciones, que ahí le caería una visita. Lo que ya empezó cuenta desde ahora.
 */
export function cabeEnLoPedido(b: { inicio: Date | string; fin: Date | string }, q: { inicio: Date | string; fin: Date | string; puntual?: boolean }, ahora: Date): boolean {
  const ms = (x: Date | string) => new Date(x).getTime();
  if (q.puntual) return ms(b.inicio) === ms(q.inicio);
  return Math.max(ms(b.inicio), ahora.getTime()) >= ms(q.inicio) && ms(b.fin) <= ms(q.fin);
}

// --- ¿Es de la agenda propia? ------------------------------------------------------------------------------------

const DIA_O_RATO = "(?:hoy|manana|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|mes|el \\d|del? \\d|las? \\d|en la|toda?)";
const PREFIJO_DIA = `(?:(?:hoy|manana|pasado manana|el (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|\\d{1,2})|este (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)|la (?:otra|proxima) semana|esta semana)\\s*,?\\s+)?`;
const VERBOS =
  "(?:no puedo|no voy a poder|no podre|no trabajo|no voy a trabajar|estoy ocupad[ao]|estare ocupad[ao]|voy a estar ocupad[ao]|estoy de vacaciones|me voy de vacaciones|voy a estar de vacaciones|estare de vacaciones|llego tarde|voy a llegar tarde|salgo temprano|me tengo que ir temprano|tengo (?:una? )?(?:cita (?:medica|con el (?:doctor|medico|dentista))|dentista|medico|doctor|reunion|compromiso|clase|examen|viaje|evento personal))";

/**
 * ¿El mensaje habla de la agenda propia aunque no empiece con "apartar"? Regla conservadora para no robarle mensajes
 * a los demás flujos: "no puedo el viernes", "la otra semana estoy de vacaciones", "mañana llego tarde…", "el
 * martes tengo dentista…", "todos los jueves en la mañana llevo a mi mamá…", "borra el bloqueo del viernes", "al final
 * sí puedo mañana". Nada con enlaces, clientes, visitas o casas, ni textos largos; una pregunta, solo si pide hacerlo
 * ("¿me apartas mañana?", no "¿tengo cita mañana?").
 */
export function pideApartarLibre(texto: string): boolean {
  const t = sinTildes(texto).trim();
  if (!t || t.length > 300 || /https?:\/\//.test(t)) return false;
  const f = leerFrase(texto);
  if (f.otraCosa) return false;
  const pregunta = /[¿?]/.test(t);
  if (f.accion && !(pregunta && f.por !== "orden")) {
    // Todo lo que dice es de la agenda: qué hacer, cuándo y, si acaso, por qué.
    if (!f.sobran.length && (hayCuando(f) || (f.accion === "quitar" && (f.objeto === "bloqueo" || f.objeto === "rato" || (!!f.evento && !f.ambigua))))) return true;
    // «El bloqueo», «lo que aparté»: solo existe en la agenda, aunque diga algo más.
    if (f.accion === "quitar" && f.por === "orden" && f.objeto === "bloqueo" && !NO_ES_AGENDA.test(t)) return true;
  }
  // Con varias cosas («el martes de 2 a 4 dentista y el viernes no trabajo»), si empieza hablando de la agenda y alguna
  // parte está clara. Si empieza por otro lado («le encantó, el viernes no puedo») no se le roba a otro flujo.
  if (!pregunta && !NO_ES_AGENDA.test(t)) {
    const partes = pedazos(texto).map(leerFrase).filter((p) => p.accion || p.sobran.length || p.raro || hayCuando(p));
    // «Aparta el finde», «quita lo de ayer»: el cuándo no se sabe leer. «Quita todo» o «borra la última» no dicen cuándo.
    const sinLeer = (p: Frase) => p.raro && p.por === "orden" && (p.accion === "apartar" || !!p.objeto || !!p.evento);
    // «Si puedo mañana, voy» no libera nada: decir que puede solo cuenta si no dice nada más.
    const vale = (p: Frase) => p.accion === "apartar" || p.por === "orden" || partes.every((x) => !x.sobran.length);
    if (partes.length && !partes[0].sobran.length && partes.some((p) => p.accion && !p.sobran.length && !p.otraCosa && vale(p) && (hayCuando(p) || sinLeer(p)))) return true;
  }
  if (pregunta || /\b(?:cliente|clienta|visita|casa|propiedad|lote|apartamento|anuncio|foto)s?\b/.test(t)) return false;
  if (new RegExp(`^${PREFIJO_DIA}${VERBOS}\\b`).test(t)) return new RegExp(`\\b${DIA_O_RATO}`).test(t);
  if (/^(?:todos los|cada) (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(t)) {
    return /\b(?:no puedo|tengo|llevo|voy|estoy|apart|bloque|ocupad)/.test(t);
  }
  return false;
}

/**
 * Lo que el código da por entendido para apartar, sin la IA: un solo día o un rango, con su rato. null si pide quitar, si
 * le falta un dato o si trae algo que no sabe leer (`leerPedido` dice cuál de las tres).
 */
export function codigoLoEntiende(texto: string, ahora: Date, zona: string): PedidoBloqueo | null {
  const l = leerPedido(texto, ahora, zona);
  return l?.accion === "apartar" ? l.pedido : null;
}

// --- Choques con visitas -----------------------------------------------------------------------------------------

export interface VisitaAgenda {
  id?: string;
  inicio: string | Date;
  fin: string | Date;
  nombre?: string | null;
}

/** Las visitas que caen dentro de cada apartado (por clave). No se cancela nada: solo se avisa. */
export function choquesConVisitas(apartados: Pick<Apartado, "clave" | "inicio" | "fin">[], visitas: VisitaAgenda[]): Record<string, VisitaAgenda[]> {
  const ms = (d: string | Date) => (d instanceof Date ? d.getTime() : Date.parse(d));
  const out: Record<string, VisitaAgenda[]> = {};
  for (const a of apartados) {
    const encima = visitas.filter((v) => ms(v.inicio) < ms(a.fin) && ms(v.fin) > ms(a.inicio));
    if (encima.length) out[a.clave] = encima;
  }
  return out;
}

// --- Contexto para el modelo y la demo ---------------------------------------------------------------------------

/** Hoy y los próximos días con su día de la semana, para que el modelo no tenga que calcularlos. */
export function contextoFechas(ahora: Date, zona: string, horarios: { dia_semana: number; hora_inicio: string; hora_fin: string }[]): string {
  const hoy = fechaLocal(ahora, zona);
  const min = minutosLocales(ahora, zona);
  const calendario = Array.from({ length: 35 }, (_, i) => {
    const d = sumarDias(hoy, i);
    return `${fechaIso(d)} ${DIA_SIN[d.diaSemana]}${i === 0 ? " (hoy)" : i === 1 ? " (mañana)" : ""}`;
  });
  const porDia = DIA_SIN.map((d, i) => {
    const franjas = horarios.filter((h) => h.dia_semana === i).map((h) => `${h.hora_inicio.slice(0, 5)}-${h.hora_fin.slice(0, 5)}`);
    return `${d}: ${franjas.join(", ") || "no enseña casas"}`;
  });
  return [
    `<ahora>Hoy es ${DIA_SIN[hoy.diaSemana]} ${fechaIso(hoy)}; son las ${hhmmIso(min)} (zona ${zona}).</ahora>`,
    `<calendario>\n${calendario.join("\n")}\n</calendario>`,
    `<horario_de_visitas>\n${porDia.join("\n")}\n</horario_de_visitas>`,
  ].join("\n\n");
}

/**
 * Demo: lo entiende el código, sin gastar. Primero la frase entera; si no, por pedazos ("… y el viernes …"), donde el que
 * no dice qué hacer o qué día sigue con lo del anterior ("quita lo del viernes y lo del lunes", "el martes de 2 a 4 y de
 * 5 a 6"). "La otra semana" es de lunes a domingo. Si pide quitar y algo quedó sin leer, pregunta: en "mañana ya puedo,
 * menos de 2 a 4" lo que falta es justo lo que sigue ocupado.
 */
export function interpretarApartadoDemo(texto: string, ahora: Date, zona: string): OperacionApartarCruda[] {
  const entera = leerPedido(texto, ahora, zona);
  if (entera) return [operacionDeLectura(entera)];
  const ops: OperacionApartarCruda[] = [];
  let quitando = false;
  let sinLeer = false;
  let dia = "";
  for (const pedazo of pedazos(texto)) {
    const f = leerFrase(pedazo);
    if (f.accion) quitando = f.accion === "quitar";
    if (f.semana === "otra" && !quitando) {
      const hoy = fechaLocal(ahora, zona);
      const lunes = sumarDias(hoy, (1 - hoy.diaSemana + 7) % 7 || 7);
      ops.push({ tipo: "apartar", desde: fechaIso(lunes), hasta: fechaIso(sumarDias(lunes, 6)), rato: "todo" });
      continue;
    }
    if (!hayCuando(f) || f.raro) {
      sinLeer ||= f.raro || f.otraCosa || f.sobran.length > 0;
      continue;
    }
    const conDia = f.dia || f.semana ? pedazo : `${dia} ${pedazo}`;
    const l = leerPedido(f.accion ? conDia : `${quitando ? "quita" : "aparta"} ${conDia}`, ahora, zona);
    if (l?.accion === "quitar" && l.pedido.quitarDesde) dia = `el ${fechaTexto(l.pedido.quitarDesde)}`;
    // Sin la IA, un pedazo con palabras de más todavía sirve para apartar; para quitar, no.
    const leido = l?.accion === "apartar" ? l.pedido : l || quitando ? null : entenderBloqueo(`aparta ${conDia}`, ahora, zona);
    if (leido) {
      dia = `el ${fechaTexto(leido.dia)}`;
      ops.push(operacionDeCodigo(leido));
    } else if (l) ops.push({ ...operacionDeLectura(l), leida: false }); // es solo este pedazo
    else sinLeer = true;
  }
  if (sinLeer && ops.some((o) => o.tipo === "quitar")) {
    return [{ tipo: "duda", pregunta: "No entendí todo y no quiero quitar de más. ¿Qué día y qué horas quito? Por ejemplo, «quita lo del viernes en la tarde».", opciones: [] }];
  }
  if (!ops.length) {
    ops.push({ tipo: "duda", pregunta: "En la demostración entiendo frases como «el martes de 2 a 4 y el viernes todo el día». ¿Me lo dices así?", opciones: [] });
  }
  return ops;
}

// --- Para pasar una propuesta por un enlace (de Patty a la pantalla) ---------------------------------------------

/** Texto y operaciones en base64url (sin caracteres que el chat no acepte en un enlace del panel). */
export function empacarPropuesta(texto: string, ops: OperacionApartarCruda[]): string {
  return Buffer.from(JSON.stringify({ t: texto.slice(0, MAX_PEDIDO_APARTAR), o: ops.slice(0, 30) }), "utf8").toString("base64url");
}

export function desempacarPropuesta(p: unknown): { texto: string; ops: OperacionApartarCruda[] } | null {
  if (typeof p !== "string" || p.length > 12_000 || !/^[A-Za-z0-9_-]+$/.test(p)) return null;
  try {
    const x = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as { t?: unknown; o?: unknown };
    if (typeof x.t !== "string" || !Array.isArray(x.o)) return null;
    return { texto: x.t.slice(0, MAX_PEDIDO_APARTAR), ops: x.o as OperacionApartarCruda[] };
  } catch {
    return null;
  }
}

/** "Aparté 3 ratos" / "Aparté el martes 17…" para el resumen. */
export function resumenGuardado(n: number, quitados: number): string {
  const a = n ? `Aparté ${n === 1 ? "1 rato" : `${n} ratos`}` : "";
  const q = quitados ? `${a ? " y quité" : "Quité"} ${quitados === 1 ? "1 rato apartado" : `${quitados} ratos apartados`}` : "";
  return `${a}${q}.` === "." ? "No había nada que cambiar." : `${a}${q}.`;
}
