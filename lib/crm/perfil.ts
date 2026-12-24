import { normalizarZona } from "../agenda/zonas";

// Perfil de un cliente en el CRM: en qué etapa va y qué busca. La asistente lo llena con lo que el
// cliente dice en el chat; el corredor lo corrige desde su panel.

export const ETAPAS = ["nuevo", "interesado", "visita", "negociando", "cerrado", "perdido"] as const;
export type Etapa = (typeof ETAPAS)[number];

export const NOMBRE_ETAPA: Record<Etapa, string> = {
  nuevo: "Nuevo",
  interesado: "Interesado",
  visita: "Visita",
  negociando: "Negociando",
  cerrado: "Cerró",
  perdido: "Perdido",
};

export interface Busca {
  operacion?: "venta" | "alquiler";
  tipo?: string;
  zonas?: string[];
  presupuesto_max?: number;
  moneda?: "USD" | "CRC";
  habitaciones?: number;
}

/** Qué quiere decir cada etapa, en palabras de todos los días. */
export const AYUDA_ETAPA: Record<Etapa, string> = {
  nuevo: "Acaba de escribir",
  interesado: "Preguntó por casas",
  visita: "Tiene una visita",
  negociando: "Hablando de precio",
  cerrado: "Compró o alquiló",
  perdido: "Ya no sigue",
};

/** De dónde vino un cliente, en dos palabras: igual en su ficha, en la lista, en Resultados y en los archivos de Excel. */
export const DE_DONDE_VINO: Record<string, string> = {
  referido: "Recomendado",
  whatsapp: "WhatsApp",
  // La base no lo guarda: lo pone `origenCon`.
  sitio: "Tu sitio web",
  anuncio: "Encuentra24",
  correo: "Correo",
  busqueda: "Búsqueda de dueños",
  otro: "Llamada o en persona",
};

/**
 * De dónde vino, sabiendo si llegó por el sitio web (`lib/panel/del-sitio.ts`): a ese la base lo guarda como de WhatsApp. Lo que ya es
 * seguro (Encuentra24) y lo que anotó la corredora («Recomendado», «Llamada o en persona») no se cambia.
 */
export const origenCon = (origen: string | null, delSitio: boolean): string | null => (delSitio && (origen === "whatsapp" || !origen) ? "sitio" : origen);

/** Por qué se pierde un cliente: botones para no escribir. */
export const MOTIVOS_PERDIDA = [
  "Compró con otro corredor",
  "No le alcanzó el dinero",
  "Ya no contesta",
  "No encontró lo que buscaba",
  "Ya no está buscando",
] as const;

/** "+506 8800 0004" en vez de "+50688000004" (también si se guardó sin el "+" o sin el 506). */
export function telefonoBonito(t: string): string {
  const m = /^\+?(?:506)?([245678]\d{3})(\d{4})$/.exec(t.replace(/[\s-]/g, ""));
  return m ? `+506 ${m[1]} ${m[2]}` : t;
}

const ORDEN: Record<Etapa, number> = { nuevo: 0, interesado: 1, visita: 2, negociando: 3, cerrado: 4, perdido: 4 };

/**
 * La etapa que sugiere la asistente solo hace avanzar al cliente: nunca lo devuelve atrás ni toca a uno
 * que el corredor ya marcó como cerrado o perdido. null si no cambia.
 */
export function avanzarEtapa(actual: Etapa, sugerida: Etapa | null): Etapa | null {
  if (!sugerida || actual === "cerrado" || actual === "perdido") return null;
  if (sugerida === "cerrado" || sugerida === "perdido") return null;
  return ORDEN[sugerida] > ORDEN[actual] ? sugerida : null;
}

/** Junta lo nuevo que dijo el cliente con lo que ya se sabía; las zonas se suman sin repetir. */
export function fusionarBusca(actual: Busca, nuevo: Busca): Busca {
  const r: Busca = { ...actual };
  if (nuevo.operacion) r.operacion = nuevo.operacion;
  if (nuevo.tipo) r.tipo = nuevo.tipo;
  if (nuevo.presupuesto_max && nuevo.presupuesto_max > 0) {
    r.presupuesto_max = nuevo.presupuesto_max;
    r.moneda = nuevo.moneda ?? r.moneda ?? "USD";
  }
  if (nuevo.habitaciones && nuevo.habitaciones > 0) r.habitaciones = nuevo.habitaciones;
  if (nuevo.zonas?.length) {
    // Las zonas con su nombre de la lista ("escazu" → "Escazú") para que no se repitan escritas distinto.
    const actuales = (r.zonas ?? []).map(normalizarZona);
    const vistas = new Set(actuales.map((z) => z.toLowerCase()));
    const nuevas = nuevo.zonas.map(normalizarZona).filter((z) => z && !vistas.has(z.toLowerCase()));
    r.zonas = [...actuales, ...new Set(nuevas)].slice(0, 6);
  }
  return r;
}

export const buscaVacia = (b: Busca) =>
  !b.operacion && !b.tipo && !b.zonas?.length && !b.presupuesto_max && !b.habitaciones;

/** "Compra · casa · Escazú, Santa Ana · hasta $500.000 · 3 cuartos" */
export function resumenBusca(b: Busca): string {
  const precio = (n: number) => `${b.moneda === "CRC" ? "₡" : "$"}${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
  return [
    b.operacion === "venta" ? "Compra" : b.operacion === "alquiler" ? "Alquiler" : null,
    b.tipo ?? null,
    b.zonas?.length ? b.zonas.join(", ") : null,
    b.presupuesto_max ? `hasta ${precio(b.presupuesto_max)}` : null,
    b.habitaciones ? `${b.habitaciones} ${b.habitaciones === 1 ? "cuarto" : "cuartos"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

interface PropiedadParaEncajar {
  operacion: string;
  tipo: string;
  precio: number | null;
  moneda: string;
  zona: string | null;
  canton?: string | null;
  habitaciones: number | null;
}

/** ¿La propiedad encaja con lo que busca el cliente? Lo que el cliente no dijo no descarta nada. */
export function encaja(b: Busca, p: PropiedadParaEncajar): boolean {
  if (buscaVacia(b)) return false;
  if (b.operacion && p.operacion !== b.operacion) return false;
  if (b.tipo && p.tipo && !p.tipo.toLowerCase().includes(b.tipo.toLowerCase()) && !b.tipo.toLowerCase().includes(p.tipo.toLowerCase())) return false;
  if (b.presupuesto_max && p.precio !== null && (p.moneda ?? "USD") === (b.moneda ?? "USD") && p.precio > b.presupuesto_max * 1.1) return false;
  if (b.habitaciones && p.habitaciones !== null && p.habitaciones < b.habitaciones) return false;
  if (b.zonas?.length) {
    const donde = `${p.zona ?? ""} ${p.canton ?? ""}`.toLowerCase();
    if (!b.zonas.some((z) => donde.includes(z.toLowerCase()))) return false;
  }
  return true;
}
