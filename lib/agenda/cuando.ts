import type { Parte } from "./bloquear";

// Lee una frase de agenda de izquierda a derecha: qué pide (apartar o quitar), qué día y qué rato. Antes cada dato se
// buscaba por su lado y lo que no calzaba se adivinaba: en «apartar mañana» se perdía el día y en «borra el bloqueo del
// viernes» se perdía el verbo. Aquí cada palabra tiene que explicarse: la que puede cambiar el cuándo y no se sabe leer
// marca la frase como `raro`, y la desconocida queda en `sobran`; con cualquiera de las dos la frase no se da por
// entendida y no se guarda nada. No sabe qué día es hoy: las fechas las pone bloquear.ts.

/** Un día como lo dijo («mañana», «el viernes 25», «el 24 de diciembre»), todavía sin volverlo fecha. */
export interface DiaDicho {
  /** 0 hoy, 1 mañana, 2 pasado mañana. */
  mas?: number;
  /** 0 domingo … 6 sábado. */
  semana?: number;
  cual?: "este" | "proximo" | "otro";
  numero?: number;
  mes?: number;
  anio?: number;
}

/** Una hora como la dijo: el número y la mitad del día que nombró (null si no la nombró). */
export interface HoraDicha {
  n: number;
  min: number;
  momento: "am" | "pm" | "manana" | "tarde" | "noche" | "madrugada" | "24h" | null;
}

export interface HorasDichas {
  desde: HoraDicha;
  /** null si dijo una sola hora («a las 3»). */
  hasta: HoraDicha | null;
}

export type Accion = "apartar" | "quitar";

export interface Frase {
  accion: Accion | null;
  /** Cómo lo pidió: con una orden («aparta», «borra»), diciendo si puede («no puedo», «ya puedo») o contando un compromiso. */
  por: "orden" | "puede" | "compromiso" | null;
  /** Ya había dicho un día o un rato antes de pedir («el martes dentista y quita lo del viernes»). */
  cuandoAntes: boolean;
  /** Pide las dos cosas («quita lo del viernes y aparta el lunes»). */
  contraria: boolean;
  /** «Libérame el viernes» puede ser apartarlo o quitar lo apartado. */
  ambigua: boolean;
  /** «Me voy de vacaciones el viernes»: dice cuándo empieza, no cuándo termina. */
  seVa: boolean;
  dia: DiaDicho | null;
  /** Último día, si son varios. */
  hasta: DiaDicho | null;
  /** «Hasta el domingo» sin decir desde cuándo: solo sirve como respuesta a una duda. */
  soloHasta: DiaDicho | null;
  semana: "esta" | "otra" | null;
  parte: Parte | null;
  horas: HorasDichas | null;
  motivo: string | null;
  /** El compromiso que nombró; `entero` si ocupa el día completo (vacaciones, viaje). */
  evento: { texto: string; entero: boolean } | null;
  /** De qué habla al quitar: «lo del viernes», «ese rato» o algo que solo existe en la agenda («el bloqueo», «lo apartado»). */
  objeto: "lo" | "rato" | "bloqueo" | null;
  /** En singular: «el bloqueo», «ese rato». */
  uno: boolean;
  /** «Aparta un rato»: no es el día entero. */
  corto: boolean;
  /** El día que decía la frase, si lo cambió la respuesta a una duda. */
  diaAntes: DiaDicho | null;
  /** Ya contestó hasta qué día. */
  contestada: boolean;
  /** Palabras desconocidas: puede estar hablando de otra cosa. */
  sobran: string[];
  /** Dice algo del cuándo que el código no sabe leer. */
  raro: boolean;
  /** «No puedo abrir el enlace», «quita la foto», «no me apartes mañana»: no pide nada de su agenda. */
  otraCosa: boolean;
}

/** ¿Dijo algún día o algún rato? */
export const hayCuando = (f: Frase) => !!(f.dia || f.semana || f.parte || f.horas || f.soloHasta);

interface Lector {
  frase: Frase;
  original: string;
  plano: string;
  /** Dónde empezó lo que se está leyendo y dónde sigue. */
  desde: number;
  i: number;
  /** Lo último que leyó fue un día («el viernes noche»). */
  trasDia: boolean;
  /** Los pedazos que dicen cuándo, para sacarlos del motivo («por una cita médica mañana»). */
  cuando: [number, number][];
  /** Dónde terminó lo que pide («no puedo atender»), para ver si enseguida nombra a alguien o algo («a Laura»). */
  finPedido: number;
  /** El rato de la cita, dicho antes de pedir otro («dentista a las 3, apártame de 2 a 5»). */
  deLaCita: Pick<Frase, "horas" | "parte"> | null;
}

type Grupos = Record<string, string | undefined>;
/** Devuelve false si al mirarla bien no era eso: sigue probando con las demás. */
type Leer = (g: Grupos, l: Lector, texto: string) => boolean | void;
interface Regla {
  re: RegExp;
  leer: Leer;
  tipo?: "dia" | "rato";
}

const DIAS = "domingo|lunes|martes|miercoles|jueves|viernes|sabado";
const MESES = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre";
const NOMBRES_MES = `${MESES}|setiembre|ene|feb|mar|abr|may|jun|jul|ago|set|sept?|oct|nov|dic`;
const NUMEROS = "una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce";

/** Sin tildes y en minúsculas, letra por letra: cada posición es la misma en el texto original (de ahí sale el motivo). */
const aPlano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const vacia = (): Frase => ({
  accion: null,
  por: null,
  cuandoAntes: false,
  contraria: false,
  ambigua: false,
  seVa: false,
  dia: null,
  hasta: null,
  soloHasta: null,
  semana: null,
  parte: null,
  horas: null,
  motivo: null,
  evento: null,
  objeto: null,
  uno: false,
  corto: false,
  diaAntes: null,
  contestada: false,
  sobran: [],
  raro: false,
  otraCosa: false,
});

const FUERZA = { compromiso: 1, puede: 2, orden: 3 };

function pedir(l: Lector, accion: Accion, por: NonNullable<Frase["por"]>) {
  const f = l.frase;
  if (f.accion && f.accion !== accion) {
    f.contraria = true;
    f.raro = true;
    return;
  }
  if (!f.accion) f.cuandoAntes = hayCuando(f);
  f.accion = accion;
  if (!f.por || FUERZA[por] > FUERZA[f.por]) f.por = por;
  if (por !== "compromiso") l.finPedido = l.i;
  // «Tengo médico a las 9, apártame la mañana»: esa hora es la de la cita. Vuelve si al final no pide otro rato.
  if (por === "orden" && f.evento && (f.horas || f.parte)) {
    l.deLaCita = { horas: f.horas, parte: f.parte };
    Object.assign(f, { horas: null, parte: null });
  }
}

/** Un segundo día no se junta con el primero: varios días sueltos los separa quien llama o la IA. */
function ponerDia(f: Frase, dia: DiaDicho, hasta: DiaDicho | null = null) {
  if (f.dia || f.semana) {
    f.raro = true;
    return;
  }
  f.dia = dia;
  f.hasta = hasta;
}

function ponerParte(f: Frase, parte: Parte) {
  if (f.parte && f.parte !== parte) f.raro = true;
  else f.parte = parte;
}

function ponerHoras(f: Frase, horas: HorasDichas) {
  if (f.horas) f.raro = true;
  else f.horas = horas;
}

const numeroDeMes = (m: string) => (m.startsWith("set") ? 9 : MESES.split("|").findIndex((x) => x.startsWith(m)) + 1);

/** Arma el día con lo que haya encontrado la regla, o null si el número no puede ser un día del mes. */
function armarDia(p: { rel?: string; sem?: string; num?: string; mes?: string; anio?: string }): DiaDicho | null {
  const d: DiaDicho = {};
  if (p.rel) d.mas = p.rel === "hoy" ? 0 : p.rel === "manana" ? 1 : 2;
  if (p.sem) d.semana = DIAS.split("|").indexOf(p.sem);
  if (p.num) {
    d.numero = /^\d+$/.test(p.num) ? Number(p.num) : 1;
    if (d.numero < 1 || d.numero > 31) return null;
  }
  if (p.mes) d.mes = numeroDeMes(p.mes);
  if (p.anio) d.anio = Number(p.anio);
  return d;
}

function armarHora(num: string, min?: string, sufijo?: string, momento?: string): HoraDicha | null {
  const n = /^\d+$/.test(num) ? Number(num) : NUMEROS.split("|").indexOf(num) + 1;
  const m = min ? Number(min) : 0;
  if (n > 24 || m > 59 || (n === 24 && m > 0)) return null;
  const s = (sufijo ?? "").replace(/[.\s]/g, "");
  // «12 m» y «12 m. d.» son el mediodía; ninguna otra hora lleva «m».
  if ((s === "m" || s === "md") && n !== 12) return null;
  const dicho = momento ?? (s === "am" ? "am" : s === "pm" || s === "m" || s === "md" ? "pm" : null);
  return { n, min: m, momento: (dicho as HoraDicha["momento"]) ?? (n > 12 || n === 0 ? "24h" : null) };
}

/** El motivo como lo escribió: sin el «por favor» ni el «gracias» del final. */
function limpiarMotivo(t: string): string | null {
  const limpio = t
    .replace(/\s+/g, " ")
    .replace(/(?:[\s,.;:!¡]*(?:por\s*fa(?:vor)?|porfis|(?:muchas\s+|mil\s+)?gracias))+[\s.!]*$/i, "")
    .replace(/^[\s,.;:¿?¡!-]+|[\s,.;:¿?¡!-]+$/g, "")
    .slice(0, 120);
  return limpio || null;
}

// --- Las reglas ----------------------------------------------------------------------------------------------------
// Se prueban en orden en cada palabra y gana la primera que calza. Se arman al usarlas (no al cargar el archivo): la
// pantalla de Apartar tiempo comparte este módulo y en el teléfono no hacen falta.

let tabla: Regla[] | null = null;
const reglas = () => (tabla ??= armarReglas());

function armarReglas(): Regla[] {
  const regla = (fuente: string, leer: Leer, tipo?: Regla["tipo"]): Regla => ({ re: new RegExp(`(?:${fuente})(?![a-z0-9])`, "y"), leer, tipo });
  const nada: Leer = () => {};
  const raro: Leer = (_g, l) => {
    l.frase.raro = true;
  };

  // Horas: «2», «2:30», «14», «9 a. m.», «3pm», «12 md», «8 de la noche», «dos».
  const hora = (p: string) =>
    `(?<${p}n>\\d{1,2}|${NUMEROS})(?:[:.](?<${p}m>\\d{2})(?!\\d))?(?:\\s?(?<${p}s>[ap]\\.?\\s?m\\b\\.?|m\\.?\\s?d\\b\\.?|m\\b\\.?|hrs?\\b\\.?|hs\\b|horas\\b))?` +
    `(?:\\s+(?:de|en|por)\\s+la\\s+(?<${p}p>manana|tarde|noche|madrugada)\\b)?`;
  const leerHora = (g: Grupos, p: string) => armarHora(g[`${p}n`]!, g[`${p}m`], g[`${p}s`], g[`${p}p`]);
  /** «2 horas» es cuánto dura, no a qué hora («a las 14 horas» sí). */
  const esDuracion = (g: Grupos, p: string, h: HoraDicha) => !g.las && h.n <= 12 && /^h/.test(g[`${p}s`] ?? "");
  /** ¿Se ve que es una hora aunque no diga «a las»? «24 de diciembre» no. */
  const seNota = (g: Grupos, p: string) => !!(g[`${p}m`] || g[`${p}s`] || g[`${p}p`]);
  // Después del número de un día no puede venir nada que lo vuelva hora, cantidad o rango («viernes 10 am», «viernes 2 a 4»).
  const NO_ES_HORA =
    "(?!\\d|[:./]\\d|\\s?(?:[ap]\\.?\\s?m\\b|m\\.?\\s?d\\b|m\\b|hrs?\\b|hs\\b)|\\s+(?:horas?|minutos?|dias?|semanas?|mes|meses|veces)\\b|\\s*[-–]\\s*\\d|\\s+(?:a|y|o|hasta)\\s+\\d|\\s+de\\s+la\\s+(?:manana|tarde|noche|madrugada)\\b)";
  const fecha = (p: string) => `(?:dia\\s+)?(?<${p}n>\\d{1,2}|primero|1ro|1ero)${NO_ES_HORA}(?:\\s+(?:de\\s+)?(?<${p}m>${NOMBRES_MES}))?(?:\\s+del?\\s+(?<${p}a>20\\d\\d))?`;
  // Cada punta de «del lunes 28 al miércoles 30 de diciembre».
  const punta = (p: string) =>
    `(?:(?<${p}r>hoy|pasado\\s+manana|manana)|(?:dia\\s+)?(?<${p}s>${DIAS})(?:,?\\s+(?<${p}n>\\d{1,2})(?!\\d)(?:\\s+de\\s+(?<${p}m>${NOMBRES_MES}))?)?|(?:dia\\s+)?(?<${p}x>\\d{1,2}|primero|1ro|1ero)(?!\\d)(?:\\s+de\\s+(?<${p}y>${NOMBRES_MES}))?)`;
  const leerPunta = (g: Grupos, p: string, anio?: string) =>
    armarDia({ rel: g[`${p}r`]?.replace(/\s+/g, " "), sem: g[`${p}s`], num: g[`${p}n`] ?? g[`${p}x`], mes: g[`${p}m`] ?? g[`${p}y`], anio });
  const CUANDO = `(?:hoy|manana|pasado|esta|este|toda|todo|\\d|las?\\s+(?:\\d|manana|tarde|noche|otra|proxima|semana)|(?:el\\s+)?(?:dia|proximo|otro|\\d|${DIAS}))`;

  /** «Cancela todo lo de mañana»: ¿las visitas, porque no puede, o lo que había apartado? */
  const cancelaTodo = (l: Lector) => {
    if (l.frase.accion === "quitar" && l.frase.por === "orden" && /\bcancel[a-z]*\s+$/.test(l.plano.slice(0, l.desde))) l.frase.ambigua = true;
  };

  const QUITAR = "quit|borr|elimin|cancel|desbloque|desapart|desocup|liber|anul";
  const APARTAR = "apart|bloque|reserv|separ";
  // Órdenes. «Apartas» y «apartes» solo cuentan si se lo piden («me apartas…», «que me apartes…»).
  const orden = (accion: Accion, raices: string) =>
    regla(
      `(?<pron>(?:me|nos)\\s+)?(?<raiz>${raices})(?<fin>a(?:r|s)?|e(?:n|s)?|(?:ar?|en?)(?:me|nos|l[aeo]s?))`,
      (g, l) => {
        const pidiendo = !!g.pron || /\bque\s+$/.test(l.plano.slice(0, l.desde));
        if (/^[ae]s$/.test(g.fin!) && !pidiendo) return false;
        // «Aparté», «ya cancele»: ya lo hizo, no lo está pidiendo. «Cancele lo del viernes», sin «ya», es la orden de usted.
        if (g.fin === "e" && (l.original[l.i - 1].toLowerCase() === "é" || /\bya\s+(?:(?:me|te|le|la|lo)\s+)?$/.test(l.plano.slice(0, l.desde)))) return false;
        pedir(l, accion, "orden");
        if (accion === "apartar" && /l[aeo]s?$/.test(g.fin!)) l.frase.otraCosa = true; // «apártala para mañana»: la casa
        if (/^(?:liber|desocup)$/.test(g.raiz!) && (g.pron || /(?:me|nos)$/.test(g.fin!))) l.frase.ambigua = true;
      },
    );

  // Compromisos. «Cita» sola únicamente con «tengo»: «reserva una cita» es agendar una visita, no apartar.
  const QUIEN = "doctora?|medic[oa]|dentista|odontolog[oa]|ginecolog[oa]|pediatra|psicolog[oa]|oftalmolog[oa]|especialista|abogad[oa]|notari[oa]|contadora?";
  const ENTERO = "vacaciones|viaje|paseo";
  const EVENTO =
    `cita\\s+(?:medica|odontologica|(?:con|donde)\\s+(?:(?:el|la|mi|una?)\\s+)?(?:${QUIEN})|en\\s+(?:el|la)\\s+(?:hospital|clinica|caja|ebais|seguro|banco))|` +
    `${QUIEN}|hospital|clinica|ebais|terapia|cirugia|operacion|examen(?:es)?|reunion(?:es)?|compromisos?|clases?|curso|capacitacion|evento(?:\\s+(?:personal|familiar))?|` +
    `boda|funeral|entierro|misa|bautizo|graduacion|cumpleanos|almuerzo|tramites?|vuelo|${ENTERO}`;
  const compromiso = (l: Lector, todo: string, ev: string) => {
    // El nombre siempre cierra la regla: de ahí sale, con sus tildes.
    const fin = l.desde + todo.length;
    l.frase.evento ??= { texto: l.original.slice(fin - ev.length, fin), entero: new RegExp(`^(?:${ENTERO})$`).test(ev) };
  };

  // Lo que puede seguir a «no puedo» y sigue siendo de su agenda. «Atenderla» o «mostrar la casa» ya es de alguien o de
  // algo en particular: no dice que ese rato no pueda.
  const TRABAJO = "(?:trabajo|breteo)";
  const HACER = "(?:(?:ir\\s+a\\s+)?(?:trabaj|brete)ar|atender|recibir|ensenar|mostrar|estar|ir|salir|hacer|dar|tener|ver(?=\\s+(?:a\\s+)?(?:clientes|gente|nadie)(?![a-z])))";
  const A_QUIEN =
    "(?:\\s+(?:(?:a|con)\\s+)?(?:(?:(?:las|los|mis|mas)\\s+)?(?:visitas|clientes|casas|propiedades|citas)|(?:ningun[oa]?|ni\\s+una?)\\s+(?:visita|cliente|casa|propiedad|cita)|(?:la\\s+)?gente|nadie|nada))?";

  return [
    regla(
      "hola|buen(?:os|as)?\\s+(?:dias?|tardes?|noches?)|buen(?:os|as)|por\\s*fa(?:vor)?|porfis|plis|(?:muchas\\s+|mil\\s+)?gracias|pura\\s+vida|disculpa|oye|oiga|patty|ok|okay|dale|listo",
      nada,
    ),

    // «A lo mejor no puedo» no es «no puedo»; «si no puedo el viernes, voy el lunes» no pide nada.
    regla("a\\s+lo\\s+mejor|puede(?:\\s+ser)?\\s+que|parece\\s+que|tal\\s*vez", raro),
    regla(`si\\s+no(?=\\s+(?:puedo|podre|voy|${TRABAJO}|atiendo|recibo|estoy|tengo)(?![a-z]))`, (_g, l) => {
      l.frase.otraCosa = true;
    }),

    // --- Lo que ya está apartado, y los ratos («apartar un rato», «el bloqueo del viernes») ---
    regla("(?:todo\\s+)?lo\\s+(?:(?:que\\s+(?:ya\\s+)?(?:(?:tengo|tenia|habia|esta|hay)\\s+)?)?(?:apartado|bloqueado|reservado)|que\\s+(?:me\\s+)?(?:aparte|aparto|apartaste|apartamos|bloquee|bloqueo|bloqueaste|bloqueamos|reserve|puse|pusiste))", (_g, l) => {
      l.frase.objeto = "bloqueo";
    }),
    regla("(?<todo>todo\\s+)?lo(?=\\s+del?\\s)", (g, l) => {
      l.frase.objeto ??= "lo";
      if (g.todo) cancelaTodo(l);
    }),
    // «Cancela la de mañana» es una visita; «quita el de mañana», el bloqueo.
    regla("(?:las?|esas?)(?=\\s+del?\\s)", (_g, l) => {
      if (!l.frase.accion) return false;
      l.frase.otraCosa = true;
    }),
    regla("(?:el|ese)(?=\\s+del?\\s)", (_g, l) => {
      if (l.frase.accion !== "quitar") return false;
      l.frase.objeto ??= "lo";
      l.frase.uno = true;
    }),
    regla(
      "(?:(?:todos\\s+)?(?:(?:al|el|los|mi|mis|ese|esos|este|estos|un)\\s+)?(?<o>bloqueos?|apartados?|(?:tiempos?|rat(?:it)?os?|espacios?|campos?)\\s+(?:apartados?|bloqueados?|reservados?))|(?:la|las|mi|mis|esa|una)\\s+(?<r>reservas?))(?:\\s+que\\s+(?:(?:te|me)\\s+)?(?:pedi|hice|hiciste|puse|pusiste|cree|creaste|aparte|apartaste))?",
      (g, l) => {
        l.frase.objeto = "bloqueo";
        l.frase.uno ||= !/^tiempo|s\b/.test(g.o ?? g.r!);
      },
    ),
    regla("(?:solo\\s+)?(?:uno|alguno)\\s+de(?=\\s+(?:los|mis|esos)\\s)", (_g, l) => {
      l.frase.uno = true;
    }),
    regla("(?:(?<art>el|ese|mi|un|algo\\s+de|un\\s+poco\\s+de)\\s+)?(?<o>tiempo|rat(?:it)?o|espaci(?:t)?o|campi?t?o|hueco)", (g, l) => {
      if (l.frase.accion !== "quitar") {
        if (g.o !== "tiempo" || /de$/.test(g.art ?? "")) l.frase.corto = true;
        return;
      }
      l.frase.objeto ??= "rato";
      l.frase.uno = g.o !== "tiempo" && g.art !== undefined;
    }),
    // «Cancela mi agenda del viernes»: ¿no atiende ese día, o quita lo que había apartado?
    regla("(?<en>(?:del?|en)\\s+)?(?<art>(?:mi|la|el)\\s+)?(?:agenda|calendario)", (g, l) => {
      if (!g.art && !g.en && l.frase.por !== "orden") return false; // «agenda una visita»
      if (!g.en && l.frase.accion === "quitar") l.frase.ambigua = true;
    }),

    // --- Ya puede: quitar ---
    // Con «ya» está claro que se cayó; «no tengo dentista mañana» puede ser solo un comentario, y se pregunta.
    regla(`(?<ya>ya\\s+)?no\\s+(?:tengo|voy\\s+a\\s+tener)\\s+(?:(?:el|la|mis?|esa|ese|una?)\\s+)?(?<ev>${EVENTO}|citas?)`, (g, l, todo) => {
      if (!g.ya && /^citas?$/.test(g.ev!)) {
        l.frase.otraCosa = true; // habla de sus visitas
        return;
      }
      pedir(l, "quitar", "compromiso");
      compromiso(l, todo, g.ev!);
      if (!g.ya) l.frase.ambigua = true;
      if (/^(?:cita|compromiso)$/.test(g.ev!)) l.frase.uno = true;
    }),
    regla(
      `(?<ya>ya\\s+)?no\\s+(?:me\\s+voy|voy(?:\\s+a\\s+(?:poder\\s+)?ir)?|vamos|salgo|estoy|estare|voy\\s+a\\s+estar)\\s+(?:de|al|a\\s+la|donde\\s+(?:el|la))\\s+(?<ev>${EVENTO})`,
      (g, l, todo) => {
        pedir(l, "quitar", "compromiso");
        compromiso(l, todo, g.ev!);
        if (!g.ya) l.frase.ambigua = true;
      },
    ),
    regla("(?<ya>ya\\s+)?no\\s+(?:estoy|estare|voy\\s+a\\s+estar)\\s+(?:tan\\s+|muy\\s+)?(?:ocupad[oa]|enferm[oa]|fuera)", (g, l) => {
      pedir(l, "quitar", "puede");
      if (!g.ya) l.frase.ambigua = true;
    }),
    regla(`(?:al\\s+final|ya|si)\\s+(?:(?:ya|si)\\s+)*(?:(?:puedo|podre|voy\\s+a\\s+poder)(?:\\s+${HACER})?|atiendo|${TRABAJO}|recibo)${A_QUIEN}`, (_g, l) => pedir(l, "quitar", "puede")),
    // «Mañana estoy libre»: ¿puede enseñar casas, o es su día libre? Lo mismo «déjame libre el viernes». Con «ya», es que puede.
    regla("(?<ya>ya\\s+)?(?:estoy|estare|voy\\s+a\\s+estar|ando)\\s+(?:(?<libre>libre)|disponible|desocupad[oa])", (g, l) => {
      pedir(l, "quitar", "puede");
      if (g.libre && !g.ya) l.frase.ambigua = true;
    }),
    regla("(?:dej[ae](?:me|nos)?|me\\s+dejas|necesito|ocupo|quiero|quisiera)(?=\\s+(?:[a-z0-9]+\\s+){0,6}libre(?![a-z]))", (_g, l) => {
      pedir(l, "apartar", "orden");
      l.frase.ambigua = true;
    }),
    regla("(?:(?:tener|estar)\\s+)?libre", (_g, l) => {
      if (l.frase.ambigua) return;
      if (l.frase.accion || !hayCuando(l.frase)) return false;
      pedir(l, "apartar", "puede");
      l.frase.ambigua = true;
    }),

    // --- No puede: apartar ---
    // «No puedo llegar antes de las 10»: es de su agenda, pero el rato que no puede es otro.
    regla("(?:no|tampoco)\\s+(?:puedo|podre|voy\\s+a(?:\\s+poder)?)\\s+llegar", (_g, l) => {
      pedir(l, "apartar", "puede");
      l.frase.raro = true;
    }),
    regla(`(?:no|tampoco)\\s+(?:puedo|podre|voy\\s+a|voy\\s+a\\s+poder)\\s+(?!${HACER}(?![a-z]))(?!poder(?![a-z]))[a-z]+[aei]r(?:me|te|se|l[aeo]s?|nos)?`, (_g, l) => {
      l.frase.otraCosa = true;
    }),
    regla("(?:no|tampoco)\\s+(?:estoy|estare|voy\\s+a\\s+estar)\\s+(?:disponible|libre)", (_g, l) => pedir(l, "apartar", "puede")),
    regla(
      `(?:no|tampoco)\\s+(?:(?:puedo|podre|voy\\s+a\\s+poder)(?:\\s+${HACER})?|voy\\s+a\\s+${HACER}|atiendo|${TRABAJO}|recibo|enseno|muestro|estare|estoy(?!\\s+(?:ocupad|segur|enferm|fuera|de\\s|en\\s))|tengo\\s+(?:tiempo|campo|espacio|chance)|(?:hago|doy|quiero)(?=\\s+(?:mas\\s+)?(?:visitas?|citas?|clientes?|gente|nada)\\b))${A_QUIEN}`,
      (_g, l) => pedir(l, "apartar", "puede"),
    ),
    regla(
      "no\\s+(?:me\\s+)?(?:agend(?:es|e|en)|pong(?:as|an|a)|metas|des|program(?:es|e)|coordin(?:es|e))\\s+(?:(?:mas|ningun[oa]?|ni\\s+una?)\\s+)?(?:nada|visitas?|citas?|clientes?|a\\s+nadie)",
      (_g, l) => pedir(l, "apartar", "puede"),
    ),
    regla("(?:cierr[ae](?:me)?|cerrar(?:me)?)\\s+(?:la|mi)\\s+(?:agenda|calendario)", (_g, l) => pedir(l, "apartar", "orden")),
    regla(`(?:estoy|estare|voy\\s+a\\s+estar|ando)\\s+(?:muy\\s+|super\\s+)?(?:ocupad[oa]|fuera(?:\\s+del\\s+pais)?|enferm[oa]|incapacitad[oa]|(?:de|en)\\s+(?:una?\\s+)?(?<ev>${EVENTO}))`, (g, l, todo) => {
      pedir(l, "apartar", "puede");
      if (g.ev) compromiso(l, todo, g.ev);
    }),
    regla(`(?:me\\s+voy|nos\\s+vamos|salgo|salimos)\\s+(?:de\\s+(?<ev>${ENTERO})|del\\s+pais)`, (g, l, todo) => {
      pedir(l, "apartar", "puede");
      l.frase.seVa = true;
      if (g.ev) compromiso(l, todo, g.ev);
    }),
    regla(`(?:tengo|tenemos|tendre|voy\\s+a\\s+tener|me\\s+(?:salio|surgio))\\s+(?:que\\s+ir\\s+(?:al|a\\s+la|a|donde\\s+(?:el|la))\\s+)?(?:(?:una?|el|la|mi|otra?|unas?)\\s+)?(?<ev>${EVENTO}|citas?)`, (g, l, todo) => {
      pedir(l, "apartar", "compromiso");
      compromiso(l, todo, g.ev!);
    }),
    regla(`voy\\s+(?:a\\s+ir\\s+)?(?:al|a\\s+la|donde\\s+(?:el|la|mi))\\s+(?<ev>${QUIEN}|hospital|clinica|ebais|terapia|reunion|clases?)`, (g, l, todo) => {
      pedir(l, "apartar", "compromiso");
      compromiso(l, todo, g.ev!);
    }),

    regla(
      `no\\s+(?:(?:me|nos|lo|la|le|se|te|quiero|quisiera|necesito|ocupo|hace\\s+falta|vayas\\s+a|tienes\\s+que|hay\\s+que|que)\\s+)*(?:${QUITAR}|${APARTAR})[a-z]*`,
      (_g, l) => {
        l.frase.otraCosa = true;
      },
    ),
    // «Aparte» es la orden de usted («aparte mañana») o es «además» («aparte de eso, mañana no puedo», «aparte del viernes…»).
    regla("aparte\\s+de\\s+eso|aparte(?=\\s*,)", nada),
    regla(`aparte(?=\\s+del?\\s+(?:hoy|(?:pasado\\s+)?manana|(?:este\\s+)?(?:${DIAS}))(?!\\s+(?:al?|hasta)(?![a-z])))`, raro),
    orden("quitar", QUITAR),
    orden("apartar", APARTAR),
    regla(
      "(?:pon(?:me|er|erme|ga|game)?|haz(?:me)?|haga(?:me)?|hacer(?:me)?|(?:agreg|cre|anot)(?:ar?|ar?me)|met(?:er?|er?me))\\s+un\\s+(?:bloqueo|apartado)",
      (_g, l) => pedir(l, "apartar", "orden"),
    ),

    // --- Horas ---
    regla(
      `(?:(?<abre>a|de|desde|entre)\\s+)?(?:(?<las>las?)\\s+)?${hora("a")}\\s*(?<sep>a|hasta|y|-|–)\\s*(?:las?\\s+)?${hora("b")}(?!\\s+de\\s+(?:${NOMBRES_MES}))`,
      (g, l) => {
        const [a, b] = [leerHora(g, "a"), leerHora(g, "b")];
        if (!a || !b || (g.sep === "y") !== (g.abre === "entre")) return false;
        // «2 a 4» suelto podría ser cualquier cosa; con «de», «las», a. m./p. m. o justo después del día ya son horas.
        if ((!g.abre || g.abre === "a") && !g.las && !seNota(g, "a") && !seNota(g, "b") && !l.trasDia) return false;
        if (esDuracion(g, "b", b)) l.frase.raro = true;
        ponerHoras(l.frase, { desde: a, hasta: b });
      },
      "rato",
    ),
    regla(
      `(?:(?:como|tipo)\\s+)?(?:(?<abre>a|para|de)\\s+)?(?:(?<las>las?)\\s+)?${hora("a")}`,
      (g, l) => {
        const h = leerHora(g, "a");
        if (!h || (g.las === "la" && h.n !== 1) || esDuracion(g, "a", h)) return false;
        const conLetras = !/^\d/.test(g.an!);
        if (!g.las ? conLetras || !seNota(g, "a") : conLetras && !g.abre) return false;
        // «De las 3» nombra un bloqueo («quita lo de las 3»); para apartar le falta hasta cuándo.
        if (g.abre === "de" && l.frase.accion !== "quitar") l.frase.raro = true;
        ponerHoras(l.frase, { desde: h, hasta: null });
      },
      "rato",
    ),

    // --- Semanas y varios días ---
    regla(
      "(?:(?:en|durante|de|por|para)\\s+)?(?:toda\\s+)?(?:la|esta)\\s+(?:(?:otra|proxima|siguiente)\\s+semana|semana\\s+(?:que\\s+viene|que\\s+entra|entrante|proxima|siguiente))(?:\\s+(?:complet|enter)a)?",
      (_g, l) => {
        if (l.frase.dia || l.frase.semana) l.frase.raro = true;
        else l.frase.semana = "otra";
      },
      "rato",
    ),
    regla(
      "(?:(?:en|durante|de|por|para)\\s+)?(?:toda\\s+)?(?:la|esta)\\s+(?:misma\\s+)?semana(?:\\s+(?:complet|enter)a)?(?!\\s+(?:pasada|santa|antepasada))",
      (_g, l) => {
        if (l.frase.dia || l.frase.semana) l.frase.raro = true;
        else l.frase.semana = "esta";
      },
      "rato",
    ),
    regla(
      `(?<abre>del?|de\\s+el|desde(?:\\s+el)?|entre(?:\\s+el)?)\\s+${punta("a")}\\s+(?<sep>al?|(?:y\\s+)?hasta(?:\\s+el)?|y(?:\\s+el)?)\\s+${punta("b")}(?:\\s+del?\\s+(?<anio>20\\d\\d))?`,
      (g, l) => {
        const [a, b] = [leerPunta(g, "a"), leerPunta(g, "b", g.anio)];
        if (!a || !b || g.abre!.startsWith("entre") !== /^y(?:\s+el)?$/.test(g.sep!)) return false;
        const soloNumero = (d: DiaDicho) => d.numero !== undefined && d.semana === undefined && d.mes === undefined;
        // «De 2 a 4» y «viernes 2 a 4» son horas; en días se dice «del 2 al 4» o «de 2 a 4 de enero».
        if (soloNumero(b) && (g.abre === "de" || g.sep === "a")) return false;
        // «De lunes a viernes», sin «el»: lo de todas las semanas.
        if (g.abre === "de" && a.semana !== undefined && a.numero === undefined) l.frase.raro = true;
        ponerDia(l.frase, a, b);
      },
      "dia",
    ),
    regla(
      `(?:y\\s+)?hasta\\s+(?<el>el\\s+)?${punta("h")}`,
      (g, l) => {
        const h = leerPunta(g, "h");
        if (!h || (h.numero !== undefined && h.semana === undefined && !g.el)) return false;
        if (l.frase.dia && !l.frase.hasta) l.frase.hasta = h;
        else if (!l.frase.dia && !l.frase.semana && !l.frase.soloHasta) l.frase.soloHasta = h;
        else l.frase.raro = true;
      },
      "dia",
    ),

    // --- Un día ---
    regla(
      `(?:(?:para|de|el|del)\\s+(?:el\\s+)?(?:dia\\s+(?:de\\s+)?)?)?(?<rel>hoy|pasado\\s+manana|manana)(?:\\s+mism[oa])?(?:,?\\s+(?:el\\s+)?(?<sem>${DIAS}))?(?:,?\\s+(?:el\\s+)?${fecha("f")})?`,
      (g, l) => {
        const d = armarDia({ rel: g.rel!.replace(/\s+/g, " "), sem: g.sem, num: g.fn, mes: g.fm, anio: g.fa });
        if (!d) return false;
        ponerDia(l.frase, d);
      },
      "dia",
    ),
    regla(
      `(?:(?<art>(?:(?:para|de)\\s+)?(?:el|este)|del|al|para|de|(?:todos\\s+)?los|cada|un|algun|cualquier)\\s+)?(?:dia\\s+)?(?:(?<antes>proximo|siguiente|otro)\\s+)?(?<sem>${DIAS})(?:\\s+(?<desp>proximo|siguiente|entrante|que\\s+viene|que\\s+entra|que\\s+sigue))?(?:,?\\s+(?:el\\s+)?${fecha("f")})?`,
      (g, l) => {
        const d = armarDia({ sem: g.sem, num: g.fn, mes: g.fm, anio: g.fa });
        if (!d) return false;
        if (g.antes === "otro") d.cual = "otro";
        else if (g.art?.endsWith("este")) d.cual = "este";
        else if (g.antes || g.desp) d.cual = "proximo";
        // «Los viernes», «cada viernes», «un viernes»: no es un día en particular.
        if (/(?:los|cada|un|algun|cualquier)$/.test(g.art ?? "")) l.frase.raro = true;
        ponerDia(l.frase, d);
      },
      "dia",
    ),
    regla(
      `(?:(?:(?:(?:para|de)\\s+)?el|del)\\s+|(?=dia\\s))${fecha("f")}`,
      (g, l) => {
        const d = armarDia({ num: g.fn, mes: g.fm, anio: g.fa });
        if (!d) return false;
        ponerDia(l.frase, d);
      },
      "dia",
    ),
    regla(
      `(?:(?:(?:(?:para|de)\\s+)?el|del)\\s+)?(?:dia\\s+)?(?<n>\\d{1,2})(?:\\/(?<m>\\d{1,2})(?:\\/(?<a>\\d{4}))?|\\s+(?:de\\s+)?(?<mes>${NOMBRES_MES})(?:\\s+del?\\s+(?<b>20\\d\\d))?)`,
      (g, l) => {
        const mes = g.m ? Number(g.m) : numeroDeMes(g.mes!);
        const d = armarDia({ num: g.n, anio: g.a ?? g.b });
        if (!d || mes < 1 || mes > 12) return false;
        ponerDia(l.frase, { ...d, mes });
      },
      "dia",
    ),

    // --- Una parte del día ---
    regla(
      "(?:(?:en|por|de|a|durante|para)\\s+)?(?:todas?\\s+)?(?<art>las?|esta)\\s+(?<p>manana|tarde|noche)(?<s>s)?(?:\\s+(?:complet|enter)a)?",
      (g, l) => {
        if (g.s || g.art === "las") l.frase.raro = true; // «las tardes»: todas
        ponerParte(l.frase, g.p as Parte);
        if (g.art === "esta") {
          if (!l.frase.dia) ponerDia(l.frase, { mas: 0 });
          else if (l.frase.dia.mas !== 0) l.frase.raro = true;
        }
      },
      "rato",
    ),
    regla(
      `todo\\s+(?:el|mi)\\s+dia|(?:el\\s+)?dia\\s+(?:entero|completo)|dias\\s+(?:enteros|completos)|(?<todo>todo)(?=\\s+(?:(?:el|este)\\s+)?(?:${DIAS}|\\d|hoy|manana|pasado))`,
      (g, l) => {
        ponerParte(l.frase, "todo");
        if (g.todo) cancelaTodo(l);
      },
      "rato",
    ),
    regla(
      "(?<p>tarde|noche)|(?:complet|enter)o",
      (g, l) => {
        if (!l.trasDia) return false; // «llego tarde» no es la tarde
        ponerParte(l.frase, (g.p as Parte | undefined) ?? "todo");
      },
      "rato",
    ),

    // --- Cuánto dura, y lo que repite o no precisa ---
    regla(`(?:(?:por|durante|como)\\s+)?(?:una?|unas|unos|\\d{1,2}|${NUMEROS}|medi[oa])\\s+(?:y\\s+medi[oa]\\s+)?(?:horas?|horitas?|minutos?|min|dias?|semanas?|mes|meses|quincenas?)|(?:por|durante)\\s+un(?:os)?\\s+rat(?:it)?os?`, raro),
    regla("(?:algun|alguna|cualquier|ningun|ninguna|cada|todos\\s+(?:los|mis)|todas\\s+(?:las|mis)|los|las)\\s+(?:otr[oa]s?\\s+|proxim[oa]s?\\s+)?(?:dias?|sabados|domingos|mananas?|tardes?|noches?|semanas?|mes|meses|fin(?:es)?\\s+de\\s+semana)", raro),

    // --- El compromiso suelto («mañana a las 3 dentista») y el motivo («por una cita médica») ---
    regla(`(?<det>(?:una?|el|las?|los|mis?|del|al)\\s+|(?:de|a)\\s+(?:las?|mis?)\\s+)?(?<ev>${EVENTO})`, (g, l, todo) => {
      compromiso(l, todo, g.ev!);
      // «No puedo ir a la reunión de mañana»: ¿aparta ese rato, o ya no va y se libera?
      if (g.det && l.frase.accion === "apartar" && l.frase.por === "puede" && /^\s+$/.test(l.plano.slice(l.finPedido, l.desde))) l.frase.ambigua = true;
    }),
    regla(`para(?=\\s+${CUANDO})`, nada),
    regla("(?:porque|ya\\s+que|debido\\s+a(?:\\s+que)?|por|para(?:\\s+que)?)", (_g, l) => leerMotivo(l)),
    // «Apártame mañana que voy donde mi suegra».
    regla("que(?=\\s+(?:(?:me|nos|le|se)\\s+)?(?:voy|vamos|vien(?:e|en)|vengo|tengo|tenemos|salgo|salimos|lleg(?:a|an|o)|llevo|estoy|estamos|ando|hay|toca|cumple)(?![a-z]))", (_g, l) => {
      if (l.frase.por !== "orden" || !hayCuando(l.frase)) return false;
      leerMotivo(l);
    }),

    // --- Lo que no cambia nada ---
    regla(`siempre(?=\\s+(?:si|no)\\s)`, nada),
    regla("mejor", (_g, l) => {
      // «Mañana no puedo, mejor el viernes» se corrige; «mejor aparta el viernes», no.
      if (hayCuando(l.frase)) l.frase.raro = true;
    }),
    regla(
      `(?:puede[ns]?|podes|podrias?)(?=\\s+(?:(?:me|nos|por\\s+favor|porfa)\\s+)*(?:${QUITAR}|${APARTAR}|ayudar))|` +
        "al\\s+final|es\\s+que|sera\\s+que|en\\s+punto|nada\\s+mas|(?:tengo|hay|tienes)\\s+que|voy\\s+a|vamos\\s+a|recuerda\\s+que|acuerdate\\s+(?:de\\s+)?que|te\\s+(?:cuento|aviso)\\s+que|" +
        "a|al|de|del|el|la|lo|en|que|me|mi|nos|un|una|es|pues|entonces|bueno|mira|ya|si|solo|solamente|tambien|ahora|necesito|ocupo|quiero|quisiera|queria|ayudame|ayudas",
      nada,
    ),
  ];
}

/** Palabras que, si ninguna regla las leyó, pueden cambiar el cuándo: con una de estas la frase no se da por entendida. */
const CAMBIA_EL_CUANDO = new RegExp(
  `^(?:\\d.*|[yeou]|ni|no|pero|aunque|sin|entre|despues|antes|hasta|desde|partir|adelante|menos|excepto|salvo|otr[oa]s?|proxim[oa]s?|siguientes?|viene|entrante|semanas?|mes|meses|quincenas?|tod[oa]s?|cada|algun[oa]?s?|cualquiera?|ningun[oa]?|medi[oa]|mediodia|medianoche|cuarto|temprano|tardes?|noches?|mananas?|madrugada|feriados?|fin|fines|finde|finales|puente|sant[oa]|resto|mitad|aqui|primer[oa]?|segund[oa]|tercer[oa]?|ultim[oa]s?|principios?|inicios?|fechas?|periodo|horario|jornada|almuerzos|pasad[oa]|ayer|anteayer|horas?|minutos?|dias?|anos?|ratos?|navidad|nochebuena|nunca|creo|quizas?|talvez|vez|capaz|quince|${NUMEROS}|${DIAS}|sabados|domingos|${NOMBRES_MES})$`,
);

const UNE = /^\s+(?:lo\s+)?(?:(?:al?|con|del?|donde)\s+)?(?:(?:el|las?|los|una?|unos|unas|mis?|sus?|es[aeo]s?|est[aeo]s?)\s+)?$/;
/** ¿Lo que pide va pegado a esta palabra por un «la», «a» o «lo de» («quita la foto», «no puedo atender a Laura»)? Habla de eso, no de su tiempo. */
const nombraAlgo = (entre: string, palabra: string) => entre.trim() !== "" && UNE.test(entre) && !UNE.test(` ${palabra} `);

/**
 * Lo que va después de «por», «porque» o «para» es el motivo. Si ahí adentro viene otro día u otra orden («por el
 * dentista y el lunes todo el día»), no se bota: la frase queda rara. Si el cuándo solo viene ahí («por una cita médica
 * mañana»), vale, y el motivo es lo que queda.
 */
function leerMotivo(l: Lector): void {
  const f = l.frase;
  const inicio = l.i;
  const resto = leerTramo(l.original.slice(inicio));
  const cola = resto.frase;
  l.i = l.plano.length;
  if (hayCuando(f)) {
    if (hayCuando(cola) || cola.por === "orden") f.raro = true;
    f.motivo = cola.por === "compromiso" && cola.evento && !cola.sobran.length ? cola.evento.texto : limpiarMotivo(l.original.slice(inicio));
    return;
  }
  if (cola.por === "orden") pedir(l, cola.accion!, "orden");
  Object.assign(f, { dia: cola.dia, hasta: cola.hasta, semana: cola.semana, parte: cola.parte, horas: cola.horas, soloHasta: cola.soloHasta, raro: f.raro || cola.raro });
  let motivo = l.original.slice(inicio);
  for (const [a, b] of [...resto.cuando].reverse()) motivo = `${motivo.slice(0, a)} ${motivo.slice(b)}`;
  f.motivo = limpiarMotivo(motivo);
  for (const [a, b] of resto.cuando) l.cuando.push([a + inicio, b + inicio]);
}

function leerTramo(texto: string): Lector {
  let original = texto.normalize("NFC");
  const plano = aPlano(original);
  // Un carácter que cambia de largo al pasarlo a minúsculas correría las posiciones.
  if (plano.length !== original.length) original = plano;
  const l: Lector = { frase: vacia(), original, plano, desde: 0, i: 0, trasDia: false, cuando: [], finPedido: -1, deLaCita: null };
  let aQuien = "";
  while (l.i < plano.length) {
    if (!/[a-z0-9]/.test(plano[l.i])) {
      l.i++;
      continue;
    }
    l.desde = l.i;
    const leida = reglas().find((r) => {
      r.re.lastIndex = l.desde;
      const m = r.re.exec(plano);
      if (!m) return false;
      l.i = l.desde + m[0].length;
      return r.leer(m.groups ?? {}, l, m[0]) !== false;
    });
    if (leida) {
      l.trasDia = leida.tipo === "dia";
      if (leida.tipo) l.cuando.push([l.desde, l.i]);
      continue;
    }
    const palabra = /^[a-z0-9]+/.exec(plano.slice(l.desde))![0];
    l.i = l.desde + palabra.length;
    l.trasDia = false;
    if (CAMBIA_EL_CUANDO.test(palabra)) l.frase.raro = true;
    else if (!aQuien && !l.frase.accion && !hayCuando(l.frase) && !l.frase.sobran.length && /^\s*[,:]/.test(plano.slice(l.i))) aQuien = palabra;
    else {
      l.frase.sobran.push(palabra);
      if (l.finPedido >= 0 && nombraAlgo(plano.slice(l.finPedido, l.desde), palabra)) l.frase.otraCosa = true;
    }
  }
  if (l.deLaCita && !l.frase.horas && !l.frase.parte) Object.assign(l.frase, l.deLaCita);
  // «Sofi, aparta mañana»: una orden es para la asistente, se llame como se llame. «Laura, no puedo mañana» es para Laura.
  if (aQuien && l.frase.por !== "orden") l.frase.sobran.unshift(aQuien);
  return l;
}

/** La respuesta a una duda, entre paréntesis al final (así la manda la pantalla al tocar una opción). */
function contestar(f: Frase, r: Frase, crudo: string): void {
  if (!hayCuando(r) && !r.accion) {
    // «Apartar mañana (dentista)»: no contesta nada, es el motivo.
    if (!r.raro && !f.evento) f.motivo ??= limpiarMotivo(crudo);
    return;
  }
  if (r.raro || r.sobran.length) {
    f.raro = true;
    return;
  }
  if (r.accion) {
    Object.assign(f, { accion: r.accion, por: "orden", ambigua: false, objeto: r.objeto ?? f.objeto, uno: false });
  }
  if (r.dia || r.semana) {
    f.diaAntes = f.hasta || f.semana ? null : f.dia;
    Object.assign(f, { dia: r.dia, hasta: r.hasta, semana: r.semana, contestada: true });
  }
  if (r.soloHasta) {
    if (!f.dia || f.hasta) f.raro = true;
    f.hasta = r.soloHasta;
    f.contestada = true;
  }
  if (r.horas) {
    if (f.horas?.hasta && !r.horas.hasta) {
      // «De 2 a 4» y contesta «A las 2:00 de la mañana»: aclara la primera hora, no la cambia por otra.
      if (r.horas.desde.n !== f.horas.desde.n) f.raro = true;
      f.horas = { desde: r.horas.desde, hasta: f.horas.hasta };
    } else f.horas = r.horas;
    f.parte = r.parte;
  } else if (r.parte) f.parte = r.parte;
}

/** Lee la frase entera (con las respuestas a dudas que traiga al final, entre paréntesis). */
export function leerFrase(texto: string): Frase {
  let cuerpo = texto;
  const respuestas: string[] = [];
  for (let m = /\(([^()]*)\)\s*$/.exec(cuerpo); m; m = /\(([^()]*)\)\s*$/.exec(cuerpo)) {
    respuestas.unshift(m[1]);
    cuerpo = cuerpo.slice(0, m.index);
  }
  const { frase } = leerTramo(cuerpo);
  for (const r of respuestas) contestar(frase, leerTramo(r).frase, r);
  // «Hasta el viernes» sin decir desde cuándo.
  if (frase.soloHasta) frase.raro = true;
  return frase;
}

/** La frase cortada donde pasa a otra cosa: «el martes de 2 a 4», «el viernes no trabajo». */
export function pedazos(texto: string): string[] {
  let original = texto.normalize("NFC");
  const plano = aPlano(original);
  if (plano.length !== original.length) original = plano;
  // Ni el punto de «p. m.» ni la «y» de «entre las 2 y las 4» separan nada: se tapan sin mover las posiciones.
  const tapado = plano
    .replace(/[ap]\.\s?m\.?(?![a-z])/g, (x) => x.replace(/\./g, "_"))
    .replace(/\bentre\s+[^,;.]{1,24}?\sy\s/g, (x) => x.replace(/\sy\s$/, "_y_"));
  const partes: string[] = [];
  let desde = 0;
  for (const m of tapado.matchAll(/[,;\n]|\.(?=\s|$)|\s(?:y|e|ni)\s(?!(?:media|cuarto|pico|treinta|quince)\b)/g)) {
    partes.push(original.slice(desde, m.index));
    desde = m.index + m[0].length;
  }
  return [...partes, original.slice(desde)].map((x) => x.trim()).filter(Boolean);
}
