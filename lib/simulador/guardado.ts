// Lo que Probarla recuerda en el navegador (localStorage, por corredor): la prueba de hoy y las anteriores, un mes. Lógica pura: el
// componente solo lee y escribe el texto. Todo lo leído se valida y, si no cuadra, se descarta. Del cliente elegido solo se guarda
// el id.

import type { Intencion } from "../datos/tipos";
import { ESTADO_INICIAL, MAX_MENSAJES_SIMULACION, type EstadoSimulacion, type TurnoSimulado } from "./estado";
import { MOTIVOS, NADA, fraseResumen, resumenPrueba, type CalificacionRespuesta, type PlanGuardado } from "./calificar";
import type { Uso } from "./uso";

export const MAX_LINEAS_GUARDADAS = 60;
export const VIGENCIA_MS = 24 * 60 * 60 * 1000;
export const MAX_ANTERIORES = 10;
const VIGENCIA_ANTERIORES_MS = 30 * VIGENCIA_MS;

export const claveProbar = (corredorId: string) => `probar:${corredorId}:v1`;
export const claveAnteriores = (corredorId: string) => `probar:${corredorId}:antes:v1`;

type Opcion = TurnoSimulado["opciones"][number];

export const EN_LA_AGENDA = {
  propuesto: "Le ofreció horarios",
  agendado: "Agendó la visita (de prueba)",
  cancelado: "Canceló la visita (de prueba)",
  asistencia_confirmada: "Confirmó que va",
  respondido: "Le contestó sin agendar",
} as const;
export type AccionAgenda = keyof typeof EN_LA_AGENDA;
const accionValida = (x: unknown): { agenda?: AccionAgenda } => (typeof x === "string" && Object.hasOwn(EN_LA_AGENDA, x) ? { agenda: x as AccionAgenda } : {});

/** Una respuesta, con lo necesario para calificarla y para decir en qué se basó. `en`: a qué hora. */
export interface LineaRespuesta {
  tipo: "asistente";
  texto: string;
  id: string;
  /** Lo que escribió el cliente en ese turno. */
  pregunta: string;
  en?: number;
  entendio?: Intencion;
  uso?: Uso;
  /** Lo que hizo con la agenda de prueba. */
  agenda?: AccionAgenda;
  /** No saldría sola: quedaría para revisar. */
  porRevisar?: true;
  opciones?: Opcion[];
}

export type Linea =
  | { tipo: "cliente"; texto: string; en?: number }
  | LineaRespuesta
  | { tipo: "fotos"; fotos: TurnoSimulado["fotos"] }
  | { tipo: "aviso"; texto: string }
  | { tipo: "nota"; texto: string };

/** Lo que se recuerda de cada respuesta calificada (además de la calificación). */
export type CalificacionEnPrueba = CalificacionRespuesta & { plan?: PlanGuardado; frase?: string };
export type Calificaciones = Record<string, CalificacionEnPrueba | undefined>;

export interface PruebaGuardada {
  /** El cliente que habla (su id); null: uno nuevo. */
  quien: string | null;
  /** La casa por la que pregunta (su id). */
  casa: string | null;
  estado: EstadoSimulacion;
  lineas: Linea[];
  calificaciones: Calificaciones;
  nota: number | null;
}

export const PRUEBA_VACIA: PruebaGuardada = { quien: null, casa: null, estado: ESTADO_INICIAL, lineas: [], calificaciones: {}, nota: null };

/** Lo que se ve de un turno, en orden: lo que contestó, las fotos, el aviso que te llegaría y, si no contestó, por qué. */
export function lineasDeTurno(t: TurnoSimulado, pregunta: string, ultimoId: number, en: number, asistente: string): Linea[] {
  const textos = t.porRevisar ? [...t.respuestas, t.porRevisar] : t.respuestas;
  const respuestas = textos.map((texto, i): Linea => ({
    tipo: "asistente",
    texto,
    id: `r${ultimoId + i + 1}`,
    pregunta,
    en,
    ...(t.intencion ? { entendio: t.intencion } : {}),
    ...(t.uso ? { uso: t.uso } : {}),
    ...accionValida(t.accionAgenda),
    ...(texto === t.porRevisar ? { porRevisar: true as const } : {}),
    ...(t.opciones.length && i === 0 ? { opciones: t.opciones } : {}),
  }));
  const nota = t.error
    ? (t.motivoError ?? `${asistente} no pudo contestar y te la pasó a ti.`)
    : t.resultado === "sin_respuesta"
      ? `El chat ya es tuyo: ${asistente} no contesta hasta que se lo devuelvas.`
      : null;
  return [...respuestas, ...(t.fotos.length ? [{ tipo: "fotos" as const, fotos: t.fotos }] : []), ...t.avisos.map((texto) => ({ tipo: "aviso" as const, texto })), ...(nota ? [{ tipo: "nota" as const, texto: nota }] : [])];
}

const esObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const esTexto = (x: unknown): x is string => typeof x === "string";

function estadoValido(x: unknown): EstadoSimulacion | null {
  if (!esObj(x) || !Array.isArray(x.mensajes) || !Array.isArray(x.citas) || typeof x.escalada !== "boolean") return null;
  const mensajes: EstadoSimulacion["mensajes"] = [];
  for (const m of x.mensajes) {
    if (!esObj(m) || (m.direccion !== "entrante" && m.direccion !== "saliente") || !esTexto(m.autor) || !esTexto(m.contenido)) return null;
    const borrador = m.borrador === "pendiente" || m.borrador === "descartado" ? { borrador: m.borrador as "pendiente" | "descartado" } : {};
    mensajes.push({ direccion: m.direccion, autor: m.autor as EstadoSimulacion["mensajes"][number]["autor"], contenido: m.contenido, ...borrador });
  }
  const citas: EstadoSimulacion["citas"] = [];
  for (const c of x.citas) {
    if (!esObj(c) || !esTexto(c.id) || !esTexto(c.inicio) || !esTexto(c.fin) || !esTexto(c.estado)) return null;
    if (c.propiedad_id !== null && !esTexto(c.propiedad_id)) return null;
    citas.push({ id: c.id, inicio: c.inicio, fin: c.fin, estado: c.estado as EstadoSimulacion["citas"][number]["estado"], propiedad_id: c.propiedad_id });
  }
  return { mensajes: mensajes.slice(-MAX_MENSAJES_SIMULACION), citas, escalada: x.escalada };
}

const todos = <T,>(x: unknown, uno: (y: unknown) => T | null): T[] | null => {
  if (!Array.isArray(x)) return null;
  const lista = x.map(uno);
  return lista.some((y) => y === null) ? null : (lista as T[]);
};
const textoONada = (x: unknown) => x === null || esTexto(x);

function usoValido(x: unknown): Uso | null {
  if (!esObj(x) || typeof x.agenda !== "boolean" || typeof x.teLoPaso !== "boolean") return null;
  const casas = todos(x.casas, (c) =>
    esObj(c) && esTexto(c.id) && esTexto(c.codigo) && esTexto(c.titulo) && textoONada(c.zona) && typeof c.nombrada === "boolean"
      ? { id: c.id, codigo: c.codigo, titulo: c.titulo, zona: c.zona as string | null, nombrada: c.nombrada }
      : null,
  );
  const sabe = todos(x.sabe, (k) => (esObj(k) && esTexto(k.tema) && esTexto(k.respuesta) ? { tema: k.tema, respuesta: k.respuesta } : null));
  return casas && sabe ? { casas, sabe, agenda: x.agenda, teLoPaso: x.teLoPaso } : null;
}

const ENTENDIDAS: readonly Intencion[] = ["consulta_propiedad", "agendar_visita", "pasar_a_corredor", "otro"];

function lineaValida(x: unknown): Linea | null {
  if (!esObj(x)) return null;
  if (x.tipo === "fotos") {
    const fotos = todos(x.fotos, (f) => (esObj(f) && esTexto(f.url) && f.url.startsWith("https://") && esTexto(f.pie) ? { url: f.url, pie: f.pie } : null));
    return fotos && { tipo: "fotos", fotos };
  }
  if (!esTexto(x.texto)) return null;
  const en = typeof x.en === "number" && Number.isFinite(x.en) ? { en: x.en } : {};
  if (x.tipo === "cliente") return { tipo: "cliente", texto: x.texto, ...en };
  if (x.tipo === "aviso" || x.tipo === "nota") return { tipo: x.tipo, texto: x.texto };
  if (x.tipo !== "asistente" || !esTexto(x.id) || !esTexto(x.pregunta)) return null;
  const uso = x.uso === undefined ? undefined : usoValido(x.uso);
  const opciones = x.opciones === undefined ? undefined : todos(x.opciones, (o) => (esObj(o) && esTexto(o.id) && esTexto(o.titulo) && textoONada(o.detalle) ? { id: o.id, titulo: o.titulo, detalle: o.detalle as string | null } : null));
  if (uso === null || opciones === null) return null;
  const entendio = ENTENDIDAS.find((i) => i === x.entendio);
  return {
    tipo: "asistente",
    texto: x.texto,
    id: x.id,
    pregunta: x.pregunta,
    ...en,
    ...(entendio ? { entendio } : {}),
    ...(uso ? { uso } : {}),
    ...accionValida(x.agenda),
    ...(x.porRevisar === true ? { porRevisar: true as const } : {}),
    ...(opciones ? { opciones } : {}),
  };
}

function planValido(x: unknown): PlanGuardado | null {
  if (!esObj(x) || typeof x.irAAjustes !== "boolean") return null;
  const c = x.correccion;
  const k = x.conocimiento;
  if (c !== null && !(esObj(c) && esTexto(c.original) && esTexto(c.corregido))) return null;
  if (k !== null && !(esObj(k) && esTexto(k.tema) && esTexto(k.respuesta))) return null;
  if (x.duda !== null && !esTexto(x.duda)) return null;
  return {
    correccion: c === null ? null : { original: (c as Record<string, string>).original, corregido: (c as Record<string, string>).corregido },
    conocimiento: k === null ? null : { tema: (k as Record<string, string>).tema, respuesta: (k as Record<string, string>).respuesta },
    duda: x.duda as string | null,
    irAAjustes: x.irAAjustes,
  };
}

function calificacionValida(x: unknown): CalificacionEnPrueba | null {
  if (!esObj(x) || (x.valor !== "bien" && x.valor !== "mal")) return null;
  const r: CalificacionEnPrueba = { valor: x.valor };
  if (x.motivo !== undefined) {
    const m = MOTIVOS.find((o) => o.id === x.motivo);
    if (!m) return null;
    r.motivo = m.id;
  }
  if (x.ensenadas !== undefined) {
    if (typeof x.ensenadas !== "number" || !Number.isFinite(x.ensenadas) || x.ensenadas < 0) return null;
    r.ensenadas = x.ensenadas;
  }
  if (x.plan !== undefined) {
    const p = planValido(x.plan);
    if (!p) return null;
    r.plan = p;
  }
  if (x.frase !== undefined) {
    if (!esTexto(x.frase)) return null;
    r.frase = x.frase;
  }
  return r;
}

/** Recorta a las últimas líneas y deja solo las calificaciones de respuestas que siguen a la vista. */
export function recortarPrueba(p: PruebaGuardada): PruebaGuardada {
  const lineas = p.lineas.slice(-MAX_LINEAS_GUARDADAS);
  const ids = new Set(lineas.flatMap((l) => (l.tipo === "asistente" ? [l.id] : [])));
  const calificaciones: Calificaciones = {};
  for (const [id, c] of Object.entries(p.calificaciones)) if (c && ids.has(id)) calificaciones[id] = c;
  return { ...p, lineas, calificaciones };
}

export function serializarPrueba(p: PruebaGuardada, ahora: number): string {
  return JSON.stringify({ v: 1, en: ahora, ...recortarPrueba(p) });
}

const mismoDia = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** Una prueba guardada, con la hora de su último mensaje. */
export type PruebaAnterior = PruebaGuardada & { en: number };

/** Lo guardado, o null si no cuadra o es de hace más de un mes. */
function leerGuardada(x: unknown, ahora: number): PruebaAnterior | null {
  if (!esObj(x) || x.v !== 1 || typeof x.en !== "number" || !Number.isFinite(x.en)) return null;
  if (x.en > ahora + 60_000 || ahora - x.en > VIGENCIA_ANTERIORES_MS) return null;
  const estado = estadoValido(x.estado);
  const lineas = todos(x.lineas, lineaValida);
  if (!estado || !lineas || !esObj(x.calificaciones)) return null;
  const calificaciones: Calificaciones = {};
  for (const [id, c] of Object.entries(x.calificaciones)) {
    const v = calificacionValida(c);
    if (!v) return null;
    calificaciones[id] = v;
  }
  const nota = x.nota === null ? null : Number.isInteger(x.nota) && (x.nota as number) >= 1 && (x.nota as number) <= 5 ? (x.nota as number) : undefined;
  if (nota === undefined) return null;
  const id = (v: unknown) => (esTexto(v) ? v : null);
  return { ...recortarPrueba({ quien: id(x.quien), casa: id(x.casa), estado, lineas, calificaciones, nota }), en: x.en };
}

const deTexto = (texto: string | null | undefined): unknown => {
  try {
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
};
const sinHora = ({ en: _en, ...p }: PruebaAnterior): PruebaGuardada => p;
const esDeHoy = (en: number, ahora: number) => ahora - en <= VIGENCIA_MS && mismoDia(en, ahora);

/** La prueba de hoy, o null si no cuadra, es de otro día o tiene más de 24 h. */
export function leerPrueba(texto: string | null | undefined, ahora: number): PruebaGuardada | null {
  const p = leerGuardada(deTexto(texto), ahora);
  return p && esDeHoy(p.en, ahora) ? sinHora(p) : null;
}

/** Cada una se revisa por su cuenta: una dañada no se lleva a las demás. */
export function leerAnteriores(texto: string | null | undefined, ahora: number): PruebaAnterior[] {
  const x = deTexto(texto);
  return (Array.isArray(x) ? x : []).flatMap((y) => leerGuardada(y, ahora) ?? []).slice(0, MAX_ANTERIORES);
}

export const serializarAnteriores = (lista: PruebaAnterior[]) => JSON.stringify(lista.map((p) => ({ v: 1, ...p })));

/** Guarda la prueba que se deja, la más nueva primero. Una sin mensajes no vale la pena. */
export function sumarAnterior(lista: PruebaAnterior[], p: PruebaGuardada, en: number): PruebaAnterior[] {
  if (!p.lineas.length) return lista;
  return [{ ...recortarPrueba(p), en }, ...lista.filter((x) => x.en !== en)].slice(0, MAX_ANTERIORES);
}

/** Al abrir una de las anteriores, la que estaba queda en la lista. */
export const cambiarPor = (lista: PruebaAnterior[], abierta: PruebaAnterior, estaba: PruebaGuardada, en: number) =>
  sumarAnterior(
    lista.filter((p) => p.en !== abierta.en),
    estaba,
    en,
  );

/** Lo que se encuentra al abrir la pantalla: la de hoy sigue donde iba; la de otro día pasa a las anteriores. */
export function alAbrir(guardada: string | null, antes: string | null, ahora: number): { prueba: PruebaGuardada; anteriores: PruebaAnterior[] } {
  const anteriores = leerAnteriores(antes, ahora);
  const p = leerGuardada(deTexto(guardada), ahora);
  if (!p) return { prueba: PRUEBA_VACIA, anteriores };
  return esDeHoy(p.en, ahora) ? { prueba: sinHora(p), anteriores } : { prueba: PRUEBA_VACIA, anteriores: sumarAnterior(anteriores, sinHora(p), p.en) };
}

/** «6 mensajes · 2 bien, 1 por mejorar». */
export function resumenAnterior(p: PruebaGuardada): string {
  const n = p.lineas.filter((l) => l.tipo === "cliente").length;
  const r = resumenPrueba(p.calificaciones);
  return `${n} ${n === 1 ? "mensaje" : "mensajes"} · ${r.total ? fraseResumen(r) : "sin calificar"}`;
}

/** Número más alto de los ids `r<N>` de las respuestas, para que los nuevos no choquen. */
export function ultimoIdRespuesta(lineas: Linea[]): number {
  return lineas.reduce((m, l) => (l.tipo === "asistente" ? Math.max(m, Number(/^r(\d+)$/.exec(l.id)?.[1] ?? 0)) : m), 0);
}

/**
 * Lo que de verdad quedó guardado en el Cerebro con una respuesta no se deshace al cambiar de motivo:
 * el plan acumulado conserva correcciones, cosas que sabe y dudas. Solo "ir a Ajustes" es del último motivo.
 */
export function acumularPlan(antes: PlanGuardado | undefined, ahora: PlanGuardado): PlanGuardado {
  const a = antes ?? NADA;
  return {
    correccion: ahora.correccion ?? a.correccion,
    conocimiento: ahora.conocimiento ?? a.conocimiento,
    duda: ahora.duda ?? a.duda,
    irAAjustes: ahora.irAAjustes,
  };
}

/** Enlaces del resumen: uno por tipo, mientras alguna respuesta tenga algo guardado de ese tipo. */
export function enlacesCerebro(planes: PlanGuardado[]): { href: string; texto: string }[] {
  return [
    planes.some((p) => p.correccion) && { href: "/panel/cerebro?ver=contesta#correcciones", texto: "Ver correcciones" },
    planes.some((p) => p.conocimiento) && { href: "/panel/cerebro?ver=sabe", texto: "Ver lo que sabe" },
    planes.some((p) => p.duda) && { href: "/panel/cerebro#preguntas", texto: "Ver sus preguntas" },
  ].filter((e): e is { href: string; texto: string } => !!e);
}
