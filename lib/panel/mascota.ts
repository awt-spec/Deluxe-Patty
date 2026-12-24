// Reglas puras de Patty flotante (la mascota de la computadora, app/panel/patty-mascota.tsx): en qué estado está,
// dónde puede estar en la pantalla y qué se recuerda en el navegador. Sin DOM, para probarlo sin navegador.

export type EstadoMascota = "quieta" | "avisando" | "contenta" | "pensando" | "durmiendo";

/** Sin tocar nada durante este tiempo, se duerme. */
export const SUENO_INACTIVO_MS = 5 * 60 * 1000;
/** De noche se duerme antes: se despierta con el ratón y vuelve a dormirse en cuanto lo deja. */
export const SUENO_NOCHE_MS = 20 * 1000;
export const HORA_DORMIR = 21;
export const HORA_DESPERTAR = 6;
/** Cuánto dura el brinco de alegría. */
export const CONTENTA_MS = 2200;
/** Cuánto se queda el globo "2 clientes te esperan"; después, solo el número. */
export const GLOBO_MS = 8000;

export type EntradaEstado = {
  /** Clientes que esperan (el número verde del menú). */
  pendientes: number;
  /** El corredor cerró el globo cuando había este número de clientes (0 = no lo cerró). */
  descartadoEn: number;
  /** El chat de Patty está esperando la respuesta de la IA. */
  pensando: boolean;
  /** Acaba de contestar el chat o de cerrarse el globo. */
  contenta: boolean;
  /** Milisegundos desde la última actividad del corredor en la página. */
  inactivoMs: number;
  /** Es de noche en la zona del corredor. */
  noche: boolean;
};

/** ¿Se ve el globo "N clientes te esperan"? Vuelve cuando el número sube por encima de lo que se cerró. */
export function hayAviso(pendientes: number, descartadoEn: number): boolean {
  return pendientes > 0 && pendientes > descartadoEn;
}

/** En Chats y en Revisar ya está viendo quién espera, y es adonde lleva el globo: ahí sobra. */
export const yaVeQuienEspera = (ruta: string): boolean => /^\/panel\/(conversaciones|revisar)(\/|$)/.test(ruta);

/** Lo que el globo ya cerrado debe recordar: si los clientes bajan, se reinicia (el próximo aviso sí se ve). */
export function descarteTrasCambio(pendientes: number, descartadoEn: number): number {
  return pendientes < descartadoEn ? pendientes : descartadoEn;
}

export const umbralSueno = (noche: boolean) => (noche ? SUENO_NOCHE_MS : SUENO_INACTIVO_MS);

/** El estado de Patty. Prioridad: pensando, contenta, avisando, durmiendo, quieta. */
export function estadoMascota(e: EntradaEstado): EstadoMascota {
  if (e.pensando) return "pensando";
  if (e.contenta) return "contenta";
  if (hayAviso(e.pendientes, e.descartadoEn)) return "avisando";
  if (e.inactivoMs >= umbralSueno(e.noche)) return "durmiendo";
  return "quieta";
}

/** ¿Se mueve? Sin movimiento si el corredor pidió menos animación o la pestaña no se ve (la expresión sí cambia). */
export function conAnimacion(reducido: boolean, pestanaVisible: boolean): boolean {
  return !reducido && pestanaVisible;
}

/** La hora (0–23) en la zona dada; si la zona no existe, la de Costa Rica. */
export function horaEnZona(ahora: Date, zona: string): number {
  const probar = (z: string) => {
    const h = new Intl.DateTimeFormat("en-US", { timeZone: z, hour: "numeric", hourCycle: "h23" }).format(ahora);
    const n = Number(h);
    return Number.isFinite(n) ? n % 24 : null;
  };
  try {
    const n = probar(zona);
    if (n !== null) return n;
  } catch {
    // Una zona mal escrita en la ficha del corredor: se usa la de Costa Rica.
  }
  return probar("America/Costa_Rica") ?? 12;
}

/** De 21:00 a 6:00 en la zona del corredor. */
export function esDeNoche(ahora: Date, zona: string): boolean {
  const h = horaEnZona(ahora, zona);
  return h >= HORA_DORMIR || h < HORA_DESPERTAR;
}

export const textoAviso = (n: number) => (n === 1 ? "1 cliente te espera" : `${n} clientes te esperan`);

// ---- Dónde está ----

export const TAM_MASCOTA = 64;
export const MARGEN_MASCOTA = 16;
/** El ancho de la pestaña en que se recoge junto al borde: cabe en el margen libre de las pantallas (32 px, o 22 en las angostas). */
export const anchoRecogida = (ancho: number) => (ancho >= 1200 ? 30 : 21);

export type Lado = "izq" | "der";
/** Posición guardada: el borde donde está pegada y qué tan abajo (0 arriba, 1 abajo, del recorrido posible). */
export type PosicionMascota = { lado: Lado; y: number };
export type Limites = { minX: number; maxX: number; minY: number; maxY: number };

/**
 * Hasta dónde puede ir Patty: dentro de la ventana, con margen y sin tapar el menú de la izquierda (`lateral` = su
 * ancho en px; 0 si no se ve) ni la barra de arriba (`arriba` = dónde termina).
 */
export function limitesMascota(ancho: number, alto: number, lateral: number, { arriba = 0, tam = TAM_MASCOTA, margen = MARGEN_MASCOTA } = {}): Limites {
  const minX = Math.max(0, lateral) + margen;
  const maxX = Math.max(minX, ancho - tam - margen);
  const minY = Math.max(0, arriba) + margen;
  const maxY = Math.max(minY, alto - tam - margen);
  return { minX, maxX, minY, maxY };
}

const entre = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Deja un punto (esquina de arriba a la izquierda de Patty) dentro de los límites. */
export function acotar(x: number, y: number, l: Limites): { x: number; y: number } {
  return { x: entre(x, l.minX, l.maxX), y: entre(y, l.minY, l.maxY) };
}

/** Al soltarla se pega al borde izquierdo o derecho, el que le quede más cerca. */
export function pegarAlBorde(x: number, l: Limites): Lado {
  return x - l.minX < l.maxX - x ? "izq" : "der";
}

/** De la posición guardada a píxeles (siempre dentro de los límites actuales: sirve al cambiar el tamaño de la ventana). */
export function aPixeles(p: PosicionMascota, l: Limites): { x: number; y: number } {
  return { x: p.lado === "izq" ? l.minX : l.maxX, y: l.minY + entre(p.y, 0, 1) * (l.maxY - l.minY) };
}

/** De píxeles (donde se soltó) a lo que se guarda: borde más cercano y altura relativa. */
export function desdePixeles(x: number, y: number, l: Limites): PosicionMascota {
  const p = acotar(x, y, l);
  const recorrido = l.maxY - l.minY;
  return { lado: pegarAlBorde(p.x, l), y: recorrido > 0 ? (p.y - l.minY) / recorrido : 1 };
}

/** Con las flechas (y Inicio o Fin) se mueve sin arrastrarla; null si la tecla no la mueve. */
export function moverConTecla(p: PosicionMascota, tecla: string): PosicionMascota | null {
  const y = (n: number): PosicionMascota => ({ lado: p.lado, y: Math.round(entre(n, 0, 1) * 100) / 100 });
  if (tecla === "ArrowUp") return y(p.y - 0.1);
  if (tecla === "ArrowDown") return y(p.y + 0.1);
  if (tecla === "Home") return y(0);
  if (tecla === "End") return y(1);
  if (tecla === "ArrowLeft") return { ...p, lado: "izq" };
  if (tecla === "ArrowRight") return { ...p, lado: "der" };
  return null;
}

const AIRE = 8;

/** El lugar que ocupa entera: con el número, que le sobresale hacia adentro y arriba, y sin dejarle un texto pegado. */
export function cajaEntera({ x, y }: { x: number; y: number }, lado: Lado): { x: number; y: number; ancho: number; alto: number } {
  return { x: lado === "der" ? x - AIRE : x, y: y - AIRE, ancho: TAM_MASCOTA + AIRE, alto: TAM_MASCOTA + 2 * AIRE };
}

const GLOBO = { ancho: 210, alto: 46 };
/** El globo sale encima de ella; muy arriba no cabe entre ella y la barra, y sale debajo. */
export const globoArriba = (y: number, minY: number): boolean => y - minY > GLOBO.alto + AIRE;

/** El lugar que ocupa el globo: del lado de su borde hacia adentro. */
export function cajaGlobo({ x, y }: { x: number; y: number }, lado: Lado, minY: number): { x: number; y: number; ancho: number; alto: number } {
  return { x: lado === "der" ? x + TAM_MASCOTA - GLOBO.ancho : x, y: globoArriba(y, minY) ? y - GLOBO.alto - AIRE : y + TAM_MASCOTA + AIRE, ...GLOBO };
}

/** Cuánto lleva quieta la pantalla para que salga el globo: lo que llega tarde (una lista, una foto) le podría quedar debajo. */
export const QUIETA_MS = 900;

/** Con la misma medida que ella: si taparía un botón o un texto, no hay globo y queda el número. Para salir espera a que la pantalla cargue y se quede quieta; para quitarse, no espera. */
export const cabeElGlobo = (p: { abierto: boolean; tapa: boolean; cargando: boolean; quietaMs: number }): boolean => !p.tapa && (p.abierto || (!p.cargando && p.quietaMs >= QUIETA_MS));

export type Puesto = "entera" | "recogida" | "aparte";

/**
 * Nunca encima de un botón o de un texto: entera si en su lugar no tapa nada; si tapa, recogida en una pestaña del ancho del
 * margen (al acercarse sale entera); y si ni ahí cabe, se aparta hasta que haya lugar.
 */
export function puestoDe(tapa: { entera: () => boolean; recogida: () => boolean }): Puesto {
  if (!tapa.entera()) return "entera";
  return tapa.recogida() ? "aparte" : "recogida";
}

export const POSICION_INICIAL: PosicionMascota = { lado: "der", y: 0.9 };

// ---- Lo que se recuerda en este navegador ----

export const CLAVE_MASCOTA = "patty-mascota";
/** `avisado`: con cuántos clientes esperando ya salió el globo, y qué día. */
export type PreferenciaMascota = { oculta: boolean; posicion: PosicionMascota; avisado?: { n: number; dia: string } };

/** Con cuántos clientes ya se avisó hoy: con ese número o menos, el globo no vuelve a salir (ni al recargar). */
export const avisadoHoy = (p: PreferenciaMascota, dia: string): number => (p.avisado?.dia === dia ? p.avisado.n : 0);

function avisadoValido(v: unknown): PreferenciaMascota["avisado"] {
  if (typeof v !== "object" || v === null) return undefined;
  const { n, dia } = v as Record<string, unknown>;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && typeof dia === "string" ? { n, dia } : undefined;
}

/** Valida lo leído del navegador (puede venir de una versión vieja o de una edición a mano); null si no sirve. */
export function preferenciaValida(v: unknown): PreferenciaMascota | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.oculta !== "boolean") return null;
  const p = o.posicion;
  if (typeof p !== "object" || p === null || Array.isArray(p)) return null;
  const q = p as Record<string, unknown>;
  if (q.lado !== "izq" && q.lado !== "der") return null;
  if (typeof q.y !== "number" || !Number.isFinite(q.y)) return null;
  const avisado = avisadoValido(o.avisado);
  return { oculta: o.oculta, posicion: { lado: q.lado, y: entre(q.y, 0, 1) }, ...(avisado ? { avisado } : {}) };
}
