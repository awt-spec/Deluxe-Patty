import { diaLargo, horaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import type { EstadoCita } from "../datos/tipos";
import { haceDias, haceRato } from "../panel/atencion-reglas";
import { porAnotar, type VisitaPorAnotar } from "../panel/como-te-fue";
import { comparar, paraBuscar } from "../panel/formato-panel";
import { listaExcel, type CeldaExcel } from "../panel/lista-excel";
import { textoPaso, type TextoPaso } from "../panel/paso";
import { casaYaCerrada, enJuego, estaSinPaso, fechaCierre, ganado, valoresDe, type Cliente, type FilaCasa, type FilaVisita, type Interes, type Paso, type Valores } from "./cartera";
import { montoClaro } from "./contable";
import { monedaDe, sumar, type Moneda, type Montos } from "./dinero";
import { mesLocal } from "./ganado";
import { DE_DONDE_VINO, encaja, NOMBRE_ETAPA, resumenBusca, telefonoBonito, type Busca, type Etapa } from "./perfil";

// La lista de Clientes: qué dice cada fila, en qué filtros está, en qué orden sale, cuánto suman y qué lleva el archivo de Excel.
// La cuenta de cada cliente (valor, interés, qué sigue) viene hecha de cartera.ts; aquí solo se arma para verla. Puro.

/** Lo que la lista necesita y la cartera no trae. Se lee en app/panel/clientes/(lista)/datos.ts. */
export interface MasDelCliente {
  email: string | null;
  notas: string | null;
  /** El último mensaje de verdad, sin los que esperan aprobación. */
  mensaje: { cuando: string; de: "cliente" | "corredor" | "asistente" } | null;
  /** Lo último que se anotó de hablar o verse con él (llamada, mensaje, correo o visita). */
  anotado: { cuando: string; tipo: string } | null;
  /** Cuándo escribió por última vez. */
  escribio: string | null;
}

type CasaEnOferta = Parameters<typeof encaja>[1];

// ---- Filtros y dirección

export const FILTROS = [
  { ver: "", nombre: "Activos" },
  { ver: "esperan", nombre: "Te esperan" },
  { ver: "hoy", nombre: "Para hoy" },
  { ver: "sin-paso", nombre: "Sin próximo paso" },
  { ver: "enfrian", nombre: "Se enfrían" },
  { ver: "visita", nombre: "Con visita" },
  { ver: "negociando", nombre: "Negociando" },
  { ver: "cerrados", nombre: "Cerrados" },
  { ver: "perdidos", nombre: "Perdidos" },
  // Estos dos solo llegan por un enlace. Del plan del día de la asistente: los de hoy y los que se enfrían, juntos.
  { ver: "atencion", nombre: "Por llamar" },
  // De la cifra de Inicio: los que llegaron este mes, estén en la etapa que estén.
  { ver: "nuevos", nombre: "Nuevos este mes" },
] as const;
export type Ver = (typeof FILTROS)[number]["ver"];
/** Los que no se ofrecen entre los filtros: se ven solo mientras están puestos. */
export const SOLO_POR_ENLACE: readonly Ver[] = ["atencion", "nuevos"];

export const FALTAS = [
  { falta: "repetidos", nombre: "Posibles repetidos", ayuda: "Mismo nombre o mismo correo. Compáralos y, si son la misma persona, únelos." },
  { falta: "nombre", nombre: "Sin nombre", ayuda: "Solo tienes su teléfono." },
  { falta: "presupuesto", nombre: "Sin presupuesto", ayuda: "No sabes hasta cuánto puede pagar." },
  { falta: "comision", nombre: "Cierres sin comisión", ayuda: "Cerraron y no está anotado cuánto ganaste." },
  { falta: "motivo", nombre: "Perdidos sin motivo", ayuda: "Anotar por qué se fueron dice qué mejorar." },
] as const;
export type Falta = (typeof FALTAS)[number]["falta"];

/** Cómo se ordena desde «Más» en el teléfono; en la computadora se tocan los títulos de la tabla. */
export const ORDENES = [
  { orden: "", nombre: "Lo que toca primero" },
  { orden: "valor", nombre: "Los de más valor" },
  { orden: "contacto", nombre: "Más días sin contacto" },
  { orden: "nuevos", nombre: "Los más nuevos" },
] as const;
export type Orden = (typeof ORDENES)[number]["orden"];

export type Tipo = "compras" | "alquileres" | "";
export type Vista = "tabla" | "tablero";
/** Recuerda con cuál de las dos vistas se quedó la última vez. */
export const COOKIE_VISTA = "clientes_vista";
/** Etapas que solo se piden con un enlace (el tablero de Inicio): no tienen filtro propio. */
export type SoloEtapa = "nuevo" | "interesado" | "visita" | "";

export interface Elegido {
  ver: Ver;
  etapa: SoloEtapa;
  tipo: Tipo;
  falta: Falta | "";
  orden: Orden;
  q: string;
  /** null: la que se usó la última vez. */
  vista: Vista | null;
}

const DE_ETAPA: Record<string, Ver> = { negociando: "negociando", cerrado: "cerrados", perdido: "perdidos" };
const estaEn = <T extends string>(lista: readonly T[], v: string | null): T | null => lista.find((x) => x === v) ?? null;

/** Lo que pide la dirección. Las viejas (`?etapa=negociando`, `?ver=atencion`) siguen valiendo. */
export function leerDireccion(p: { get(clave: string): string | null }): Elegido {
  const etapa = p.get("etapa") ?? "";
  const ver = p.get("ver");
  return {
    ver: (ver && estaEn(FILTROS.map((f) => f.ver), ver)) || DE_ETAPA[etapa] || "",
    etapa: ver ? "" : (estaEn(["nuevo", "interesado", "visita"] as const, etapa) ?? ""),
    tipo: estaEn(["compras", "alquileres"] as const, p.get("tipo")) ?? "",
    falta: estaEn(FALTAS.map((f) => f.falta), p.get("falta")) ?? "",
    orden: estaEn(ORDENES.map((o) => o.orden), p.get("orden")) ?? "",
    q: p.get("q") ?? "",
    vista: estaEn(["tabla", "tablero"] as const, p.get("vista")),
  };
}

/** Cuántas filas se piden con «Ver más»: lo escribe la tabla del kit, con el prefijo `t-` de esta pantalla. */
const HASTA = "t-hasta";

/** La dirección con esos cambios. Lo demás (el orden de la tabla) se queda; con otros clientes en la lista se empieza por los primeros. */
export function direccionCon(actual: string, cambios: Partial<Elegido>): string {
  const p = new URLSearchParams(actual);
  if (Object.keys(cambios).some((k) => k !== "vista")) p.delete(HASTA);
  // Un filtro reemplaza a otro: el de la etapa vieja, el del dato que falta y el de siempre son el mismo lugar.
  if (cambios.ver !== undefined || cambios.falta !== undefined || cambios.etapa !== undefined) for (const k of ["ver", "etapa", "falta"]) p.delete(k);
  for (const [k, v] of Object.entries(cambios)) {
    if (v) p.set(k, v);
    else p.delete(k);
  }
  return `/panel/clientes${p.size ? `?${p}` : ""}`;
}

// ---- Cada fila

export interface FilaLista {
  c: Cliente;
  /** Su nombre o, si no tiene, el teléfono. */
  nombre: string;
  telefono: string;
  email: string | null;
  /** De dónde vino. */
  origen: string | null;
  /** Para el orden de la lista: 0 te espera, 1 atrasado, 2 de hoy, 3 sin próximo paso, 4 se enfría, 5 lo demás. */
  urgencia: number;
  /** Hace cuánto está en su etapa: "hace 12 días". */
  enEtapa: string;
  busca: string | null;
  /** Lo mismo en dos renglones, sin mayúscula: "alquilar casa en Escazú" y "hasta $2.500 · 3 cuartos". */
  pide: { que: string; cuanto: string | null; cuartos: string | null } | null;
  /** `como`: es la que le interesa, la que visitó o la que va a ver. */
  casa: { id: string; titulo: string; codigo: string; como: "interes" | "visito" | "vera"; otros: string[]; aviso: string | null } | null;
  valor: ValorFila | null;
  contacto: { texto: string; hace: string; cuando: string } | null;
  paso: TextoPaso | null;
  /** Dónde se hace su próximo paso, si es en otra pantalla: el chat o la visita. */
  irAlPaso: string | null;
  /** La visita que viene, si hay. */
  visita: string | null;
  /** Cuándo es cada una de las que vienen: "jueves 24 de diciembre, 9:30 a. m.". */
  vienen: string[];
  /** La que ya pasó y no se anotó cómo salió: para la ventana «¿Cómo te fue?». */
  porAnotar: VisitaPorAnotar | null;
  filtros: Ver[];
  faltas: Falta[];
  cierre: CierreFila | null;
  perdida: PerdidaFila | null;
  /** Con qué se busca: nombre, teléfono, correo, zonas, tipo, casa y notas. */
  texto: string;
}

export interface ValorFila {
  texto: string;
  /** Lo que ofreció es dinero de verdad; el precio de la casa y su presupuesto son una idea. El presupuesto no se suma. */
  de: "oferta" | "casa" | "presupuesto";
  alMes: boolean;
  /** Lo que dejaría. null también si esa casa ya se vendió o se alquiló: ese negocio no puede dejar nada. */
  comision: string | null;
  /** Para ordenar: cada moneda en su grupo, y las rentas aparte. */
  orden: number;
}

export interface CierreFila {
  casa: { id: string; titulo: string } | null;
  precio: string | null;
  comision: string | null;
  alMes: boolean;
  /** AAAA-MM-DD */
  dia: string;
  /** "14 ago" y, si no fue este año, "14 ago 2025". */
  fecha: string;
  cuando: string;
  /** Desde que llegó hasta que cerró; null si se anotó después. */
  tardo: number | null;
  esteMes: boolean;
  ordenPrecio: number | null;
  ordenComision: number | null;
}

export interface PerdidaFila {
  motivo: string | null;
  cuando: string;
  esteMes: boolean;
  /** Casas en oferta hoy que cumplen lo que buscaba. */
  lesSirven: number;
  /** Escribió después de perderse: "hace 2 días". */
  volvio: string | null;
}

/** La hora no se parte: en una columna angosta la «m.» de «9:00 a. m.» quedaba sola en otro renglón. */
export const sinPartirHora = (t: string): string => t.replace(/(\d) ([ap])\. m\./g, "$1\u00a0$2.\u00a0m.");
/** «hasta $520.000 · 3 cuartos» se parte solo en el punto: el «3» no queda en un renglón y «cuartos» en otro. */
export const porPartes = (t: string): string => t.split(" · ").map((x) => x.replaceAll(" ", "\u00a0")).join(" · ");

export const NIVEL_INTERES = { caliente: "Caliente", tibio: "Tibio", frio: "Frío" } as const;
/** Para seguir a «Tibio:»: «tiene visita, escribió ayer». */
export const razonesEnFrase = (i: Pick<Interes, "razones">) => i.razones.map((r) => r.charAt(0).toLowerCase() + r.slice(1)).join(", ");
const YA_NO_ESTA: Record<string, string> = { vendida: "Ya se vendió", alquilada: "Ya se alquiló", inactiva: "Está pausada", reservada: "Está reservada" };
/** Lo que se anota de hablar o verse con él. Cambiarlo de etapa o escribir una nota no es contacto. */
const CONTACTO: Record<string, string> = { llamada: "Llamaste", mensaje: "Le escribiste", visita: "Se vieron", correo: "Correo" };

/** Cada moneda en su renglón: nunca se suman ni se juntan. */
export const porMoneda = (m: Montos): string[] => (["USD", "CRC"] as const).filter((moneda) => m[moneda] > 0).map((moneda) => montoClaro(m[moneda], moneda));
/** Las ventas antes que las rentas y los dólares antes que los colones: una moneda nunca queda en medio de la otra. */
const ordenDinero = (monto: number, moneda: Moneda, alMes: boolean) => ((alMes ? 0 : 2) + (moneda === "USD" ? 1 : 0)) * 1e12 + monto;

function valorDe(c: Cliente): ValorFila | null {
  const alMes = c.operacion === "alquiler";
  if (c.valor.monto > 0) {
    const { monto, moneda } = c.valor;
    return {
      texto: montoClaro(monto, moneda),
      de: Number(c.oferta_monto ?? 0) > 0 ? "oferta" : "casa",
      alMes,
      comision: c.comision.monto > 0 && !casaYaCerrada(c) ? montoClaro(c.comision.monto, c.comision.moneda) : null,
      orden: ordenDinero(monto, moneda, alMes),
    };
  }
  const tope = Number(c.busca.presupuesto_max ?? 0);
  if (!(tope > 0)) return null;
  const moneda = monedaDe(c.busca.moneda);
  return { texto: montoClaro(tope, moneda), de: "presupuesto", alMes, comision: null, orden: ordenDinero(tope, moneda, alMes) };
}

/** Casi todos compran: solo se dice si alquila, o si es lo único que se sabe. */
export function loQuePide(b: Busca): FilaLista["pide"] {
  const zonas = b.zonas?.length ? `en ${b.zonas.join(", ")}` : null;
  const hace = b.operacion === "alquiler" ? "alquilar" : b.operacion === "venta" && !b.tipo ? "comprar" : null;
  const que = [hace, b.tipo?.trim() || null, zonas].filter(Boolean).join(" ");
  const cuanto = resumenBusca({ presupuesto_max: b.presupuesto_max, moneda: b.moneda, habitaciones: b.habitaciones }) || null;
  if (!que) return cuanto ? { que: cuanto, cuanto: null, cuartos: null } : null;
  return { que, cuanto, cuartos: resumenBusca({ habitaciones: b.habitaciones }) || null };
}

/** «Valentina», de «Valentina Guadalupe Asistente de Deluxe»: en una columna angosta el nombre entero ocupa cinco renglones. */
const corto = (asistente: string) => (asistente.length > 16 ? (/^\S{3,}/.exec(asistente)?.[0] ?? asistente) : asistente);

/** Lo más nuevo entre lo que se escribieron, lo que se anotó y la última visita que se hizo. */
function contactoDe(m: MasDelCliente, visita: string | undefined, e: { asistente: string; ahora: Date; zona: string }): FilaLista["contacto"] {
  const veces = [
    ...(m.mensaje ? [{ cuando: m.mensaje.cuando, texto: m.mensaje.de === "cliente" ? "Te escribió" : m.mensaje.de === "corredor" ? "Le escribiste" : `${corto(e.asistente)} le escribió` }] : []),
    ...(m.anotado ? [{ cuando: m.anotado.cuando, texto: CONTACTO[m.anotado.tipo] ?? "Hablaron" }] : []),
    ...(visita ? [{ cuando: visita, texto: CONTACTO.visita! }] : []),
  ].sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
  return veces[0] ? { ...veces[0], hace: haceRato(veces[0].cuando, e.ahora, e.zona) } : null;
}

export interface DatosLista {
  clientes: Cliente[];
  casas: Map<string, FilaCasa>;
  visitas: FilaVisita[];
  mas: Map<string, MasDelCliente>;
  /** Las casas activas, para saber cuántas le sirven a quien se perdió. */
  enOferta: CasaEnOferta[];
  ahora: Date;
  zona: string;
  asistente: string;
}

/** Todas las filas, en el orden en que toca atenderlas. */
export function armarLista(d: DatosLista): FilaLista[] {
  const { ahora, zona } = d;
  const dia = (cuando: string) => fechaIso(fechaLocal(new Date(cuando), zona));
  const hoy = dia(ahora.toISOString());
  const hace = (cuando: string) => haceDias(diasEntreFechas(dia(cuando), hoy));
  const mes = hoy.slice(0, 7);

  // Llegan de la más nueva a la más vieja: al ponerlas de primeras, queda delante la más próxima.
  const vienen = new Map<string, FilaVisita[]>();
  const sinResultado = new Map<string, FilaVisita>();
  const conCasa = new Map<string, FilaVisita>();
  const seVieron = new Map<string, string>();
  for (const v of d.visitas) {
    if (v.estado === "cancelada") continue;
    if (v.estado === "realizada" && !seVieron.has(v.contacto_id)) seVieron.set(v.contacto_id, v.inicio);
    if (v.propiedad_id && !conCasa.has(`${v.contacto_id} ${v.propiedad_id}`)) conCasa.set(`${v.contacto_id} ${v.propiedad_id}`, v);
    if (v.estado !== "agendada" && v.estado !== "confirmada") continue;
    if (Date.parse(v.inicio) > ahora.getTime()) vienen.set(v.contacto_id, [v, ...(vienen.get(v.contacto_id) ?? [])]);
    else if (Date.parse(v.fin ?? v.inicio) <= ahora.getTime() && !sinResultado.has(v.contacto_id)) sinResultado.set(v.contacto_id, v);
  }
  const repetidos = new Set(posiblesRepetidos(d.clientes, d.mas).flatMap((p) => [p.a, p.b]));
  const nombres = new Map(d.clientes.map((c) => [c.id, comoSeLlama(c)]));

  const filas = d.clientes.map((c): FilaLista => {
    const m = d.mas.get(c.id) ?? { email: null, notas: null, mensaje: null, anotado: null, escribio: null };
    const suyas = vienen.get(c.id) ?? [];
    const viene = suyas[0] ?? null;
    const paso = sinResultado.get(c.id) ?? null;
    const casa = c.casa;
    const vista = casa && conCasa.get(`${c.id} ${casa.id}`);
    const como = casa?.id === c.propiedad_interes_id ? "interes" : vista && Date.parse(vista.inicio) > ahora.getTime() ? "vera" : "visito";
    const cerroEn = fechaCierre(c);
    const lista: Omit<FilaLista, "texto" | "urgencia" | "filtros" | "faltas"> = {
      // Quiénes más quieren la casa ya va en `casa.otros`: con cientos de clientes, mandarlo dos veces pesa.
      c: { ...c, compiten: [] },
      nombre: nombres.get(c.id)!,
      telefono: telefonoBonito(c.telefono),
      email: m.email,
      origen: DE_DONDE_VINO[c.origen ?? ""] ?? null,
      enEtapa: hace(c.etapa_at),
      busca: resumenBusca(c.busca) || null,
      pide: loQuePide(c.busca),
      casa: casa && {
        id: casa.id,
        titulo: casa.titulo,
        codigo: casa.codigo,
        como,
        otros: como === "interes" ? c.compiten.map((o) => nombres.get(o.id) ?? "otro cliente") : [],
        aviso: c.activo ? (YA_NO_ESTA[casa.estado] ?? null) : null,
      },
      valor: valorDe(c),
      contacto: contactoDe(m, seVieron.get(c.id), d),
      paso: textoPaso(c.paso, ahora, zona),
      irAlPaso: rutaDelPaso(c),
      visita: viene?.id ?? null,
      vienen: suyas.map((v) => `${diaLargo(new Date(v.inicio), zona)}, ${horaCorta(new Date(v.inicio), zona)}`),
      porAnotar: paso?.id
        ? porAnotar({ id: paso.id, inicio: paso.inicio, estado: paso.estado as EstadoCita, cliente: { id: c.id, nombre: c.nombre }, casa: d.casas.get(paso.propiedad_id ?? "") ?? null }, zona)
        : null,
      cierre: cerroEn
        ? (() => {
            const id = c.cierre_propiedad_id ?? null;
            const suya = d.casas.get(id ?? "") ?? null;
            const alMes = (suya?.operacion ?? c.operacion) === "alquiler";
            const moneda = monedaDe(c.cierre_moneda);
            const precio = Number(c.cierre_precio ?? 0);
            // Cero es una comisión anotada (un favor); solo la que nunca se escribió está por anotar.
            const comision = c.cierre_comision === null ? null : Number(c.cierre_comision);
            const tardo = diasEntreFechas(dia(c.created_at), dia(cerroEn));
            return {
              casa: suya && { id: suya.id, titulo: suya.titulo },
              precio: precio > 0 ? montoClaro(precio, moneda) : null,
              comision: comision === null ? null : montoClaro(comision, moneda),
              alMes,
              dia: dia(cerroEn),
              fecha: fechaDeTabla(dia(cerroEn), hoy),
              cuando: cerroEn,
              tardo: tardo >= 0 ? tardo : null,
              esteMes: mesLocal(cerroEn, zona) === mes,
              ordenPrecio: precio > 0 ? ordenDinero(precio, moneda, alMes) : null,
              ordenComision: comision === null ? null : ordenDinero(comision, moneda, false),
            };
          })()
        : null,
      perdida:
        c.etapa === "perdido"
          ? {
              motivo: c.motivo_perdida,
              cuando: hace(c.etapa_at),
              esteMes: mesLocal(c.etapa_at, zona) === mes,
              lesSirven: d.enOferta.filter((p) => encaja(c.busca, p)).length,
              volvio: m.escribio && Date.parse(m.escribio) > Date.parse(c.etapa_at) ? haceRato(m.escribio, ahora, zona) : null,
            }
          : null,
    };

    const visitaHoy = viene !== null && dia(viene.inicio) === hoy;
    const vencido = c.recordatorio !== null && c.recordatorio.cuando !== "futuro";
    const filtros: Ver[] = c.activo
      ? [
          "" as const,
          ...(c.paso?.tipo === "contestar" ? ["esperan" as const] : []),
          ...(vencido || visitaHoy || paso ? ["hoy" as const] : []),
          ...(estaSinPaso(c) ? ["sin-paso" as const] : []),
          ...(c.estancado ? ["enfrian" as const] : []),
          ...(viene ? ["visita" as const] : []),
          ...(c.etapa === "negociando" ? ["negociando" as const] : []),
          ...(c.atencion ? ["atencion" as const] : []),
        ]
      : [c.etapa === "cerrado" ? "cerrados" : "perdidos"];
    if (mesLocal(c.created_at, zona) === mes) filtros.push("nuevos");
    const faltas: Falta[] = [
      ...(repetidos.has(c.id) ? ["repetidos" as const] : []),
      ...(!c.nombre?.trim() && c.etapa !== "perdido" ? ["nombre" as const] : []),
      ...(c.activo && !c.busca.presupuesto_max && !(Number(c.oferta_monto ?? 0) > 0) ? ["presupuesto" as const] : []),
      ...(c.etapa === "cerrado" && c.cierre_comision === null ? ["comision" as const] : []),
      ...(c.etapa === "perdido" && !c.motivo_perdida ? ["motivo" as const] : []),
    ];
    return {
      ...lista,
      urgencia: urgenciaDe(c.paso, visitaHoy),
      filtros,
      faltas,
      texto: paraBuscar([c.nombre, lista.telefono, c.telefono, m.email, lista.busca, lista.casa && `${lista.casa.titulo} ${lista.casa.codigo}`, lista.cierre?.casa?.titulo, c.seguimiento_nota, m.notas].filter(Boolean).join(" ")),
    };
  });
  return filas.sort(comoToca);
}

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const fechaDeTabla = (dia: string, hoy: string) => `${Number(dia.slice(8, 10))} ${MES[Number(dia.slice(5, 7)) - 1]}${dia.slice(0, 4) === hoy.slice(0, 4) ? "" : ` ${dia.slice(0, 4)}`}`;

const comoSeLlama = (c: Pick<Cliente, "nombre" | "telefono">) => c.nombre?.trim() || telefonoBonito(c.telefono);

function urgenciaDe(paso: Paso | null, visitaHoy: boolean): number {
  switch (paso?.tipo) {
    case "contestar":
      return 0;
    case "resultado":
      return 1;
    case "recordatorio":
      return paso.cuando === "atrasado" ? 1 : paso.cuando === "hoy" ? 2 : 5;
    case "visita":
      return visitaHoy ? 2 : 5;
    case "ninguno":
      return 3;
    case "enfriado":
      return 4;
    default:
      return 5;
  }
}

function rutaDelPaso(c: Cliente): string | null {
  if (c.paso?.tipo === "contestar") return c.chat && `/panel/conversaciones/${c.chat}`;
  if (c.paso?.tipo === "visita" || c.paso?.tipo === "resultado") return c.paso.visita && `/panel/agenda/visita/${c.paso.visita}`;
  return null;
}

const LUGAR: Record<string, number> = { cerrado: 1, perdido: 2 };
/** Primero los activos por lo que toca y, entre iguales, los más interesados. Luego los que cerraron y los que se perdieron. */
function comoToca(a: FilaLista, b: FilaLista): number {
  const lugar = (LUGAR[a.c.etapa] ?? 0) - (LUGAR[b.c.etapa] ?? 0);
  if (lugar) return lugar;
  if (a.cierre && b.cierre) return Date.parse(b.cierre.cuando) - Date.parse(a.cierre.cuando);
  if (a.perdida && b.perdida) return Number(!!b.perdida.volvio) - Number(!!a.perdida.volvio) || Date.parse(b.c.etapa_at) - Date.parse(a.c.etapa_at);
  return a.urgencia - b.urgencia || (b.c.interes?.puntos ?? 0) - (a.c.interes?.puntos ?? 0) || Date.parse(b.c.ultimoMovimiento) - Date.parse(a.c.ultimoMovimiento);
}

/** El orden que se elige en el teléfono. */
export function ordenar(filas: FilaLista[], orden: Orden): FilaLista[] {
  if (orden === "valor") return [...filas].sort((a, b) => comparar(a.valor?.orden, b.valor?.orden, "desc"));
  if (orden === "contacto") return [...filas].sort((a, b) => comparar(a.contacto && Date.parse(a.contacto.cuando), b.contacto && Date.parse(b.contacto.cuando), "asc"));
  if (orden === "nuevos") return [...filas].sort((a, b) => Date.parse(b.c.created_at) - Date.parse(a.c.created_at));
  return filas;
}

// ---- Qué se ve

/** Compra o alquila. Quien no lo ha dicho no es una compra: sale en Todos y se avisa cuántos quedan por fuera. */
export const esDelTipo = (f: FilaLista, tipo: Tipo) => !tipo || f.c.operacion === (tipo === "alquileres" ? "alquiler" : "venta");

/** El filtro puesto. Al buscar se mira en todas las etapas: quien ya cerró o se perdió también aparece. */
export function pasaFiltro(f: FilaLista, e: Pick<Elegido, "ver" | "etapa" | "falta" | "q">): boolean {
  if (e.falta) return f.faltas.includes(e.falta);
  if (e.etapa) return f.c.etapa === e.etapa;
  if (!e.ver && e.q.trim()) return true;
  return f.filtros.includes(e.ver);
}

/** Cuántos hay en cada filtro, con el tipo que esté puesto. */
export function contar(filas: FilaLista[], tipo: Tipo): Record<Ver, number> {
  const n = Object.fromEntries(FILTROS.map((f) => [f.ver, 0])) as Record<Ver, number>;
  for (const f of filas) if (esDelTipo(f, tipo)) for (const v of f.filtros) n[v]++;
  return n;
}

export function contarFaltas(filas: FilaLista[]): Record<Falta, number> {
  const n = Object.fromEntries(FALTAS.map((f) => [f.falta, 0])) as Record<Falta, number>;
  for (const f of filas) for (const x of f.faltas) n[x]++;
  return n;
}

// ---- Cuánto suman

export interface Totales extends Valores {
  /** Lo que dejarían (los activos) o dejaron (los cerrados). */
  comision: Montos;
}

/** Lo que valen los activos de esa lista, igual que en Inicio (`enJuego`) y sin contar presupuestos. */
export function totalesActivos(filas: FilaLista[]): Totales {
  const activos = enJuego(filas.filter((f) => f.c.activo).map((f) => f.c));
  return { ...valoresDe(activos), comision: sumar(activos.map((c) => c.comision)) };
}

/** Lo que se vendió y lo que se ganó: con el precio final, no con el de lista. */
export function totalesCerrados(filas: FilaLista[]): Totales {
  const suma = (alMes: boolean) =>
    sumar(filas.flatMap((f) => (f.cierre && f.cierre.alMes === alMes ? [{ monto: Number(f.c.cierre_precio ?? 0), moneda: monedaDe(f.c.cierre_moneda) }] : [])));
  return { ventas: suma(false), rentas: suma(true), comision: ganado(filas.filter((f) => f.cierre).map((f) => f.c)) };
}

// ---- Repetidos

export interface Repetido {
  a: string;
  b: string;
  por: "correo" | "nombre";
}

/**
 * Los que pueden ser la misma persona: el mismo correo, o el mismo nombre completo (con un solo nombre, dos «Ana» son dos personas).
 * `a` es quien va más adelante: es la ficha que conviene dejar.
 */
export function posiblesRepetidos(clientes: Cliente[], mas: Map<string, Pick<MasDelCliente, "email">>): Repetido[] {
  const porClave = new Map<string, Cliente[]>();
  const poner = (clave: string, c: Cliente) => porClave.set(clave, [...(porClave.get(clave) ?? []), c]);
  for (const c of clientes) {
    const correo = mas.get(c.id)?.email?.trim().toLowerCase();
    if (correo) poner(`correo ${correo}`, c);
    const nombre = paraBuscar(c.nombre ?? "");
    if (nombre.includes(" ")) poner(`nombre ${nombre}`, c);
  }
  const peso = (c: Cliente) => (c.etapa === "perdido" ? -1 : ["nuevo", "interesado", "visita", "negociando", "cerrado"].indexOf(c.etapa));
  const pares = new Map<string, Repetido>();
  for (const [clave, grupo] of porClave) {
    const [a, ...otros] = [...grupo].sort((x, y) => peso(y) - peso(x) || Date.parse(x.created_at) - Date.parse(y.created_at));
    for (const b of otros) {
      const par = [a!.id, b.id].sort().join(" ");
      // Con el mismo correo casi seguro es la misma persona: esa razón gana.
      if (!pares.has(par) || clave.startsWith("correo ")) pares.set(par, { a: a!.id, b: b.id, por: clave.startsWith("correo ") ? "correo" : "nombre" });
    }
  }
  return [...pares.values()];
}

/** Quién tiene ya ese teléfono, mientras se escribe: con o sin espacios, con o sin el código del país. */
export function conEseTelefono<T extends { telefono: string }>(clientes: T[], escrito: string): T | null {
  const digitos = escrito.replace(/\D/g, "");
  return digitos.length < 8 ? null : (clientes.find((c) => c.telefono.replace(/\D/g, "").endsWith(digitos)) ?? null);
}

// ---- A quién llamar

/** Por qué llamarlo, con lo más urgente primero. */
export function porQueLlamar(c: Cliente, ahora: Date, zona: string): TextoPaso[] {
  const motivos: Paso[] = [];
  if (c.paso?.tipo === "contestar") motivos.push(c.paso);
  if (c.recordatorio && c.recordatorio.cuando !== "futuro") motivos.push({ tipo: "recordatorio", ...c.recordatorio, fecha: c.seguimiento_fecha! });
  if (c.estancado) motivos.push({ tipo: "enfriado", dias: c.quieto });
  return motivos.flatMap((p) => textoPaso(p, ahora, zona) ?? []);
}

/** Los de hoy, los atrasados y los que se enfrían, en el orden de la lista. */
export const paraLlamar = (filas: FilaLista[]) => filas.filter((f) => f.filtros.includes("atencion"));

// ---- El archivo de Excel

const COLUMNAS: { titulo: string; de: (f: FilaLista) => CeldaExcel | false; solo?: "cerrado" | "perdido" }[] = [
  { titulo: "Nombre", de: (f) => f.c.nombre },
  { titulo: "Teléfono", de: (f) => f.telefono },
  { titulo: "Correo", de: (f) => f.email },
  { titulo: "De dónde vino", de: (f) => f.origen },
  { titulo: "Etapa", de: (f) => NOMBRE_ETAPA[f.c.etapa as Etapa] },
  { titulo: "Interés", de: (f) => f.c.interes && [NIVEL_INTERES[f.c.interes.nivel], razonesEnFrase(f.c.interes)].filter(Boolean).join(": ") },
  { titulo: "Qué busca", de: (f) => f.busca },
  { titulo: "Casa", de: (f) => f.casa && [f.casa.titulo, f.casa.aviso && `(${f.casa.aviso.toLowerCase()})`].filter(Boolean).join(" ") },
  { titulo: "Código", de: (f) => f.casa?.codigo },
  { titulo: "Lo que vale", de: (f) => vale(f) && numero(f.c.valor.monto) },
  { titulo: "Tu comisión", de: (f) => f.c.activo && f.valor?.comision && numero(f.c.comision.monto) },
  { titulo: "Moneda", de: (f) => vale(f) && enPalabras(f.c.valor.moneda) },
  { titulo: "Cada mes", de: (f) => vale(f) && (f.valor?.alMes ? "Sí" : "No") },
  { titulo: "Último contacto", de: (f) => f.contacto && `${f.contacto.texto} ${f.contacto.hace}` },
  { titulo: "Próximo paso", de: (f) => f.paso && [f.paso.texto, f.paso.detalle].filter(Boolean).join(", ") },
  { titulo: "Recordatorio", de: (f) => f.c.seguimiento_fecha && fechaDeExcel(f.c.seguimiento_fecha) },
  { titulo: "Casa que cerró", solo: "cerrado", de: (f) => f.cierre?.casa?.titulo },
  { titulo: "Cerró el", solo: "cerrado", de: (f) => f.cierre && fechaDeExcel(f.cierre.dia) },
  { titulo: "Precio final", solo: "cerrado", de: (f) => f.cierre?.precio && numero(Number(f.c.cierre_precio)) },
  { titulo: "Comisión ganada", solo: "cerrado", de: (f) => f.cierre?.comision && numero(Number(f.c.cierre_comision)) },
  { titulo: "Moneda del cierre", solo: "cerrado", de: (f) => (f.cierre?.precio || f.cierre?.comision) && enPalabras(monedaDe(f.c.cierre_moneda)) },
  { titulo: "Por qué se perdió", solo: "perdido", de: (f) => f.perdida?.motivo },
];
const vale = (f: FilaLista) => f.c.activo && f.c.valor.monto > 0;
const enPalabras = (m: Moneda) => (m === "CRC" ? "Colones" : "Dólares");
/** Con la coma en los decimales, que es como los lee Excel en español. */
const numero = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const fechaDeExcel = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** Las filas que se están viendo, para abrirlas en Excel. Solo lleva las columnas que aplican. */
export function paraExcel(filas: FilaLista[]): string {
  const columnas = COLUMNAS.filter((c) => !c.solo || filas.some((f) => f.c.etapa === c.solo));
  return listaExcel(
    columnas.map((c) => c.titulo),
    filas.map((f) => columnas.map((c) => c.de(f) || null)),
  );
}
