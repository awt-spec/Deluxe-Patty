import { CATEGORIAS, categoriaDeTema } from "@/app/panel/cerebro/resumen";
import { leerTemaUbicacion } from "../sitio/ubicacion";
import { esUbicacion, type EstadoSaber } from "./cerebro";
import type { PersonaChat } from "./cerebro-cifras";
import { paraBuscar } from "./formato-panel";
import { problemasDeCasa, type CasaParaRevisar } from "./herramientas-patty";

// Lo guardado en `conocimiento` como se ve en el Cerebro: las preguntas para el corredor, lo que sabe y lo que se le pidió olvidar;
// y lo que le falta de las casas para poder contestar. Puro.

export interface FilaConocimiento {
  id: string;
  tema: string;
  respuesta: string | null;
  estado: EstadoSaber;
  origen: string;
  veces: number;
  created_at: string;
  updated_at: string;
  conversacion_id: string | null;
  cliente: PersonaChat | null;
}

export interface CasaDelSaber {
  id: string;
  codigo: string;
  titulo: string;
  zona: string | null;
}

export interface PreguntaParaTi {
  id: string;
  tema: string;
  veces: number;
  desde: string;
  conversacionId: string | null;
  cliente: PersonaChat | null;
  /** «¿Dónde queda esta casa?»: se contesta eligiendo la zona. `casa` null: ya no está en Mis casas. */
  ubicacion: { codigo: string; titulo: string; sitio: string; opciones: string[]; casa: CasaDelSaber | null } | null;
}

export interface CosaSabida {
  id: string;
  tema: string;
  respuesta: string;
  grupo: string;
  /** Se lo enseñaste, contestaste una pregunta de un cliente, o es la zona de una casa. */
  origen: "tu" | "cliente" | "casa";
  cambiado: string;
  /** Las más recientes son las que tiene a mano al contestar. */
  enUso: boolean;
  casaId: string | null;
}

/** Al contestar, la asistente recibe las 60 cosas cambiadas más recientemente y las 8 últimas correcciones (lib/asistente/procesar.ts). */
export const MAX_AL_CONTESTAR = 60;
export const CORRECCIONES_EN_USO = 8;

const reciente = (a: FilaConocimiento, b: FilaConocimiento) => Date.parse(b.updated_at) - Date.parse(a.updated_at);
const nombreGrupo = (tema: string, respuesta: string | null, deUnaCasa: boolean) => CATEGORIAS.find((c) => c.clave === (deUnaCasa ? "casas" : categoriaDeTema(tema, respuesta)))!.nombre;

export function repartirSaber(filas: FilaConocimiento[], casas: CasaDelSaber[]): { preguntas: PreguntaParaTi[]; sabe: CosaSabida[]; olvidadas: CosaSabida[] } {
  const porCodigo = new Map(casas.map((c) => [c.codigo.toUpperCase(), c]));
  const casaDe = (tema: string) => {
    const u = leerTemaUbicacion(tema);
    return u && { ...u, casa: porCodigo.get(u.codigo) ?? null };
  };
  const codigos = [...porCodigo.keys()];
  const cosa = (f: FilaConocimiento, i: number): CosaSabida => {
    const u = casaDe(f.tema);
    return {
      id: f.id,
      tema: u ? `Dónde queda ${u.casa?.titulo ?? u.titulo}` : f.tema,
      respuesta: f.respuesta ?? "",
      grupo: u ? "Zonas" : nombreGrupo(f.tema, f.respuesta, codigos.some((c) => f.tema.toUpperCase().includes(c))),
      origen: u ? "casa" : f.origen === "duda" ? "cliente" : "tu",
      cambiado: f.updated_at,
      enUso: i < MAX_AL_CONTESTAR,
      casaId: u?.casa?.id ?? null,
    };
  };
  const preguntas = filas
    .filter((f) => f.estado === "pendiente")
    .map((f): PreguntaParaTi => ({ id: f.id, tema: f.tema, veces: f.veces, desde: f.created_at, conversacionId: f.conversacion_id, cliente: f.cliente, ubicacion: casaDe(f.tema) }))
    .sort((a, b) => Number(!!a.ubicacion) - Number(!!b.ubicacion) || b.veces - a.veces || Date.parse(a.desde) - Date.parse(b.desde));
  return {
    preguntas,
    sabe: filas.filter((f) => f.estado === "activo").sort(reciente).map(cosa),
    olvidadas: filas.filter((f) => f.estado === "archivado" && !esUbicacion(f.tema)).sort(reciente).map(cosa),
  };
}

export interface HuecoDeCasa {
  id: string;
  codigo: string;
  titulo: string;
  falta: string[];
}

/** Lo que les falta a las casas en oferta para contestar sin preguntarte: la misma cuenta de Mis casas (mejorar las fotos no cuenta). */
export function huecosDeCasas(casas: CasaParaRevisar[]): HuecoDeCasa[] {
  return casas
    .filter((c) => c.estado === "activa" || c.estado === "reservada")
    .map((c) => ({ id: c.id, codigo: c.codigo, titulo: c.titulo, falta: problemasDeCasa({ ...c, mejoradas: Math.max(1, c.mejoradas) }, false) }))
    .filter((c) => c.falta.length > 0)
    .sort((a, b) => b.falta.length - a.falta.length);
}

/** Las casas por completar con la zona por confirmar de primero: con ella sabe a qué distancia queda de tus otras visitas. */
export function conZonaPorConfirmar(huecos: HuecoDeCasa[], preguntas: PreguntaParaTi[]): HuecoDeCasa[] {
  const sinZona = preguntas.flatMap((p) => p.ubicacion?.casa ?? []);
  const deSuZona = new Set(sinZona.map((c) => c.id));
  const falta = (id: string) => huecos.find((h) => h.id === id)?.falta ?? [];
  return [...sinZona.map(({ id, codigo, titulo }) => ({ id, codigo, titulo, falta: ["Zona por confirmar", ...falta(id)] })), ...huecos.filter((h) => !deSuZona.has(h.id))];
}

export interface Idea {
  clave: string;
  nombre: string;
  tema: string;
  /** Un ejemplo de respuesta, para la caja vacía. */
  ejemplo: string;
  /** Con qué palabras se nota que ya lo sabe. */
  sena: RegExp;
  /** No se lo contesta a los clientes: te lo pasa a ti. */
  teToca?: true;
}

/** Lo que casi siempre preguntan los clientes. */
export const IDEAS: readonly Idea[] = [
  { clave: "mascotas", nombre: "Mascotas", tema: "¿Aceptan mascotas en los alquileres?", ejemplo: "Sí, perros pequeños, con un depósito extra de un mes.", sena: /mascota|perr|gato/ },
  { clave: "parqueo", nombre: "Parqueo", tema: "¿Cuántos parqueos tienen las casas?", ejemplo: "La mayoría tiene dos. Si la ficha no lo dice, lo confirmo.", sena: /parqueo|cochera|estacionamiento/ },
  { clave: "pagos", nombre: "Formas de pago", tema: "¿Qué formas de pago aceptan?", ejemplo: "Transferencia o crédito bancario. Para apartar la casa se pide una reserva.", sena: /formas? de pago|transferencia|reserva|parte de pago/ },
  { clave: "bancos", nombre: "Financiamiento", tema: "¿Con qué bancos trabajan para financiar?", ejemplo: "Con cualquier banco público o privado. Le recomiendo a un ejecutivo de confianza.", sena: /banco|financ|credito|prima/ },
  { clave: "visitas", nombre: "Horarios de visita", tema: "¿Se puede ver la casa el fin de semana?", ejemplo: "Sí, los sábados en la mañana, siempre con cita.", sena: /horario|fin de semana|sabado|domingo/ },
  { clave: "zonas", nombre: "Zonas", tema: "¿En qué zonas trabajan?", ejemplo: "Escazú, Santa Ana, Lindora y alrededores.", sena: /zonas trabaj|que zonas/ },
  { clave: "alquilar", nombre: "Requisitos para alquilar", tema: "¿Qué se necesita para alquilar?", ejemplo: "Cédula o pasaporte, constancia de salario y un mes de depósito.", sena: /para alquilar|requisitos/ },
  { clave: "traspaso", nombre: "Gastos de traspaso", tema: "¿Cuánto son los gastos de traspaso?", ejemplo: "Rondan entre 3,5 % y 4 % del valor y se reparten entre las dos partes.", sena: /traspaso|gastos de cierre|escritura/ },
  { clave: "extranjeros", nombre: "Extranjeros", tema: "¿Un extranjero puede comprar?", ejemplo: "Sí, con los mismos derechos y sin ser residente.", sena: /extranjer|residen/ },
  { clave: "comisiones", nombre: "Comisiones", tema: "", ejemplo: "", sena: /comision|honorarios/, teToca: true },
];

/** Las ideas con lo que ya sabe marcado y al final. */
export function ideasConEstado(temas: string[]): { clave: string; nombre: string; tema: string; ejemplo: string; teToca: boolean; yaSabe: boolean }[] {
  const planos = temas.map(paraBuscar);
  return IDEAS.map(({ clave, nombre, tema, ejemplo, sena, teToca }) => ({ clave, nombre, tema, ejemplo, teToca: !!teToca, yaSabe: planos.some((t) => sena.test(t)) })).sort(
    (a, b) => Number(a.yaSabe) - Number(b.yaSabe),
  );
}
