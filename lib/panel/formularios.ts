import { aUtc, minutosDe, type FechaLocal } from "../agenda/tiempo";
import { precioIncreible } from "../crm/cierre";
import { NO_ENTENDI_MONTO, centavos, cifraAmbigua, leerCifra, leerPorcentaje } from "../crm/dinero";
import { LIMITES, limpiarTexto, textoLibre } from "./texto-libre";
import { zonaParaGuardar } from "../sitio/ubicacion";
import type { Foto } from "../datos/tipos";

// Lectura y validación de los formularios del panel. Funciones puras: las server actions solo guardan
// lo que sale de aquí.

export type Validado<T> = { ok: true; valor: T } | { ok: false; motivo: string };

const TIPOS = ["casa", "apartamento", "lote", "local", "oficina", "finca", "otro"] as const;
const OPERACIONES = ["venta", "alquiler"] as const;
const ESTADOS = ["activa", "reservada", "vendida", "alquilada", "inactiva"] as const;
const MONEDAS = ["USD", "CRC"] as const;

export const ETIQUETA_TIPO: Record<(typeof TIPOS)[number], string> = {
  casa: "Casa",
  apartamento: "Apartamento",
  lote: "Lote",
  local: "Local",
  oficina: "Oficina",
  finca: "Finca",
  otro: "Otro",
};

export const ETIQUETA_ESTADO: Record<(typeof ESTADOS)[number], string> = {
  activa: "Activa",
  reservada: "Reservada",
  vendida: "Vendida",
  alquilada: "Alquilada",
  inactiva: "Pausada",
};

export { ESTADOS, MONEDAS, OPERACIONES, TIPOS };

export interface DatosPropiedad {
  codigo: string;
  titulo: string;
  tipo: (typeof TIPOS)[number];
  operacion: (typeof OPERACIONES)[number];
  precio: number | null;
  moneda: (typeof MONEDAS)[number];
  provincia: string | null;
  canton: string | null;
  distrito: string | null;
  zona: string | null;
  habitaciones: number | null;
  banos: number | null;
  m2_construccion: number | null;
  m2_terreno: number | null;
  descripcion: string | null;
  amenidades: string[];
  url_e24: string | null;
  estado: (typeof ESTADOS)[number];
}

type Campos = { get(nombre: string): unknown };

export { LIMITES, limpiarTexto, textoLibre };

// Todo lo que se lee de un formulario pasa por limpiarTexto (sin caracteres invisibles ni de dirección).
const texto = (f: Campos, k: string) => limpiarTexto(f.get(k)).trim();
const opcional = (f: Campos, k: string) => texto(f, k) || null;

/** "450.000", "450,000", "$ 450000" o "3,5" → número. Vacío → null. Las reglas están en `leerCifra`. */
export const leerNumero = leerCifra;

function uno<T extends string>(valor: string, permitidos: readonly T[]): T | null {
  return (permitidos as readonly string[]).includes(valor) ? (valor as T) : null;
}

/**
 * El precio de una casa, con las mismas reglas que un cierre: lo que no se entiende, lo que se puede leer de dos formas
 * ("1,250") y lo que no puede ser ("1" en una venta) no se guarda y se dice qué se entendió, porque es la cifra que la
 * asistente les da a los clientes. Vacío → null (sin precio publicado). La pantalla la puede usar mientras se escribe:
 * si sale bien, "Así quedará" es `precio(valor, moneda)` de lib/formato.ts; si no, el motivo.
 */
export function leerPrecioCasa(escrito: string, moneda: DatosPropiedad["moneda"], operacion: DatosPropiedad["operacion"]): Validado<number | null> {
  if (cifraAmbigua(escrito)) {
    const [a, b] = escrito.replace(/[^\d,]/g, "").split(",");
    const conDecimales = String(Number(`${a}.${b}`)).replace(".", ",");
    // Con una sola cifra antes de la coma casi siempre son miles de dólares ("1,250" = 1.250.000).
    const ejemplo = a.length === 1 ? `${a}${b} o ${a}.${b}.000` : `${a}${b} o ${a}.${b}`;
    return { ok: false, motivo: `Revisa el precio: «${escrito.trim()}» puede ser ${conDecimales} o ${a}.${b}. Escríbelo completo y sin la coma, por ejemplo ${ejemplo}.` };
  }
  const n = leerCifra(escrito);
  if (n === null) return { ok: true, valor: null };
  if (n === "invalido") return { ok: false, motivo: `Revisa el precio. ${NO_ENTENDI_MONTO}` };
  if (n === 0) return { ok: false, motivo: "El precio no puede ser cero: déjalo vacío si no se publica." };
  const increible = precioIncreible(n, moneda, { operacion });
  if (increible) return { ok: false, motivo: `Revisa el precio. ${increible}` };
  return { ok: true, valor: centavos(n) };
}

/** Las medidas de la casa y lo más que se acepta: lo que cabe en la base y todavía se cree (un hotel, una finca grande). */
const MEDIDAS = {
  habitaciones: { nombre: "las habitaciones", maximo: 500 },
  banos: { nombre: "los baños", maximo: 99 },
  m2_construccion: { nombre: "los m² de construcción", maximo: 1_000_000 },
  m2_terreno: { nombre: "los m² de terreno", maximo: 1_000_000_000 },
} as const;
const conMiles = (n: number) => String(n).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function leerPropiedad(f: Campos): Validado<DatosPropiedad> {
  const codigo = texto(f, "codigo").toUpperCase().replace(/\s+/g, "-");
  const titulo = texto(f, "titulo");
  if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(codigo)) {
    return { ok: false, motivo: "El código lleva de 2 a 20 letras, números o guiones, sin espacios (por ejemplo DLX-014)." };
  }
  if (!titulo) return { ok: false, motivo: "Falta el título." };
  if (titulo.length > LIMITES.titulo) return { ok: false, motivo: `El título es muy largo: hasta ${LIMITES.titulo} letras.` };
  const descripcion = textoLibre(texto(f, "descripcion"), LIMITES.descripcion, "La descripción");
  if (!descripcion.ok) return descripcion;

  const tipo = uno(texto(f, "tipo"), TIPOS);
  const operacion = uno(texto(f, "operacion"), OPERACIONES);
  const moneda = uno(texto(f, "moneda") || "USD", MONEDAS);
  const estado = uno(texto(f, "estado") || "activa", ESTADOS);
  if (!tipo || !operacion || !moneda || !estado) return { ok: false, motivo: "Revisa el tipo, la operación y el estado." };

  const precio = leerPrecioCasa(texto(f, "precio"), moneda, operacion);
  if (!precio.ok) return precio;
  const numeros: Record<string, number | null> = {};
  for (const [k, { nombre, maximo }] of Object.entries(MEDIDAS)) {
    const n = leerNumero(texto(f, k));
    if (n === "invalido") return { ok: false, motivo: `Revisa ${nombre}: escribe solo el número.` };
    if (n !== null && n > maximo) return { ok: false, motivo: `Revisa ${nombre}: entendí ${conMiles(n)} y lo más que se puede guardar es ${conMiles(maximo)}.` };
    numeros[k] = n;
  }
  if (numeros.habitaciones !== null && !Number.isInteger(numeros.habitaciones)) {
    return { ok: false, motivo: "Las habitaciones van sin decimales." };
  }
  if (numeros.banos !== null && !Number.isInteger(numeros.banos * 2)) {
    return { ok: false, motivo: "Los baños van enteros o con medio (por ejemplo 2,5)." };
  }
  for (const k of ["m2_construccion", "m2_terreno"]) if (numeros[k] === 0) numeros[k] = null;

  const url = opcional(f, "url_e24");
  if (url && !/^https:\/\/(www\.)?encuentra24\.com\//i.test(url)) {
    return { ok: false, motivo: "El enlace tiene que ser de encuentra24.com." };
  }

  return {
    ok: true,
    valor: {
      codigo,
      titulo,
      tipo,
      operacion,
      precio: precio.valor,
      moneda,
      provincia: opcional(f, "provincia"),
      canton: opcional(f, "canton"),
      distrito: opcional(f, "distrito"),
      // La zona se escribe como en la lista ("escazu" → "Escazú"); sin zona, la más precisa de cantón y distrito.
      zona: zonaParaGuardar({ zona: opcional(f, "zona"), canton: opcional(f, "canton"), distrito: opcional(f, "distrito"), titulo }),
      habitaciones: numeros.habitaciones,
      banos: numeros.banos,
      m2_construccion: numeros.m2_construccion,
      m2_terreno: numeros.m2_terreno,
      descripcion: descripcion.valor,
      amenidades: texto(f, "amenidades")
        .split(/[\n,]/)
        .map((a) => a.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 40),
      url_e24: url,
      estado,
    },
  };
}

/** Siguiente código libre con el prefijo del corredor: P-001, P-002… */
export function siguienteCodigo(existentes: string[], prefijo = "P"): string {
  const usados = new Set(existentes.map((c) => c.toUpperCase()));
  for (let n = existentes.length + 1; ; n++) {
    const codigo = `${prefijo}-${String(n).padStart(3, "0")}`;
    if (!usados.has(codigo)) return codigo;
  }
}

// --- Fotos -----------------------------------------------------------------------------------------

export const MAX_FOTOS_PROPIEDAD = 30;

/** Las fotos en su orden, renumeradas 1…n. */
export function ordenarFotos(fotos: Foto[]): Foto[] {
  return [...fotos]
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (a.f.orden ?? a.i + 1) - (b.f.orden ?? b.i + 1) || a.i - b.i)
    .map(({ f }, i) => ({ ...f, orden: i + 1 }));
}

export function agregarFotos(fotos: Foto[], urls: string[]): Foto[] {
  const actuales = ordenarFotos(fotos);
  const nuevas = urls.filter((u) => !actuales.some((f) => f.url === u));
  return ordenarFotos([...actuales, ...nuevas.map((url, i) => ({ url, orden: actuales.length + i + 1 }))]).slice(
    0,
    MAX_FOTOS_PROPIEDAD,
  );
}

export function moverFoto(fotos: Foto[], url: string, accion: "principal" | "subir" | "bajar" | "quitar"): Foto[] {
  const lista = ordenarFotos(fotos);
  const i = lista.findIndex((f) => f.url === url);
  if (i < 0) return lista;
  if (accion === "quitar") lista.splice(i, 1);
  else {
    const destino = accion === "principal" ? 0 : accion === "subir" ? Math.max(0, i - 1) : Math.min(lista.length - 1, i + 1);
    const [foto] = lista.splice(i, 1);
    lista.splice(destino, 0, foto);
  }
  return lista.map((f, n) => ({ ...f, orden: n + 1 }));
}

/** Ruta de una foto original en el bucket: siempre dentro de la carpeta del corredor y la propiedad. */
export function rutaFotoOriginal(propiedadId: string, nombreArchivo: string, ahora = Date.now()): string {
  const extension = /\.(jpe?g|png|webp|heic)$/i.exec(nombreArchivo)?.[1]?.toLowerCase().replace("jpeg", "jpg") ?? "jpg";
  const azar = Math.random().toString(36).slice(2, 8);
  return `${propiedadId}/originales/${ahora}-${azar}.${extension}`;
}

/** Una ruta subida es válida solo si cae en la carpeta de esa propiedad. */
export function rutaDePropiedad(ruta: string, propiedadId: string): boolean {
  return new RegExp(`^${propiedadId}/originales/[0-9]+-[a-z0-9]+\\.(jpg|png|webp|heic)$`).test(ruta);
}

// --- Horario y bloqueos ----------------------------------------------------------------------------

export const DIAS_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

export interface Franja {
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function leerFranja(f: Campos, existentes: Franja[]): Validado<Franja> {
  const dia = Number(texto(f, "dia"));
  const inicio = texto(f, "desde");
  const fin = texto(f, "hasta");
  if (!Number.isInteger(dia) || dia < 0 || dia > 6) return { ok: false, motivo: "Elige el día." };
  if (!HORA.test(inicio) || !HORA.test(fin)) return { ok: false, motivo: "Revisa las horas." };
  if (minutosDe(fin) <= minutosDe(inicio)) return { ok: false, motivo: "La hora de fin tiene que ser después del inicio." };
  const choca = existentes.some(
    (e) => e.dia_semana === dia && minutosDe(inicio) < minutosDe(e.hora_fin) && minutosDe(e.hora_inicio) < minutosDe(fin),
  );
  if (choca) return { ok: false, motivo: `Esa franja se encima con otra del ${DIAS_SEMANA[dia].toLowerCase()}.` };
  return { ok: true, valor: { dia_semana: dia, hora_inicio: inicio, hora_fin: fin } };
}

function fechaDe(valor: string): FechaLocal | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCMonth() + 1 !== Number(m[2])) return null;
  return { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]), diaSemana: d.getUTCDay() };
}

/**
 * Un bloqueo de la agenda en hora local del corredor. Sin horas, bloquea los días completos
 * (del inicio del primer día al final del último).
 */
export function leerBloqueo(
  f: Campos,
  zona: string,
  ahora: Date,
): Validado<{ inicio: Date; fin: Date; motivo: string | null }> {
  const desde = fechaDe(texto(f, "fecha_desde"));
  const hasta = fechaDe(texto(f, "fecha_hasta") || texto(f, "fecha_desde"));
  if (!desde || !hasta) return { ok: false, motivo: "Revisa las fechas." };
  const horaDesde = texto(f, "hora_desde");
  const horaHasta = texto(f, "hora_hasta");
  if ((horaDesde && !HORA.test(horaDesde)) || (horaHasta && !HORA.test(horaHasta))) {
    return { ok: false, motivo: "Revisa las horas." };
  }
  const inicio = aUtc(desde, horaDesde ? minutosDe(horaDesde) : 0, zona);
  const fin = aUtc(hasta, horaHasta ? minutosDe(horaHasta) : 24 * 60, zona);
  if (fin <= inicio) return { ok: false, motivo: "El final tiene que ser después del inicio." };
  if (fin <= ahora) return { ok: false, motivo: "Ese bloqueo ya pasó." };
  const motivo = textoLibre(texto(f, "motivo"), LIMITES.motivo, "El motivo");
  if (!motivo.ok) return motivo;
  return { ok: true, valor: { inicio, fin, motivo: motivo.valor } };
}

// --- Corredores conocidos ----------------------------------------------------------------------------

/** Teléfono en formato internacional. Ocho dígitos sin código de país se toman de Costa Rica. */
export function normalizarTelefono(valor: string): string | null {
  const digitos = valor.replace(/[^\d+]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(digitos)) return digitos;
  const solo = digitos.replace(/\D/g, "");
  if (/^[245678]\d{7}$/.test(solo)) return `+506${solo}`;
  if (/^506[245678]\d{7}$/.test(solo)) return `+${solo}`;
  return null;
}

export interface CorredorConocido {
  nombre: string | null;
  telefono: string | null;
  empresa: string | null;
}

/**
 * Lista pegada, uno por línea: "Nombre, teléfono, empresa" en cualquier orden (el teléfono se
 * reconoce por sus dígitos). Devuelve los válidos y las líneas que no se entendieron.
 */
export function leerCorredoresConocidos(texto: string): { corredores: CorredorConocido[]; ignoradas: string[] } {
  const corredores: CorredorConocido[] = [];
  const ignoradas: string[] = [];
  const vistos = new Set<string>();
  for (const linea of texto.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const partes = linea.split(/[,;\t]|\s[-–]\s/).map((p) => p.trim()).filter(Boolean);
    let telefono: string | null = null;
    let telefonoMalo = false;
    const otras: string[] = [];
    for (const p of partes) {
      // Con tres dígitos o más es un intento de teléfono (RE/MAX o "Casa 2" no lo son).
      if ((p.match(/\d/g) ?? []).length < 3) otras.push(p);
      else if (!telefono && normalizarTelefono(p)) telefono = normalizarTelefono(p);
      else telefonoMalo = true;
    }
    const [nombre = null, empresa = null] = otras;
    if (telefonoMalo || (!telefono && !nombre)) {
      ignoradas.push(linea);
      continue;
    }
    const clave = telefono ?? `n:${nombre!.toLowerCase()}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    corredores.push({ nombre, telefono, empresa });
  }
  return { corredores, ignoradas };
}

// --- Horario sencillo: mañana y tarde por día ---------------------------------------------------

export const TURNOS = {
  manana: { hora_inicio: "08:00", hora_fin: "12:00", nombre: "Mañana" },
  tarde: { hora_inicio: "13:00", hora_fin: "17:00", nombre: "Tarde" },
} as const;

/** Qué turnos tiene un día según sus franjas: mañana si atiende antes de las 12, tarde si después de la 1. */
export function turnosDelDia(franjas: Franja[], dia: number): { manana: boolean; tarde: boolean } {
  const delDia = franjas.filter((f) => f.dia_semana === dia);
  return {
    manana: delDia.some((f) => minutosDe(f.hora_inicio) < 12 * 60),
    tarde: delDia.some((f) => minutosDe(f.hora_fin) > 13 * 60),
  };
}

/** Franjas exactas de lo que se marcó (casillas m<día> y t<día>). */
export function franjasDeTurnos(f: Campos): Franja[] {
  const franjas: Franja[] = [];
  for (let d = 0; d < 7; d++) {
    if (f.get(`m${d}`) === "on") franjas.push({ dia_semana: d, hora_inicio: TURNOS.manana.hora_inicio, hora_fin: TURNOS.manana.hora_fin });
    if (f.get(`t${d}`) === "on") franjas.push({ dia_semana: d, hora_inicio: TURNOS.tarde.hora_inicio, hora_fin: TURNOS.tarde.hora_fin });
  }
  return franjas;
}

/** Si las franjas de un día son exactamente los turnos de siempre (para no pisar horas especiales sin avisar). */
export function esHorarioSencillo(franjas: Franja[]): boolean {
  const corta = (h: string) => h.slice(0, 5);
  return franjas.every((f) =>
    Object.values(TURNOS).some((t) => corta(f.hora_inicio) === t.hora_inicio && corta(f.hora_fin) === t.hora_fin),
  );
}

// --- Ajustes del corredor ------------------------------------------------------------------------

export interface DatosAjustes {
  tono: string;
  reglas_escalamiento: string[];
  hora_plan_dia: string;
  respuesta_automatica: boolean;
  zonas_e24: string[];
  precio_busqueda_min: number | null;
  precio_busqueda_max: number | null;
  nombre_asistente: string;
  comision_pct: number;
}

/**
 * Ajustes del panel, con los errores por columna (una guía que guarda un solo campo solo mira el suyo).
 * Vacío no es lo mismo que cero: comisión vacía → 5, "0" → 0; precio vacío → sin tope.
 */
export function leerAjustes(f: Campos): { valores: DatosAjustes; errores: Partial<Record<keyof DatosAjustes, string>> } {
  const errores: Partial<Record<keyof DatosAjustes, string>> = {};
  const lineas = (k: string) =>
    texto(f, k)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  const tono = textoLibre(texto(f, "tono"), LIMITES.tono, "El tono");
  if (!tono.ok) errores.tono = tono.motivo;
  const reglas = lineas("reglas");
  if (reglas.length > LIMITES.reglas) errores.reglas_escalamiento = `Son muchos temas: hasta ${LIMITES.reglas}, uno por línea.`;
  else if (reglas.some((r) => r.length > LIMITES.regla)) errores.reglas_escalamiento = `Cada tema va en una línea de hasta ${LIMITES.regla} letras.`;
  const hora = texto(f, "hora_plan") || "07:00";
  if (!HORA.test(hora.slice(0, 5))) errores.hora_plan_dia = "Revisa la hora del plan del día (por ejemplo 07:00).";
  const zonas = lineas("zonas_e24");
  if (zonas.length > 40 || zonas.some((z) => z.length > 120)) errores.zonas_e24 = "Revisa las zonas de Encuentra24: una por línea.";
  const precio = (k: string) => {
    const n = leerCifra(texto(f, k));
    if (n === "invalido") {
      errores.precio_busqueda_min = "Revisa los precios de la búsqueda de dueños: escribe solo el número, por ejemplo 250000.";
      return null;
    }
    return n;
  };
  const min = precio("precio_min");
  const max = precio("precio_max");
  if (min !== null && max !== null && min > max) errores.precio_busqueda_min = "El precio mínimo de la búsqueda no puede ser mayor que el máximo.";
  const comision = leerPorcentaje(texto(f, "comision_pct"));
  if (!comision.ok) errores.comision_pct = comision.motivo;
  return {
    valores: {
      tono: tono.ok ? (tono.valor ?? "") : "",
      reglas_escalamiento: reglas,
      hora_plan_dia: hora.slice(0, 5),
      respuesta_automatica: f.get("respuesta_automatica") === "on",
      zonas_e24: zonas,
      precio_busqueda_min: min,
      precio_busqueda_max: max,
      nombre_asistente: texto(f, "nombre_asistente").slice(0, 40) || "Patty",
      comision_pct: comision.ok ? comision.valor : 5,
    },
    errores,
  };
}
