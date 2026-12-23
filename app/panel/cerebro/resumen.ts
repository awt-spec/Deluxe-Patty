import { sinTildes } from "@/lib/agenda/zonas";

// Reglas puras del Cerebro de la asistente: de qué trata cada cosa que sabe, qué cambió en una corrección, la lista de
// "Qué tan lista está" y el horario en una línea por día. Todo lo arma el código con lo que la página ya leyó.

// --- Categoría de lo que sabe -------------------------------------------------------------------------

export type Categoria = "casas" | "pagos" | "visitas" | "zonas" | "mascotas" | "otros";

export const CATEGORIAS: { clave: Categoria; nombre: string }[] = [
  { clave: "casas", nombre: "Casas" },
  { clave: "pagos", nombre: "Pagos" },
  { clave: "visitas", nombre: "Visitas" },
  { clave: "zonas", nombre: "Zonas" },
  { clave: "mascotas", nombre: "Mascotas" },
  { clave: "otros", nombre: "Otros" },
];

// Comienzos de palabra, sin tildes. Se revisan en este orden: lo más específico primero ("¿aceptan perros en el
// apartamento?" es de mascotas, no de casas).
const PALABRAS: [Categoria, string[]][] = [
  ["mascotas", ["mascota", "perro", "perrit", "gato", "animal", "pet"]],
  // Quién puede comprar no es de zonas, aunque se explique con la zona marítima.
  ["otros", ["extranjer"]],
  [
    "pagos",
    ["pago", "pagar", "paga", "financ", "credito", "banco", "bancari", "deposito", "efectivo", "transferencia", "sinpe", "colones", "dolares", "comision", "prima", "hipoteca", "tarjeta", "cuota", "reserva", "contado", "descuento", "precio"],
  ],
  ["visitas", ["visita", "visitar", "cita", "horario", "hora", "agendar", "agenda", "llave", "mostrar", "ensenar la", "fin de semana", "sabado", "domingo", "feriado"]],
  ["zonas", ["zona", "ubicacion", "barrio", "queda", "donde", "cerca", "distancia", "colegio", "escuela", "escazu", "santa ana", "lindora", "heredia", "cartago", "alajuela", "guanacaste", "playa"]],
  [
    "casas",
    ["casa", "apartamento", "apto", "condominio", "propiedad", "parqueo", "cochera", "cuarto", "habitacion", "bano", "piscina", "metro", "lote", "terreno", "amueblad", "jardin", "cocina", "bodega", "vista", "construccion", "alquiler"],
  ],
];

const REGLAS = PALABRAS.map(([c, ps]) => [c, new RegExp(`(^|[^a-z0-9])(${ps.join("|")})`)] as const);

/** De qué trata un tema, por sus palabras: casas, pagos, visitas, zonas, mascotas u otros. */
export function categoriaDeTema(tema: string, respuesta?: string | null): Categoria {
  const t = sinTildes(tema);
  for (const [c, r] of REGLAS) if (r.test(t)) return c;
  // Si el tema no dice nada, la respuesta puede decirlo.
  if (respuesta) {
    const s = sinTildes(respuesta);
    for (const [c, r] of REGLAS) if (r.test(s)) return c;
  }
  return "otros";
}

// --- Qué cambió en una corrección ---------------------------------------------------------------------

export type Parte = { texto: string; cambio: boolean };

const MAX_CELDAS = 160_000;

/** Palabras y espacios por separado, para que el resaltado respete el texto original. */
function trozos(t: string): string[] {
  return t.match(/\s+|[^\s]+/g) ?? [];
}

const clave = (p: string) => sinTildes(p).replace(/^[¿¡"«(]+|[.,;:!?"»)]+$/g, "");

/** Junta trozos seguidos con la misma marca. Los espacios entre dos cambios quedan dentro del cambio. */
function juntar(partes: Parte[]): Parte[] {
  const salida: Parte[] = [];
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    const espacio = /^\s+$/.test(p.texto);
    const cambio = espacio ? !!(salida.at(-1)?.cambio && partes.slice(i + 1).find((x) => !/^\s+$/.test(x.texto))?.cambio) : p.cambio;
    const ultimo = salida.at(-1);
    if (ultimo && ultimo.cambio === cambio) ultimo.texto += p.texto;
    else salida.push({ texto: p.texto, cambio });
  }
  return salida;
}

/**
 * Las palabras que cambiaron entre la respuesta propuesta y la corregida (la subsecuencia común más larga, palabra
 * por palabra; sin distinguir mayúsculas, tildes ni la puntuación pegada). Si los textos son muy largos, no marca
 * nada: mejor sin resaltado que una página lenta.
 */
export function diferenciaPalabras(antes: string, despues: string): { antes: Parte[]; despues: Parte[] } {
  const a = trozos(antes);
  const b = trozos(despues);
  const pa = a.map((x, i) => [x, i] as const).filter(([x]) => !/^\s+$/.test(x));
  const pb = b.map((x, i) => [x, i] as const).filter(([x]) => !/^\s+$/.test(x));
  if (pa.length * pb.length > MAX_CELDAS) {
    return { antes: [{ texto: antes, cambio: false }], despues: [{ texto: despues, cambio: false }] };
  }
  const ka = pa.map(([x]) => clave(x));
  const kb = pb.map(([x]) => clave(x));
  const n = ka.length;
  const m = kb.length;
  // largo[i][j]: subsecuencia común más larga de ka[i..] y kb[j..].
  const largo = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      largo[i][j] = ka[i] === kb[j] ? largo[i + 1][j + 1] + 1 : Math.max(largo[i + 1][j], largo[i][j + 1]);
    }
  }
  const igualA = new Set<number>();
  const igualB = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (ka[i] === kb[j]) {
      igualA.add(pa[i][1]);
      igualB.add(pb[j][1]);
      i++;
      j++;
    } else if (largo[i + 1][j] >= largo[i][j + 1]) i++;
    else j++;
  }
  const marcar = (ts: string[], iguales: Set<number>) => juntar(ts.map((t, k) => ({ texto: t, cambio: !/^\s+$/.test(t) && !iguales.has(k) })));
  return { antes: marcar(a, igualA), despues: marcar(b, igualB) };
}

// --- Qué tan lista está -------------------------------------------------------------------------------

const cosas = (n: number, una: string, varias: string) => `${n} ${n === 1 ? una : varias}`;

export type Renglon = { clave: string; listo: boolean; titulo: string; detalle: string; href: string; accion: string };

export type DatosLista = {
  casas: { precio: number | null; fotos: number }[];
  franjas: number;
  tono: string;
  temasCorredor: number;
  sabe: number;
  preguntas: number;
};

/** Cuántas cosas enseñadas cuentan como "lo básico": las preguntas de siempre (mascotas, pago, parqueo, zonas…). */
export const MINIMO_ENSENADO = 5;

/** La lista de "Qué tan lista está": cada renglón dice si está y dónde se arregla. */
export function listaPreparacion(d: DatosLista): Renglon[] {
  const incompletas = d.casas.filter((c) => !c.precio || c.fotos === 0).length;
  return [
    {
      clave: "casas",
      listo: d.casas.length > 0,
      titulo: "Casas en oferta",
      detalle: d.casas.length ? `${cosas(d.casas.length, "casa", "casas")} para ofrecer` : "Todavía no tiene casas para ofrecer",
      href: "/panel/propiedades",
      accion: d.casas.length ? "Ver mis casas" : "Agregar una casa",
    },
    {
      clave: "fichas",
      listo: d.casas.length > 0 && incompletas === 0,
      titulo: "Casas con precio y fotos",
      detalle: !d.casas.length
        ? "Cuando agregues casas, ponles precio y fotos"
        : incompletas
          ? `${cosas(incompletas, "casa no tiene", "casas no tienen")} precio o fotos`
          : "Todas tienen precio y fotos",
      href: "/panel/propiedades",
      accion: "Completar",
    },
    {
      clave: "horario",
      listo: d.franjas > 0,
      titulo: "Horario de visitas",
      detalle: d.franjas ? `${cosas(d.franjas, "horario", "horarios")} para ofrecer citas` : "Sin horario no puede ofrecer citas",
      href: "/panel/agenda/horario",
      accion: d.franjas ? "Ver horario" : "Poner horario",
    },
    {
      clave: "tono",
      listo: d.tono.trim().length > 0,
      titulo: "Cómo escribe",
      detalle: d.tono.trim() ? `«${d.tono.trim().length > 60 ? `${d.tono.trim().slice(0, 59)}…` : d.tono.trim()}»` : "No le has dicho cómo quieres que escriba",
      href: "/panel/cerebro?ver=contesta#tono",
      accion: "Decirle cómo",
    },
    {
      clave: "temas",
      listo: d.temasCorredor > 0,
      titulo: "Temas que van a ti",
      detalle: d.temasCorredor ? `${cosas(d.temasCorredor, "tema", "temas")} que no contesta y te pasa` : "No sabe qué temas pasarte a ti",
      href: "/panel/cerebro?ver=contesta#reglas",
      accion: "Elegirlos",
    },
    {
      clave: "ensenado",
      listo: d.sabe >= MINIMO_ENSENADO,
      titulo: `Al menos ${MINIMO_ENSENADO} cosas enseñadas`,
      detalle: d.sabe ? `Lleva ${cosas(d.sabe, "cosa", "cosas")}` : "Todavía no le enseñaste nada",
      href: "/panel/cerebro?ver=sabe#ensenar",
      accion: "Enseñarle",
    },
    {
      clave: "preguntas",
      listo: d.preguntas === 0,
      titulo: "Preguntas contestadas",
      detalle: d.preguntas ? `${cosas(d.preguntas, "pregunta espera", "preguntas esperan")} tu respuesta` : "No te debe ninguna",
      href: "/panel/cerebro?ver=necesita",
      accion: "Contestar",
    },
  ];
}

/**
 * Los renglones de la puesta en marcha (/panel/empezar): los mismos 6 pasos y el mismo conteo ("5 de 6"). Lo enseñado y
 * las preguntas no cuentan aquí: son pendientes propios del Cerebro.
 */
export function listaPuesta(d: Omit<DatosLista, "sabe" | "preguntas"> & { google: boolean }): Renglon[] {
  const claves = ["casas", "fichas", "horario", "tono", "temas"];
  const base = listaPreparacion({ ...d, sabe: 0, preguntas: 0 }).filter((r) => claves.includes(r.clave));
  return [
    ...base,
    {
      clave: "google",
      listo: d.google,
      titulo: "Google conectado",
      detalle: d.google ? "Tu calendario y tu correo están conectados" : "Opcional: conecta tu calendario y tu correo",
      href: "/panel/ajustes#google",
      accion: d.google ? "Ver" : "Conectar",
    },
  ];
}

// --- El horario en una línea por día ----------------------------------------------------------------

const NOMBRES_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** Lunes primero, el domingo al final. */
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];

/** "08:00:00" → "8:00", "13:30" → "13:30": reloj de 24 horas sin el cero de adelante ni los segundos. */
function hora(h: string): string {
  const [hh = "0", mm = "00"] = h.split(":");
  return `${Number(hh)}:${mm.padStart(2, "0").slice(0, 2)}`;
}

export type DiaHorario = { dia: string; texto: string };

/** Una línea por día con horario: "Lunes: 8:00–12:00 y 13:00–17:00". Los días sin horario no salen. */
export function resumenHorario(franjas: { dia_semana: number; hora_inicio: string; hora_fin: string }[]): DiaHorario[] {
  const salida: DiaHorario[] = [];
  for (const d of ORDEN_DIAS) {
    const del = franjas
      .filter((f) => f.dia_semana === d)
      .sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio))
      .map((f) => `${hora(f.hora_inicio)}–${hora(f.hora_fin)}`);
    if (del.length)
      salida.push({
        dia: NOMBRES_DIA[d],
        texto: del.length > 1 ? `${del.slice(0, -1).join(", ")} y ${del.at(-1)}` : del[0],
      });
  }
  return salida;
}

/** "Lunes a viernes", "Lunes, miércoles y sábado" o "Sin horario": la línea plegada del horario. */
export function diasDelHorario(dias: DiaHorario[]): string {
  if (!dias.length) return "Sin horario: no puede ofrecer citas";
  const idx = dias.map((d) => ORDEN_DIAS.indexOf(NOMBRES_DIA.indexOf(d.dia)));
  const seguidos = idx.every((n, i) => i === 0 || n === idx[i - 1] + 1);
  const nombres = dias.map((d, i) => (i === 0 ? d.dia : d.dia.toLowerCase()));
  if (dias.length === 1) return nombres[0];
  if (seguidos && dias.length > 2) return `${nombres[0]} a ${nombres.at(-1)}`;
  return `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;
}
