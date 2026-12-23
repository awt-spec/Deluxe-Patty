import { minutosDe } from "../agenda/tiempo";
import { leerCifra, leerPorcentaje, NO_ENTENDI_MONTO } from "../crm/dinero";
import { miles, paraBuscar } from "./formato-panel";
import { LIMITES, limpiarTexto, textoLibre } from "./texto-libre";

// Lo que se guarda en Ajustes, leído y revisado por tema: cada tarjeta manda solo lo suyo y el motivo sale junto a su campo.
// Reglas puras (sirven en el servidor y en el navegador); las acciones están en app/panel/ajustes/acciones.ts.

export type Leido<T> = { ok: true; valor: T } | { ok: false; motivo: string };
const malo = (motivo: string): { ok: false; motivo: string } => ({ ok: false, motivo });

/** "ofertas, quejas y comisiones". Si la penúltima ya trae su «y», con coma: "tus casas, precio y fotos, y tu horario". */
export const enLista = (cosas: string[]) =>
  new Intl.ListFormat("es")
    .formatToParts(cosas)
    .map(({ value }, i, partes) => (i === partes.length - 2 && / [ye] /.test(partes[i - 1]?.value ?? "") ? `,${value}` : value))
    .join("");

// --- Cómo escribe -------------------------------------------------------------------------------------------------

/** Para no empezar en blanco. `muestra` es una frase de ejemplo escrita aquí, no una respuesta de verdad. */
export const EJEMPLOS_TONO = [
  {
    nombre: "Cordial y de usted",
    texto: "Cordial y profesional, trato de usted, mensajes cortos y claros, sin emojis.",
    muestra: "Buenas tardes, don Carlos. Con gusto le muestro la casa el martes a las 10:00. ¿Le queda bien?",
  },
  {
    nombre: "Cercana y de tú",
    texto: "Cercana y amable, de tú, como una amiga que sabe de casas; mensajes cortos, algún emoji de vez en cuando.",
    muestra: "Hola, Carlos. Te muestro la casa el martes a las 10:00, ¿te sirve?",
  },
  {
    nombre: "Formal y precisa",
    texto: "Formal y precisa, de usted, con los datos claros y sin rodeos; firma con mi nombre.",
    muestra: "Estimado Carlos: la visita puede ser el martes a las 10:00. Quedo a la espera de su confirmación.",
  },
  {
    nombre: "En el idioma del cliente",
    texto: "Contesta en el idioma en que escribe el cliente (español o inglés), cordial y breve, de usted en español.",
    muestra: "Hi Carlos, I can show you the house on Tuesday at 10:00. Does that work for you?",
  },
] as const;

/** Cómo escribe si no se le ha dicho nada (es lo que usa la asistente con el tono vacío). */
export const TONO_DE_SIEMPRE = "Cordial y cercana; tutea si el cliente tutea.";

export function leerTono(valor: string): Leido<string> {
  const r = textoLibre(valor, LIMITES.tono, "El texto");
  return r.ok ? { ok: true, valor: r.valor ?? "" } : r;
}

// --- Lo que le pasa al corredor -----------------------------------------------------------------------------------

export const TEMAS_SUGERIDOS = [
  { tema: "Negociación de precio", ejemplo: "«¿Me lo deja en menos?», «¿Cuál es lo menos?»" },
  { tema: "Comisiones", ejemplo: "«¿Cuánto cobra usted?», «¿La comisión la paga el dueño?»" },
  { tema: "Ofertas formales", ejemplo: "«Quiero hacer una oferta de…», «¿Aceptan contraoferta?»" },
  { tema: "Quejas", ejemplo: "«No me gustó cómo me atendieron», «Nadie me contestó»" },
] as const;

/** «Quejas» y «quejas» son el mismo tema. */
export const mismoTema = (a: string, b: string) => paraBuscar(a) === paraBuscar(b);

/** Lo que se guardó en minúsculas se muestra con mayúscula al comienzo. */
export const nombreDeTema = (tema: string) => tema.charAt(0).toLocaleUpperCase("es") + tema.slice(1);

export interface OpcionTema {
  /** Como está guardado (así, abrir y guardar sin tocar nada no cambia nada). */
  valor: string;
  nombre: string;
  ejemplo: string | null;
  marcado: boolean;
}

/** El color con que se dice cómo le ha ido en 30 días (`comoLeHaIdo`, lib/panel/puesta.ts). */
export const TONO_VEREDICTO = { lista: "verde", casi: "azul", todavia: "ambar", pocas: undefined } as const;

/** Los temas para marcar: los de siempre y los que el corredor agregó. Solo salen marcados los que tiene guardados. */
export function opcionesDeTemas(actuales: string[]): OpcionTema[] {
  const deSiempre = TEMAS_SUGERIDOS.map(({ tema, ejemplo }) => {
    const guardado = actuales.find((a) => mismoTema(a, tema));
    return { valor: guardado ?? tema, nombre: tema, ejemplo, marcado: guardado !== undefined };
  });
  const propios = actuales
    .filter((a) => !TEMAS_SUGERIDOS.some((s) => mismoTema(s.tema, a)))
    .map((a) => ({ valor: a, nombre: nombreDeTema(a), ejemplo: null, marcado: true }));
  return [...deSiempre, ...propios];
}

/** Los temas marcados (y los que se deshacen, uno por renglón), sin vacíos ni repetidos. */
export function leerTemas(lista: string[]): Leido<string[]> {
  const temas: string[] = [];
  for (const crudo of lista.flatMap((t) => limpiarTexto(t).split("\n"))) {
    const tema = crudo.replace(/\s+/g, " ").trim();
    if (tema && !temas.some((t) => mismoTema(t, tema))) temas.push(tema);
  }
  if (temas.length > LIMITES.reglas) return malo(`Son muchos temas: hasta ${LIMITES.reglas}.`);
  if (temas.some((t) => t.length > LIMITES.regla)) return malo(`Cada tema va en pocas palabras: hasta ${LIMITES.regla} letras.`);
  return { ok: true, valor: temas };
}

// --- Nombre, comisión y hora del plan ------------------------------------------------------------------------------

export const MAX_NOMBRE_ASISTENTE = 40;
const MAX_NOMBRE_CONTACTO = 60;

function leerNombre(valor: string, max: number, falta: string): Leido<string> {
  const nombre = limpiarTexto(valor).replace(/\s+/g, " ").trim();
  if (!nombre) return malo(falta);
  if (nombre.length > max) return malo(`Hasta ${max} letras.`);
  if (!/\p{L}/u.test(nombre)) return malo("El nombre tiene que llevar letras.");
  return { ok: true, valor: nombre };
}

export const leerNombreAsistente = (valor: string) => leerNombre(valor, MAX_NOMBRE_ASISTENTE, "Escribe cómo se llama.");
/** El nombre del corredor, como lo leen sus clientes («Patricia le estará esperando»). */
export const leerNombreContacto = (valor: string) => leerNombre(valor, MAX_NOMBRE_CONTACTO, "Escribe tu nombre.");

/** El porcentaje con coma: 1.5 → "1,5", 5 → "5", 4.25 → "4,25". */
export const comisionTexto = (pct: number) => miles(pct, Number.isInteger(pct) ? 0 : Number.isInteger(pct * 10) ? 1 : 2);

/** Vacío no es cinco: antes se guardaba 5 sin decir nada. */
export function leerComision(valor: string): Leido<number> {
  if (!valor.replace("%", "").trim()) return malo("Escribe tu comisión, por ejemplo 5 o 4,5. Si no cobras, escribe 0.");
  return leerPorcentaje(valor);
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** El plan sale en punto: 7:30 le llegaría a las 8:00 (regla de `yaTocaPlan`, lib/asistente/plan.ts); después de las 23, a las 23:00. */
export function horaEnQueLlega(hora: string): string {
  const m = HORA.test(hora.slice(0, 5)) ? minutosDe(hora.slice(0, 5)) : 7 * 60;
  return `${String(Math.min(23, Math.ceil(m / 60))).padStart(2, "0")}:00`;
}

/** "07:00" → "7:00 a. m." */
export function horaPlanTexto(hora: string): string {
  const h = Number(hora.slice(0, 2));
  return `${h % 12 || 12}:${hora.slice(3, 5)}\u00a0${h < 12 ? "a.\u00a0m." : "p.\u00a0m."}`;
}

/** Las horas para elegir (de 5 a 12) y la que ya tiene, si es otra. */
export function horasDelPlan(actual: string): { valor: string; nombre: string }[] {
  const horas = Array.from({ length: 8 }, (_, i) => `${String(i + 5).padStart(2, "0")}:00`);
  const puesta = horaEnQueLlega(actual);
  return [...new Set([...horas, puesta])].sort().map((valor) => ({ valor, nombre: horaPlanTexto(valor) }));
}

export function leerHoraPlan(valor: string): Leido<string> {
  return /^([01]\d|2[0-3]):00$/.test(valor) ? { ok: true, valor } : malo("Elige una hora de la lista.");
}

// --- Precios de la búsqueda de dueños -----------------------------------------------------------------------------

/** Por debajo de esto no es el precio de una casa en venta: «300» casi siempre quiso decir 300.000. */
const PRECIO_MINIMO_CREIBLE = 1000;

function leerPrecio(valor: string): Leido<number | null> {
  const n = leerCifra(valor);
  if (n === "invalido") return malo(NO_ENTENDI_MONTO);
  if (n !== null && n > 0 && n < PRECIO_MINIMO_CREIBLE) return malo(`$${miles(n)} es muy poco para una casa en venta. Si son miles, escríbelo completo: ${miles(n * 1000)}.`);
  // Un "desde 0" es no tener mínimo.
  return { ok: true, valor: n === 0 ? null : n };
}

export interface RangoPrecios {
  min: number | null;
  max: number | null;
}

export function leerRangoPrecios(desde: string, hasta: string): { ok: true; valor: RangoPrecios } | { ok: false; motivo: string; campo: "precio_min" | "precio_max" } {
  const min = leerPrecio(desde);
  if (!min.ok) return { ...min, campo: "precio_min" };
  const max = leerPrecio(hasta);
  if (!max.ok) return { ...max, campo: "precio_max" };
  if (min.valor !== null && max.valor !== null && min.valor > max.valor) {
    return { ok: false, motivo: `Tiene que ser mayor que el de «Desde» ($${miles(min.valor)}).`, campo: "precio_max" };
  }
  return { ok: true, valor: { min: min.valor, max: max.valor } };
}

/** "de $250.000 a $2.000.000", "desde $250.000", "hasta $500.000" o "de cualquier precio". */
export function rangoTexto({ min, max }: RangoPrecios): string {
  if (min !== null && max !== null) return `de $${miles(min)} a $${miles(max)}`;
  if (min !== null) return `desde $${miles(min)}`;
  if (max !== null) return `hasta $${miles(max)}`;
  return "de cualquier precio";
}
