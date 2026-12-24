import type { Franja } from "../agenda/disponibilidad";
import { activa, faltaAnotar, faltaConfirmar, NOMBRE_ESTADO } from "../agenda/estado-visita";
import { diaLargo, duracionTexto, horaConArticulo, horaCorta } from "../agenda/formato";
import { destino } from "../agenda/mapas";
import { zonaDeCasa, type Hueco, type Parada, type RutaDelDia } from "../agenda/ruta";
import { aUtc, diasEntreFechas, fechaDeIso, fechaIso, fechaLocal, minutosDe, minutosLocales, semanaDe, sumarDias } from "../agenda/tiempo";
import { zonaConocida } from "../agenda/zonas";
import { telefonoBonito } from "../crm/perfil";
import { precio, textoBanos } from "../formato";
import type { VisitaAgenda } from "./agenda-datos";
import { coincide, hora, paraBuscar } from "./formato-panel";
import type { CeldaExcel } from "./lista-excel";

// Lo que decide la pantalla de la agenda: qué se pidió en la dirección, qué dice de cada día y de cada visita, dónde va cada una en la
// semana y cuáles entran en cada pestaña de la lista. Puro: lo que se lee de la base entra por parámetro (lib/panel/agenda-datos.ts).

type Visita = Pick<VisitaAgenda, "inicio" | "fin" | "estado">;
const ms = (iso: string) => Date.parse(iso);
const cuantas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;
export const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// --- La dirección -------------------------------------------------------------------------------------

export const VISTAS = [
  { id: "dia", nombre: "Mi día" },
  { id: "semana", nombre: "Semana" },
  { id: "mes", nombre: "Mes" },
  { id: "lista", nombre: "Todas" },
] as const;
export type Vista = (typeof VISTAS)[number]["id"];

/** Las pestañas de Todas. "Pasadas" trae también las que faltan por anotar. */
export const VER = [
  { id: "proximas", nombre: "Próximas" },
  { id: "sin_confirmar", nombre: "Sin confirmar" },
  { id: "sin_anotar", nombre: "Sin anotar" },
  { id: "pasadas", nombre: "Pasadas" },
  { id: "canceladas", nombre: "Canceladas" },
] as const;
export type Ver = (typeof VER)[number]["id"];

export interface Pedido {
  vista: Vista;
  /** El día elegido (AAAA-MM-DD): hoy si no se pidió ninguno o si el pedido no existe. */
  fecha: string;
  /** Pidieron una fecha que no existe. */
  fechaMala: boolean;
  /** La visita elegida en Mi día. */
  visita: string | null;
  /** Solo en Todas. null: no lo dijo, y cada caso tiene el suyo. */
  ver: Ver | null;
  mes: string | null;
  casa: string | null;
  /** También las de hace más de tres meses. */
  todo: boolean;
}

type Parametros = Record<string, string | string[] | undefined>;
const ES_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const id = (v: string | undefined) => (v && ES_ID.test(v) ? v : null);
/** Más allá de esto no hay visitas, y las semanas de al lado dejarían de ser fechas. */
const existe = (fecha: string) => (fechaDeIso(fecha)?.anio ?? Infinity) <= 2100;

export function leerPedido(q: Parametros, hoy: string): Pedido {
  const de = (clave: string) => [q[clave]].flat()[0];
  const fecha = de("fecha");
  const buena = !!fecha && existe(fecha);
  const mes = de("mes");
  return {
    vista: VISTAS.find((v) => v.id === de("vista"))?.id ?? "dia",
    fecha: buena ? fecha : hoy,
    fechaMala: !!fecha && !buena,
    visita: id(de("visita")),
    ver: VER.find((v) => v.id === de("ver"))?.id ?? null,
    mes: mes && existe(`${mes}-01`) ? mes : null,
    casa: id(de("casa")),
    todo: de("todo") === "si",
  };
}

/** La dirección de una vista. Lo que no se dice no va. */
export function enlaceAgenda(p: Partial<Omit<Pedido, "fechaMala">> & { vista: Vista; /** Cómo salió, en Todas. */ estado?: Salio }): string {
  const { vista, fecha, visita, ver, mes, casa, estado, todo } = p;
  const q = new URLSearchParams({ vista });
  for (const [clave, valor] of Object.entries({ fecha, visita, ver, mes, casa, estado, todo: todo ? "si" : null })) if (valor) q.set(clave, valor);
  return `/panel/agenda?${q}`;
}

/** Buscar otra hora para una visita. */
export const enlaceMover = (visita: string) => `/panel/agenda/visita/${visita}/mover`;
export const enlaceNueva = (cuando: Date, zona: string) => `/panel/agenda/nueva?fecha=${diaDe(cuando, zona)}&hora=${relojDe(cuando, zona)}`;

// --- Fechas para leer ---------------------------------------------------------------------------------

const f = (fecha: string) => fechaDeIso(fecha)!;
/** El mediodía de ese día: para escribirlo sin que la zona lo corra. */
const mediodia = (fecha: string, zona: string) => aUtc(f(fecha), 12 * 60, zona);
export const diaDe = (cuando: Date | string, zona: string) => fechaIso(fechaLocal(new Date(cuando), zona));
const relojDe = (cuando: Date, zona: string) => {
  const m = minutosLocales(cuando, zona);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
export const correr = (fecha: string, dias: number) => fechaIso(sumarDias(f(fecha), dias));

export const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const diaCorto = (fecha: string) => `${DIAS_CORTOS[f(fecha).diaSemana]} ${f(fecha).dia}`;

/** "Hoy, miércoles 23 de diciembre", "Mañana, …" o "Lunes 28 de diciembre"; con el año si no es el de hoy. `conMes`: false si ya se ve arriba. */
export function tituloDeDia(fecha: string, hoy: string, zona: string, conMes = true): string {
  const largo = diaLargo(mediodia(fecha, zona), zona);
  const dia = !conMes ? largo.replace(/ de .*$/, "") : fecha.slice(0, 4) === hoy.slice(0, 4) ? largo : `${largo} de ${fecha.slice(0, 4)}`;
  const cerca = { "-1": "Ayer", "0": "Hoy", "1": "Mañana" }[String(diasEntreFechas(hoy, fecha))];
  return cerca ? `${cerca}, ${dia}` : mayuscula(dia);
}

/** "Del 21 al 27 de diciembre", "Del 28 de diciembre al 3 de enero"; con el año si no es el de hoy. */
export function tituloDeSemana(dias: string[], hoy: string): string {
  const [a, b] = [f(dias[0]!), f(dias.at(-1)!)];
  const anio = b.anio === f(hoy).anio && a.anio === b.anio ? "" : ` de ${b.anio}`;
  return `Del ${a.dia}${a.mes === b.mes ? "" : ` de ${MESES[a.mes - 1]}`} al ${b.dia} de ${MESES[b.mes - 1]}${anio}`;
}

/** "2026-12" → "diciembre de 2026" */
export const nombreDeMes = (mes: string) => `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`;

/** "2026-12", 1 → "2027-01" */
function mesVecino(mes: string, n: number): string {
  const [anio, m] = mes.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(anio, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** El primer día del mes que está `n` meses después; si es el de hoy, hoy. */
export function diaDelMesVecino(mes: string, n: number, hoy: string): string {
  const otro = mesVecino(mes, n);
  return otro === hoy.slice(0, 7) ? hoy : `${otro}-01`;
}

/** En Todas se ven las de los últimos tres meses; con "Ver las de antes", las de cinco años. */
const [DIAS_ATRAS, DIAS_DE_ANTES, DIAS_ADELANTE] = [90, 5 * 365, 400];

/** Qué días se leen para lo que se pidió ver (los dos incluidos). */
export function rangoDe(p: Pedido, hoy: string): { desde: string; hasta: string } {
  const delMes = (mes: string) => ({ desde: `${mes}-01`, hasta: correr(`${mesVecino(mes, 1)}-01`, -1) });
  if (p.vista === "dia") return { desde: p.fecha, hasta: p.fecha };
  if (p.vista === "semana") return { desde: semanaDe(p.fecha)[0]!, hasta: semanaDe(p.fecha)[6]! };
  if (p.vista === "mes") return delMes(p.fecha.slice(0, 7));
  return p.mes ? delMes(p.mes) : { desde: correr(hoy, -(p.todo ? DIAS_DE_ANTES : DIAS_ATRAS)), hasta: correr(hoy, DIAS_ADELANTE) };
}

export interface Paso {
  href: string;
  nombre: string;
}

/** Qué se está viendo y a dónde llevan las flechas: mueven lo que dice el título, sea un día, una semana o un mes. */
export function comoMoverse({ vista, fecha }: Pick<Pedido, "vista" | "fecha">, hoy: string, zona: string): { titulo: string; antes: Paso | null; despues: Paso | null; hoy: string | null } {
  const a = (otra: string) => enlaceAgenda({ vista, fecha: otra });
  if (vista === "lista") return { titulo: tituloDeDia(hoy, hoy, zona), antes: null, despues: null, hoy: null };
  if (vista === "mes") {
    const mes = fecha.slice(0, 7);
    return {
      titulo: mayuscula(nombreDeMes(mes)),
      antes: { href: a(diaDelMesVecino(mes, -1, hoy)), nombre: "Mes anterior" },
      despues: { href: a(diaDelMesVecino(mes, 1, hoy)), nombre: "Mes siguiente" },
      hoy: mes === hoy.slice(0, 7) ? null : a(hoy),
    };
  }
  if (vista === "dia")
    return {
      titulo: tituloDeDia(fecha, hoy, zona),
      antes: { href: a(correr(fecha, -1)), nombre: "Día anterior" },
      despues: { href: a(correr(fecha, 1)), nombre: "Día siguiente" },
      hoy: fecha === hoy ? null : a(hoy),
    };
  const semana = semanaDe(fecha);
  return {
    titulo: tituloDeSemana(semana, hoy),
    antes: { href: a(correr(fecha, -7)), nombre: "Semana anterior" },
    despues: { href: a(correr(fecha, 7)), nombre: "Semana siguiente" },
    hoy: semana.includes(hoy) ? null : a(hoy),
  };
}

/** El nombre de la pestaña del navegador. Lleva el día que se ve, si no es el de hoy: así el historial y el lector de pantalla dicen a dónde se llegó. */
export function tituloDePestana(pedido: Pedido, hoy: string, zona: string): string {
  if (pedido.vista === "lista") return "Todas las visitas";
  const { titulo, hoy: volver } = comoMoverse(pedido, hoy, zona);
  return `${volver ? titulo : VISTAS.find((v) => v.id === pedido.vista)!.nombre} · Agenda`;
}

/** 25 → "25 min", 60 → "1 h", 80 → "1 h 20 min": para lo que va apretado. */
export function rato(minutos: number): string {
  const [h, m] = [Math.floor(minutos / 60), minutos % 60];
  return [h ? `${h} h` : null, m || !h ? `${m} min` : null].filter(Boolean).join(" ");
}

// --- Una visita ---------------------------------------------------------------------------------------

/** "9:30 a. m." → "9:30", donde ya se ve si es de mañana o de tarde. */
export const sinMitad = (hora: string) => hora.replace(/\s[ap]\.\sm\.$/, "");

export type TonoEstado = "verde" | "ambar" | "rojo" | "morado" | "gris";

/** Cómo va una visita, con su color. Es el único color de la agenda: la zona va escrita. */
export function estadoDeVisita(v: Visita, ahora: Date): { tono: TonoEstado; texto: string } {
  if (faltaAnotar(v, ahora)) return { tono: "morado", texto: "Falta anotar" };
  if (activa(v.estado) && ms(v.inicio) <= ahora.getTime()) return { tono: "verde", texto: "Ahora" };
  const tono: Record<VisitaAgenda["estado"], TonoEstado> = { agendada: "ambar", confirmada: "verde", realizada: "gris", no_asistio: "rojo", cancelada: "gris" };
  return { tono: tono[v.estado], texto: NOMBRE_ESTADO[v.estado] };
}

/** "Curridabat · DP-000123 · $350.000 · 3 cuartos · 2½ baños" */
export function datosDeCasa(casa: { codigo: string; precio: number | null; moneda: string; operacion: "venta" | "alquiler"; habitaciones: number | null; banos: number | null; zona: string | null; canton?: string | null }): string {
  return [
    zonaDeCasa(casa),
    casa.codigo,
    casa.precio === null ? null : `${precio(casa.precio, casa.moneda)}${casa.operacion === "alquiler" ? "\u00a0al\u00a0mes" : ""}`,
    casa.habitaciones ? sinPartir(cuantas(casa.habitaciones, "cuarto", "cuartos")) : null,
    casa.banos ? sinPartir(textoBanos(casa.banos)) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** «3 cuartos» y «hasta $1.150.000» no se parten al pasar de renglón. */
export const sinPartir = (texto: string) => texto.replace(/([\d½]|hasta) (?=cuarto|baño|[$₡])/g, "$1\u00a0");

export const nombreDe = (c: { nombre: string | null; telefono: string }) => c.nombre ?? telefonoBonito(c.telefono);

const ORDINALES = ["Primera", "Segunda", "Tercera", "Cuarta", "Quinta", "Sexta", "Séptima", "Octava", "Novena", "Décima"];

/** Las visitas que ya hizo este cliente y qué dijo de la última: "Segunda visita. El 12 de diciembre vio Villa en Lindora: le encantó la cocina". */
export function yaVino(antes: VisitaAgenda["antes"], zona: string): string | null {
  const hechas = antes.filter((a) => a.estado === "realizada");
  const ultima = hechas[0];
  if (!ultima) return null;
  const { dia, mes } = fechaLocal(new Date(ultima.inicio), zona);
  const cual = ORDINALES[hechas.length] ? `${ORDINALES[hechas.length]} visita` : `Visita número ${hechas.length + 1}`;
  return `${cual}. El ${dia} de ${MESES[mes - 1]} vio ${ultima.casa ?? "una casa"}${ultima.comoFue ? `: ${ultima.comoFue}` : ""}`;
}

/** Las últimas veces que no llegó, seguidas: para confirmarla antes de salir. */
export function plantones(antes: VisitaAgenda["antes"]): number {
  const conResultado = antes.filter((a) => a.estado === "realizada" || a.estado === "no_asistio");
  const llego = conResultado.findIndex((a) => a.estado === "realizada");
  return llego < 0 ? conResultado.length : llego;
}

// --- Mi día -------------------------------------------------------------------------------------------

export interface DiaDeTira {
  fecha: string;
  /** "mié" */
  corto: string;
  numero: number;
  visitas: number;
  esHoy: boolean;
}
export const tiraDeDias = (semana: { fecha: string; visitas: number }[], hoy: string): DiaDeTira[] =>
  semana.map((d) => ({ ...d, corto: DIAS_CORTOS[f(d.fecha).diaSemana]!, numero: f(d.fecha).dia, esHoy: d.fecha === hoy }));

type ParadaAgenda = Parada<VisitaAgenda>;
type RutaAgenda = RutaDelDia<VisitaAgenda>;

const noLlegaronEn = (ruta: RutaAgenda, zona: string) => ruta.otras.filter((v) => v.estado === "no_asistio" && diaDe(v.inicio, zona) === ruta.fecha).length;
/** Las mismas que cuentan la tira de días y el mes: todas las que empiezan ese día menos las canceladas. */
const visitasDe = (ruta: RutaAgenda, zona: string) => ruta.cuantas + noLlegaronEn(ruta, zona);
/** "3 visitas". La que viene de la noche anterior ya se contó ese día, pero ahí está: «Sin más visitas». */
function cuentaDelDia(ruta: RutaAgenda, zona: string): string {
  const total = visitasDe(ruta, zona);
  return total ? cuantas(total, "visita", "visitas") : ruta.paradas.length ? "Sin más visitas" : "Sin visitas";
}

/** El día en una línea. Con lo que falta si es de hoy en adelante; con cómo salió si ya pasó. */
export function hechosDelDia(ruta: RutaAgenda, ahora: Date, zona: string): string[] {
  const noLlegaron = noLlegaronEn(ruta, zona);
  const hechos = [cuentaDelDia(ruta, zona)];
  if (!visitasDe(ruta, zona)) return hechos;
  const deEseDia = (v: VisitaAgenda) => diaDe(v.inicio, zona) === ruta.fecha;
  if (ruta.fecha < diaDe(ahora, zona)) {
    const hechas = ruta.paradas.filter((p) => p.visita.estado === "realizada" && !p.vieneDeAyer).length;
    if (hechas) hechos.push(cuantas(hechas, "se hizo", "se hicieron"));
    if (noLlegaron) hechos.push(cuantas(noLlegaron, "no llegó", "no llegaron"));
  } else {
    // La hora es la de la frase de Inicio y del plan de la mañana (`salida`): aquí solo se escribe más corta.
    const salir = ruta.siguiente?.salida ? ruta.siguiente.traslado?.salir : null;
    if (salir) hechos.push(`${salir > ahora ? "sal" : "la salida era"} a ${horaConArticulo(salir, zona)}`);
    const sinConfirmar = ruta.sinConfirmar.filter(deEseDia).length;
    if (sinConfirmar) hechos.push(`${sinConfirmar} sin confirmar`);
  }
  const sinAnotar = ruta.sinAnotar.filter(deEseDia).length;
  if (sinAnotar) hechos.push(`${sinAnotar} sin anotar`);
  if (ruta.vuelta && ruta.vuelta.hora > ahora) hechos.push(`vuelves cerca de ${horaConArticulo(ruta.vuelta.hora, zona)}`);
  return hechos;
}

/** Lo que va entre una visita y otra. `mal`: no da tiempo. */
export interface FilaDeCamino {
  texto: string;
  mal: boolean;
  /** Dónde se arregla lo que falta para saber el camino. */
  arreglo: { href: string; texto: string } | null;
}

export function camino(p: ParadaAgenda, base: string | null, ahora: Date): FilaDeCamino | null {
  if (p.vieneDeAyer) return null;
  const { traslado: t, sinTraslado } = p;
  // Lo que falta para saberlo solo importa si todavía hay que ir.
  if (!t) return sinTraslado && activa(p.visita.estado) && ms(p.visita.inicio) > ahora.getTime() ? { texto: sinTraslado, mal: false, arreglo: arreglo(p, base) } : null;
  // `salida` solo viene en las que faltan: las demás dicen cuánto fue.
  if (!p.salida) return { texto: `${t.minutos} min desde ${t.desde}`, mal: false, arreglo: null };
  return { texto: p.salida, mal: t.tarde > 0, arreglo: null };
}

function arreglo({ visita, zona }: ParadaAgenda, base: string | null): FilaDeCamino["arreglo"] {
  if (!visita.casa) return { href: `/panel/agenda/visita/${visita.id}`, texto: "Elegir la casa" };
  if (!zonaConocida(zona)) return { href: `/panel/propiedades/${visita.casa.id}`, texto: "Poner la zona" };
  return zonaConocida(base) ? null : { href: "/panel/agenda/horario", texto: "Decir de dónde sales" };
}

/** "No da tiempo entre Jacó y Curridabat: llegarías unos 80 min tarde." */
export const noDaTiempo = (p: ParadaAgenda): string | null =>
  p.traslado && p.traslado.tarde > 0 ? `No da tiempo entre ${p.traslado.desde} y ${p.zona}: llegarías unos ${p.traslado.tarde} min tarde.` : null;

/** Todo el día en Google Maps: sale de la zona base y para en la zona de cada visita que falta. null si no hay a dónde ir. */
export function rutaEnMaps(paradas: ParadaAgenda[], base: string | null, ahora: Date): string | null {
  const lugares = paradas.flatMap((p) => (activa(p.visita.estado) && ms(p.visita.fin) > ahora.getTime() && p.visita.casa ? (destino(p.visita.casa) ?? []) : []));
  // Dos casas seguidas en la misma zona son un solo lugar en el mapa.
  const seguidos = lugares.filter((l, i) => l !== lugares[i - 1]);
  const ultimo = seguidos.at(-1);
  if (!ultimo) return null;
  const q = new URLSearchParams({ api: "1", destination: ultimo, travelmode: "driving" });
  // De una zona que no se conoce Google buscaría cualquier cosa parecida: mejor sale de donde esté el teléfono.
  if (zonaConocida(base)) q.set("origin", `${base}, Costa Rica`);
  // Google acepta hasta nueve paradas en el camino.
  const enMedio = seguidos.slice(0, -1).slice(0, 9);
  if (enMedio.length) q.set("waypoints", enMedio.join("|"));
  return `https://www.google.com/maps/dir/?${q}`;
}

// --- Ratos libres -------------------------------------------------------------------------------------

export interface RatoLibre {
  /** "De 8:00 a. m. a 12:00 m." */
  texto: string;
  /** "4 horas" */
  dura: string;
  href: string;
  /** Lo que hay que saber antes de ofrecerlo: "Alcanza si la casa queda por Lindora o Escazú". */
  ojo: string | null;
}

const minutosDeHueco = (h: Hueco) => Math.round((h.hasta.getTime() - h.desde.getTime()) / 60_000);
const o = (lista: string[]) => (lista.length < 2 ? lista.join("") : `${lista.slice(0, -1).join(", ")} o ${lista.at(-1)}`);

/** Los ratos en que cabe otra visita. Si a una de las zonas de ese día (o a la zona base) no da tiempo de ir y volver, dice a cuáles sí. */
export function ratosLibres({ huecos, paradas }: Pick<RutaAgenda, "huecos" | "paradas">, base: string | null, zona: string): RatoLibre[] {
  const deEseDia = paradas.filter((p) => activa(p.visita.estado)).map((p) => p.zona);
  const probadas = [...new Set([base, ...deEseDia])].filter((z): z is string => zonaConocida(z));
  return huecos.map((h) => {
    const alcanza = probadas.filter((z) => h.horas.some((x) => x.zonas.includes(z)));
    return {
      texto: `De ${hora(h.desde, zona)} a ${hora(h.hasta, zona)}`,
      dura: duracionTexto(minutosDeHueco(h)),
      href: enlaceNueva(h.horas[0]!.inicio, zona),
      ojo: h.faltaZona ? "Puede que no alcance: falta la zona de una visita" : alcanza.length && alcanza.length < probadas.length ? `Alcanza si la casa queda por ${o(alcanza)}` : null,
    };
  });
}

/** "6 horas libres", "1 h 30 min libres"; null si no queda nada. */
export function cuantoLibre(huecos: Hueco[]): string | null {
  const minutos = huecos.reduce((s, h) => s + minutosDeHueco(h), 0);
  if (!minutos) return null;
  return minutos % 60 ? `${rato(minutos)} libres` : cuantas(minutos / 60, "hora libre", "horas libres");
}

/** Por qué ese día (hoy o uno que viene) no tiene ratos libres, para no dejar el lugar en blanco. */
export function sinRatosLibres({ fecha, hoy, horarios, asistente }: { fecha: string; hoy: string; horarios: Franja[]; asistente: string }): string {
  if (!horarios.some((h) => h.dia_semana === f(fecha).diaSemana)) return `Ese día no recibes visitas: ${asistente} no las ofrece.`;
  return fecha === hoy ? "Hoy ya no queda tiempo para otra visita." : "Ese día ya está lleno.";
}

// --- Semana -------------------------------------------------------------------------------------------

const DIA_MIN = 24 * 60;
/** Lo que toca un día antes o después de esto va aparte, arriba de la columna: una visita a medianoche no estira toda la semana. */
const AMANECE = 6 * 60;
const ANOCHECE = 22 * 60;

export interface Trozo<V> {
  visita: V;
  /** Minutos desde la medianoche de ese día; lo que sigue en otro día se corta. */
  desde: number;
  hasta: number;
  /** Las que se cruzan van una al lado de la otra. */
  carril: number;
  carriles: number;
  /** Una cancelada donde ya hay otra cosa: va angosta, a la derecha, sin quitarle el lugar. */
  tira: boolean;
  /** Cuántas tiras tiene al lado. */
  tiras: number;
}

/** Pone en su carril a las que se cruzan y dice cuántos carriles hicieron falta. */
function repartir(trozos: { desde: number; hasta: number; carril: number }[]): number {
  trozos.forEach((t, i) => {
    const ocupados = trozos.slice(0, i).filter((o) => o.hasta > t.desde).map((o) => o.carril);
    while (ocupados.includes(t.carril)) t.carril++;
  });
  return Math.max(0, ...trozos.map((t) => t.carril + 1));
}

/** Los minutos de ese día que toca algo, o null si no lo toca. */
export function trozoDelDia(v: { inicio: string; fin: string }, fecha: string, zona: string): { desde: number; hasta: number } | null {
  const [dia, sigue] = [aUtc(f(fecha), 0, zona).getTime(), aUtc(sumarDias(f(fecha), 1), 0, zona).getTime()];
  if (ms(v.inicio) >= sigue || ms(v.fin) <= dia) return null;
  return {
    desde: ms(v.inicio) < dia ? 0 : minutosLocales(new Date(v.inicio), zona),
    hasta: ms(v.fin) >= sigue ? DIA_MIN : minutosLocales(new Date(v.fin), zona),
  };
}

/** Las visitas de un día puestas en su hora. `otros`: lo demás que se ve en la columna, los ratos libres y lo apartado. `aparte`: las de madrugada y las de muy noche. */
export function ponerEnElDia<V extends { inicio: string; fin: string; estado: VisitaAgenda["estado"] }>(
  visitas: V[],
  fecha: string,
  zona: string,
  otros: { desde: number; hasta: number }[] = [],
): { trozos: Trozo<V>[]; aparte: V[] } {
  const cancelada = (v: V) => v.estado === "cancelada";
  const delDia = visitas
    .flatMap((visita) => {
      const t = trozoDelDia(visita, fecha, zona);
      return t ? [{ visita, ...t }] : [];
    })
    .sort((a, b) => ms(a.visita.inicio) - ms(b.visita.inicio) || Number(cancelada(a.visita)) - Number(cancelada(b.visita)));
  const ocupa = [...delDia.filter((t) => !cancelada(t.visita)), ...otros];
  const trozos: Trozo<V>[] = [];
  const aparte: V[] = [];
  let grupo: Trozo<V>[] = [];
  const cerrar = () => {
    const tiras = repartir(grupo.filter((t) => t.tira));
    const carriles = repartir(grupo.filter((t) => !t.tira)) || 1;
    trozos.push(...grupo.map((t) => ({ ...t, carriles, tiras })));
    grupo = [];
  };
  for (const t of delDia) {
    if (t.hasta <= AMANECE || t.desde >= ANOCHECE) {
      aparte.push(t.visita);
      continue;
    }
    if (grupo.every((g) => g.hasta <= t.desde)) cerrar();
    const tira = cancelada(t.visita) && ocupa.some((o) => o.desde < t.hasta && o.hasta > t.desde);
    grupo.push({ ...t, carril: 0, carriles: 1, tira, tiras: 0 });
  }
  cerrar();
  return { trozos, aparte };
}

/** De qué hora a qué hora se dibuja la semana, en horas enteras: su horario y todo lo que haya en ella. */
export function horasALaVista(horarios: Franja[], trozos: { desde: number; hasta: number }[]): { desde: number; hasta: number } {
  const franjas = horarios.map((h) => ({ desde: minutosDe(h.hora_inicio), hasta: minutosDe(h.hora_fin) }));
  const todo = franjas.length ? [...franjas, ...trozos] : [{ desde: 8 * 60, hasta: 17 * 60 }, ...trozos];
  return { desde: Math.floor(Math.min(...todo.map((t) => t.desde)) / 60) * 60, hasta: Math.ceil(Math.max(...todo.map((t) => t.hasta)) / 60) * 60 };
}

/** "8 a. m.", "12 p. m.": las marcas de la izquierda. */
export function marcaDeHora(minutos: number): string {
  const h = (minutos / 60) % 24;
  return `${h % 12 || 12} ${h < 12 ? "a. m." : "p. m."}`;
}

/** Lo que dice cada día de la semana: cuántas visitas, cuánto rato de carro y si algo no da tiempo. */
export function encabezadoDelDia(ruta: RutaAgenda, zona: string): { visitas: number; cuenta: string; carro: string | null; noDa: boolean } {
  const { carro } = ruta;
  return { visitas: visitasDe(ruta, zona), cuenta: cuentaDelDia(ruta, zona), carro: carro ? `${carro.completo ? "" : "al menos "}${rato(carro.minutos)}` : null, noDa: ruta.tarde.length > 0 };
}

// --- Todas --------------------------------------------------------------------------------------------

/** Cómo salió, para el filtro de las pasadas. */
export type Salio = "realizada" | "no_asistio" | "sin_anotar";
export const SALIO: { valor: Salio; nombre: string }[] = [
  { valor: "realizada", nombre: "Se hizo" },
  { valor: "no_asistio", nombre: "No llegó" },
  { valor: "sin_anotar", nombre: "Falta anotar" },
];
export const comoSalio = (v: Visita, ahora: Date): Salio | null => (v.estado === "realizada" || v.estado === "no_asistio" ? v.estado : faltaAnotar(v, ahora) ? "sin_anotar" : null);

/** Cada visita está en una sola de estas tres: próximas, pasadas o canceladas. Las otras dos pestañas son parte de ellas. */
export function entraEn(ver: Ver, v: Visita, ahora: Date): boolean {
  if (ver === "canceladas") return v.estado === "cancelada";
  if (ver === "sin_confirmar") return faltaConfirmar(v, ahora);
  if (ver === "sin_anotar") return faltaAnotar(v, ahora);
  if (ver === "pasadas") return comoSalio(v, ahora) !== null;
  return activa(v.estado) && !faltaAnotar(v, ahora);
}

export const cuantasEn = (visitas: Visita[], ahora: Date) =>
  Object.fromEntries(VER.map(({ id: ver }) => [ver, visitas.filter((v) => entraEn(ver, v, ahora)).length])) as Record<Ver, number>;

/** Lo que falta se mira de lo más cercano en adelante; lo que pasó, de lo más reciente hacia atrás. */
export const haciaAdelante = (ver: Ver) => ver === "proximas" || ver === "sin_confirmar";

/** Con qué pestaña abre: la pedida o la primera que tenga algo (una casa que ya se vendió solo tiene pasadas). */
export function verQue(pedida: Ver | null, cuenta: Record<Ver, number>): Ver {
  return pedida ?? (["proximas", "pasadas", "canceladas"] as const).find((v) => cuenta[v] > 0) ?? "proximas";
}

/** "Se ha enseñado 4 veces · 1 vez no llegaron · 2 por venir": cuántas veces se enseñó una casa. */
export function vecesQueSeEnseno(visitas: Visita[], ahora: Date): string {
  const hechas = visitas.filter((v) => v.estado === "realizada").length;
  const noLlegaron = visitas.filter((v) => v.estado === "no_asistio").length;
  const vienen = visitas.filter((v) => entraEn("proximas", v, ahora)).length;
  return [
    hechas ? `Se ha enseñado ${cuantas(hechas, "vez", "veces")}` : "Todavía no se ha enseñado",
    noLlegaron ? `${cuantas(noLlegaron, "vez", "veces")} no llegaron` : null,
    vienen ? `${vienen} por venir` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Con qué se encuentra: el nombre, el teléfono y la casa con su código y su zona. */
export const textoDeVisita = ({ cliente, casa }: VisitaAgenda) =>
  paraBuscar([cliente.nombre, cliente.telefono, telefonoBonito(cliente.telefono), casa?.titulo, casa?.codigo, casa && zonaDeCasa(casa)].filter(Boolean).join(" "));

/** Las de una pestaña, con lo que se haya escrito y elegido arriba de la tabla, en su orden. */
export function filtrar(visitas: VisitaAgenda[], f: { ver: Ver; zona?: string | null; estado?: string | null; q?: string | null }, ahora: Date): VisitaAgenda[] {
  const lista = visitas.filter(
    (v) => entraEn(f.ver, v, ahora) && (!f.zona || (v.casa && zonaDeCasa(v.casa)) === f.zona) && (!f.estado || comoSalio(v, ahora) === f.estado) && coincide(textoDeVisita(v), f.q ?? ""),
  );
  return lista.sort((a, b) => (ms(a.inicio) - ms(b.inicio)) * (haciaAdelante(f.ver) ? 1 : -1));
}

/** Las otras pestañas, con lo que hace falta para saber si lo escrito está ahí. «Sin confirmar» y «Sin anotar» no cuentan: son parte de estas. */
export const otrasPestanas = (visitas: VisitaAgenda[], ver: Ver, ahora: Date) =>
  VER.filter(({ id }) => id === "proximas" || id === "pasadas" || id === "canceladas")
    .map((otra) => ({
      ...otra,
      visitas: visitas.filter((v) => entraEn(otra.id, v, ahora)).map((v) => ({ texto: textoDeVisita(v), zona: (v.casa && zonaDeCasa(v.casa)) || null, aqui: entraEn(ver, v, ahora) })),
    }))
    .filter((otra) => otra.visitas.some((v) => !v.aqui));

// --- La lista para bajar ------------------------------------------------------------------------------

/** Cómo se llama lo que se está viendo: "Visitas del 21 al 27 de diciembre", "Visitas pasadas de diciembre de 2026". */
export function nombreDeLista(p: Pedido, ver: Ver, casa: { codigo: string } | null, hoy: string, zona: string): string {
  if (p.vista === "dia") return `Visitas del ${diaLargo(mediodia(p.fecha, zona), zona)}`;
  if (p.vista === "semana") return `Visitas ${tituloDeSemana(semanaDe(p.fecha), hoy).replace("Del", "del")}`;
  if (p.vista === "mes") return `Visitas de ${nombreDeMes(p.fecha.slice(0, 7))}`;
  const cuales = VER.find((v) => v.id === ver)!.nombre.toLowerCase();
  return ["Visitas", cuales, p.mes && `de ${nombreDeMes(p.mes)}`, casa && `a ${casa.codigo}`].filter(Boolean).join(" ");
}

export const TITULOS_LISTA = ["Día", "Hora", "Termina", "Cliente", "Teléfono", "Casa", "Código", "Zona", "Precio", "Estado", "Cómo salió", "Notas"];

export function filaDeLista(v: VisitaAgenda, ahora: Date, zona: string): CeldaExcel[] {
  const { anio, mes, dia } = fechaLocal(new Date(v.inicio), zona);
  const dos = (n: number) => String(n).padStart(2, "0");
  return [
    `${dos(dia)}/${dos(mes)}/${anio}`,
    horaCorta(new Date(v.inicio), zona),
    horaCorta(new Date(v.fin), zona),
    v.cliente.nombre,
    telefonoBonito(v.cliente.telefono),
    v.casa?.titulo,
    v.casa?.codigo,
    v.casa && zonaDeCasa(v.casa),
    v.casa?.precio == null ? null : precio(v.casa.precio, v.casa.moneda),
    estadoDeVisita(v, ahora).texto,
    v.comoFue,
    v.notas,
  ];
}
