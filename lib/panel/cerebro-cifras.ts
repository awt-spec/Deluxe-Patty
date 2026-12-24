import { aUtc, fechaLocal, minutosLocales, sumarDias } from "../agenda/tiempo";
import { cuerpoDe, resumenCuerpo } from "./chat-reglas";
import { enCasillas, enTramo, rangoDe, type CambioEntre, type RangoConAntes, type Tramo } from "./periodos";
import { MINIMO_REVISADAS } from "./puesta";

// Qué hizo la asistente en un periodo y qué tan bien, contado de sus mensajes. Puro. La cuenta de "contestó" es la misma del
// Inicio: lo que le escribió a clientes (no al corredor) y sí salió.

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

// --- El periodo ----------------------------------------------------------------------------------------------------

export type PeriodoCerebro = "7" | "30" | "mes";
export const PERIODOS_CEREBRO: { valor: PeriodoCerebro; nombre: string; frase: string }[] = [
  { valor: "7", nombre: "7 días", frase: "en los últimos 7 días" },
  { valor: "30", nombre: "30 días", frase: "en los últimos 30 días" },
  { valor: "mes", nombre: "Este mes", frase: "este mes" },
];
/** El de la dirección; si no viene o no existe, 7 días: lo mismo que muestra el Inicio. */
export const leerPeriodoCerebro = (v: unknown): PeriodoCerebro => PERIODOS_CEREBRO.find((p) => p.valor === v)?.valor ?? "7";
export const frasePeriodo = (p: PeriodoCerebro) => PERIODOS_CEREBRO.find((x) => x.valor === p)!.frase;

export type RangoCerebro = Pick<RangoConAntes, "desde" | "hasta" | "antes" | "contra"> & { periodo: PeriodoCerebro };

export function rangoCerebro(periodo: PeriodoCerebro, ahora: Date, zona: string): RangoCerebro {
  if (periodo !== "7") {
    const { desde, hasta, antes, contra } = rangoDe(periodo, ahora, zona);
    return { periodo, desde, hasta, antes, contra };
  }
  const hoy = fechaLocal(ahora, zona);
  return {
    periodo,
    desde: aUtc(sumarDias(hoy, -6), 0, zona),
    hasta: ahora,
    antes: { desde: aUtc(sumarDias(hoy, -13), 0, zona), hasta: aUtc(sumarDias(hoy, -7), minutosLocales(ahora, zona), zona) },
    contra: "los 7 días anteriores",
  };
}

// --- Cada mensaje --------------------------------------------------------------------------------------------------

export interface MensajeLeido {
  id: string;
  conversacion_id: string;
  created_at: string;
  direccion: "entrante" | "saliente";
  autor: string;
  intencion: string | null;
  estado_borrador: string | null;
  estado_entrega: string | null;
}

export interface PersonaChat {
  nombre: string | null;
  telefono: string;
}

export interface MensajeConTexto extends MensajeLeido {
  tipo: string;
  contenido: string | null;
  cliente: PersonaChat | null;
}

/** El mensaje en una línea, como en la lista de chats: "Foto: la cocina", "Nota de voz: ¿a qué hora?". */
export const enBreve = (m: Pick<MensajeConTexto, "tipo" | "direccion" | "contenido">) => resumenCuerpo(cuerpoDe(m));

/** La mandó sola, la aprobó igual, la corrigió, no la mandó, o espera que la revisen. */
export type ComoSalio = "sola" | "igual" | "corregida" | "no_mandada" | "espera";

const POR_ESTADO: Record<string, ComoSalio> = { aprobado: "igual", corregido: "corregida", descartado: "no_mandada", pendiente: "espera" };

/** Cómo salió algo que escribió la asistente; null si lo escribió otro. */
export function comoSalio(m: Pick<MensajeLeido, "autor" | "direccion" | "estado_borrador">): ComoSalio | null {
  if (m.autor !== "asistente" || m.direccion !== "saliente") return null;
  return m.estado_borrador === null ? "sola" : (POR_ESTADO[m.estado_borrador] ?? null);
}

const fallo = (m: Pick<MensajeLeido, "estado_entrega">) => m.estado_entrega === "fallido";
const SALIO = new Set<ComoSalio | null>(["sola", "igual", "corregida"]);
/** Le contestó al cliente: salió y no falló. */
export const contesto = (m: MensajeLeido) => SALIO.has(comoSalio(m)) && !fallo(m);

// --- Cuánto tarda --------------------------------------------------------------------------------------------------

const porFecha = <T extends { created_at: string }>(a: T, b: T) => Date.parse(a.created_at) - Date.parse(b.created_at);

function porChat<T extends MensajeLeido>(mensajes: T[]): Map<string, T[]> {
  const chats = new Map<string, T[]>();
  for (const m of mensajes) {
    const lista = chats.get(m.conversacion_id);
    if (lista) lista.push(m);
    else chats.set(m.conversacion_id, [m]);
  }
  for (const lista of chats.values()) lista.sort(porFecha);
  return chats;
}

/** Lo que esperó el cliente por cada respuesta de la asistente, desde su primer mensaje sin contestar (id de la respuesta → ms). */
export function esperasDe(mensajes: MensajeLeido[]): Map<string, number> {
  const esperas = new Map<string, number>();
  for (const chat of porChat(mensajes).values()) {
    let desde: number | null = null;
    for (const m of chat) {
      if (m.direccion === "entrante") desde ??= Date.parse(m.created_at);
      else if (contesto(m)) {
        if (desde !== null) esperas.set(m.id, Date.parse(m.created_at) - desde);
        desde = null;
      } else if (m.autor === "corredor" && !fallo(m)) desde = null;
    }
  }
  return esperas;
}

export function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const medio = v.length >> 1;
  return v.length % 2 ? v[medio]! : (v[medio - 1]! + v[medio]!) / 2;
}

/** "14 min", "2 h 5 min", "3 días". */
export function duracion(ms: number): string {
  const min = Math.round(ms / MINUTO);
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  if (ms >= DIA) {
    const dias = Math.round(ms / DIA);
    return `${dias} ${dias === 1 ? "día" : "días"}`;
  }
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

/** Cuánto más rápido o más lento contesta que en el tramo anterior; null si antes no hubo con qué comparar. */
export function cuantoCambioLaEspera(actual: number | null, antes: number | null, contra: string): CambioEntre | null {
  if (actual === null || antes === null) return null;
  const que = `que ${contra}`;
  const diferencia = Math.abs(actual - antes);
  if (diferencia < MINUTO) return { texto: "igual", tono: "igual", contra: que };
  return { texto: `${duracion(diferencia)} más ${actual < antes ? "rápido" : "lento"}`, tono: actual < antes ? "bien" : "mal", contra: que };
}

// --- Las cuentas ---------------------------------------------------------------------------------------------------

export interface CuentaPatty {
  /** Mensajes que le mandó a clientes y no fallaron: solas + iguales + corregidas. */
  contestados: number;
  solas: number;
  iguales: number;
  corregidas: number;
  noMandadas: number;
  noLlegaron: number;
  /** Aprobadas, corregidas o no mandadas por el corredor. */
  revisadas: number;
  /** Consultas de clientes que le pasó al corredor. */
  paso: number;
  /** `mitad`: la mitad de las veces tardó menos que eso. Lo de más de un día no entra: suele ser que nadie estaba. */
  tarda: { mitad: number | null; veces: number; masDeUnDia: number };
}

export function contarPatty(mensajes: MensajeLeido[], tramo: Tramo): CuentaPatty {
  const c: CuentaPatty = { contestados: 0, solas: 0, iguales: 0, corregidas: 0, noMandadas: 0, noLlegaron: 0, revisadas: 0, paso: 0, tarda: { mitad: null, veces: 0, masDeUnDia: 0 } };
  const esperas = esperasDe(mensajes);
  const tiempos: number[] = [];
  for (const m of mensajes) {
    if (!enTramo(m.created_at, tramo)) continue;
    if (m.direccion === "entrante" && m.intencion === "pasar_a_corredor") c.paso++;
    const salio = comoSalio(m);
    if (!salio) continue;
    if (salio === "no_mandada") c.noMandadas++;
    if (!SALIO.has(salio)) continue;
    if (fallo(m)) {
      c.noLlegaron++;
      continue;
    }
    c.contestados++;
    if (salio === "sola") c.solas++;
    else if (salio === "igual") c.iguales++;
    else c.corregidas++;
    const espera = esperas.get(m.id);
    if (espera === undefined) continue;
    if (espera > DIA) c.tarda.masDeUnDia++;
    else tiempos.push(espera);
  }
  c.revisadas = c.iguales + c.corregidas + c.noMandadas;
  c.tarda = { ...c.tarda, mitad: mediana(tiempos), veces: tiempos.length };
  return c;
}

export interface CasillaPatty {
  clave: string;
  corta: string;
  larga: string;
  solas: number;
  iguales: number;
  corregidas: number;
}

/** Lo contestado por día (o por semana, si el tramo es largo), separado por cómo salió. */
export function porDia(mensajes: MensajeLeido[], tramo: Tramo, zona: string): { paso: "dia" | "semana" | "mes"; casillas: CasillaPatty[] } {
  const salieron = mensajes.filter(contesto);
  const de = (que: ComoSalio) => enCasillas(salieron.filter((m) => comoSalio(m) === que).map((m) => ({ cuando: m.created_at })), tramo, zona);
  const [solas, iguales, corregidas] = [de("sola"), de("igual"), de("corregida")];
  return {
    paso: solas.paso,
    casillas: solas.casillas.map((c, i) => ({
      clave: c.clave,
      corta: c.corta,
      larga: c.larga,
      solas: c.valor,
      iguales: iguales.casillas[i]!.valor,
      corregidas: corregidas.casillas[i]!.valor,
    })),
  };
}

export type Intencion = "consulta_propiedad" | "agendar_visita" | "pasar_a_corredor" | "otro";
/** De qué trata lo que preguntó el cliente, según lo entendió la asistente al recibirlo. */
export const INTENCIONES: Record<Intencion, string> = {
  consulta_propiedad: "Por una casa",
  agendar_visita: "Por una visita",
  pasar_a_corredor: "Algo que te toca a ti",
  otro: "Otra cosa",
};
export const esIntencion = (i: string | null): i is Intencion => i !== null && Object.hasOwn(INTENCIONES, i);

/** De qué preguntan los clientes, de lo más a lo menos; solo lo que hubo. «Otra cosa» va al final: es lo que quedó sin tema. */
export function preguntasDe(mensajes: MensajeLeido[], tramo: Tramo): { clave: Intencion; nombre: string; cuantas: number }[] {
  const cuenta = new Map<Intencion, number>();
  for (const m of mensajes) if (m.direccion === "entrante" && esIntencion(m.intencion) && enTramo(m.created_at, tramo)) cuenta.set(m.intencion, (cuenta.get(m.intencion) ?? 0) + 1);
  return (Object.keys(INTENCIONES) as Intencion[])
    .map((clave) => ({ clave, nombre: INTENCIONES[clave], cuantas: cuenta.get(clave) ?? 0 }))
    .filter((x) => x.cuantas > 0)
    .sort((a, b) => Number(a.clave === "otro") - Number(b.clave === "otro") || b.cuantas - a.cuantas);
}

/** Cuántas de las que revisó el corredor salieron tal cual. Con pocas no se da porcentaje: 1 de 2 no es "50 %". */
export function sinCambios(c: Pick<CuentaPatty, "iguales" | "corregidas" | "noMandadas">): { pct: number | null; revisadas: number; texto: string; pocas: boolean } {
  const revisadas = c.iguales + c.corregidas + c.noMandadas;
  const pocas = revisadas < MINIMO_REVISADAS;
  return { pct: pocas ? null : Math.round((c.iguales / revisadas) * 100), revisadas, texto: revisadas ? `${c.iguales} de ${revisadas}` : "Ninguna", pocas };
}

// --- La lista ------------------------------------------------------------------------------------------------------

export interface CitaDePatty {
  id: string;
  created_at: string;
  inicio: string;
  estado: string;
  conversacion_id: string;
  cliente: PersonaChat | null;
  casa: string | null;
}

export interface Hecho {
  id: string;
  /** "paso": le pasó la consulta al corredor. "visita": la agendó. */
  que: ComoSalio | "paso" | "visita";
  cuando: string;
  conversacionId: string;
  cliente: PersonaChat | null;
  /** Lo último que le había dicho el cliente, en una línea. */
  dijo: string | null;
  /** Lo que escribió ella, en una línea; vacío en "paso" y "visita". */
  texto: string;
  /** Lo que esperó el cliente, en ms; null si no contestaba nada. */
  tardo: number | null;
  /** Cuenta como contestado (salió y le llegó). */
  contesto: boolean;
  noLlego: boolean;
  cita?: { id: string; inicio: string; estado: string; casa: string | null };
}

/** En qué listas sale: cada cifra del Resumen abre justo lo que contó. */
export const listasDe = (h: Hecho): string[] => (h.noLlego ? ["no_llego"] : h.contesto ? [h.que, "contesto"] : [h.que]);

/** Lo que hizo en el tramo, de lo más nuevo a lo más viejo. `mensajes` puede traer lo anterior, para saber qué le habían dicho. */
export function hechosDe(mensajes: MensajeConTexto[], citas: CitaDePatty[], tramo: Tramo): Hecho[] {
  const hechos: Hecho[] = [];
  const esperas = esperasDe(mensajes);
  for (const chat of porChat(mensajes).values()) {
    let dijo: string | null = null;
    for (const m of chat) {
      const suya = comoSalio(m);
      const paso = m.direccion === "entrante" && m.intencion === "pasar_a_corredor";
      if ((suya || paso) && enTramo(m.created_at, tramo))
        hechos.push({
          id: m.id,
          que: suya ?? "paso",
          cuando: m.created_at,
          conversacionId: m.conversacion_id,
          cliente: m.cliente,
          dijo: suya ? dijo : enBreve(m),
          texto: suya ? enBreve(m) : "",
          tardo: esperas.get(m.id) ?? null,
          contesto: contesto(m),
          // Una respuesta que todavía espera no falló: no ha salido.
          noLlego: SALIO.has(suya) && fallo(m),
        });
      if (m.direccion === "entrante") dijo = enBreve(m);
    }
  }
  for (const c of citas)
    if (enTramo(c.created_at, tramo))
      hechos.push({
        id: c.id,
        que: "visita",
        cuando: c.created_at,
        conversacionId: c.conversacion_id,
        cliente: c.cliente,
        dijo: null,
        texto: "",
        tardo: null,
        contesto: false,
        noLlego: false,
        cita: { id: c.id, inicio: c.inicio, estado: c.estado, casa: c.casa },
      });
  return hechos.sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
}
