import type { Cliente } from "@/lib/crm/cartera";
import { NIVEL_INTERES } from "@/lib/crm/lista-clientes";
import { montoClaro } from "@/lib/crm/contable";
import { monedaDe, montoExacto } from "@/lib/crm/dinero";
import type { Busca } from "@/lib/crm/perfil";
import { encaja } from "@/lib/crm/perfil";
import { contraLista } from "@/lib/panel/inicio-reglas";
import type { CasaCompleta, FilaChat } from "./filas";

// Lo que se dice de un cliente de una mirada: de dónde llegó, qué quiere, qué falta saber y qué repasar antes de llamarlo. Puro.

/** Las mismas palabras de la lista de Clientes. */
const ORIGEN: Record<string, { corto: string; frase: string }> = {
  referido: { corto: "Recomendado", frase: "Llegó recomendado" },
  whatsapp: { corto: "WhatsApp", frase: "Llegó por WhatsApp" },
  anuncio: { corto: "Encuentra24", frase: "Llegó por Encuentra24" },
  correo: { corto: "Correo", frase: "Llegó por correo" },
  busqueda: { corto: "Búsqueda de dueños", frase: "Llegó de la búsqueda de dueños" },
  otro: { corto: "En persona", frase: "Llegó en persona" },
};
const DEL_SITIO = { corto: "Tu sitio web", frase: "Llegó desde tu sitio web" };
const SIN_ORIGEN = { corto: "No se sabe de dónde llegó", frase: "Llegó" };

/** El sitio web no tiene un origen propio en la base: se sabe porque pidió allá su visita. */
export const vinoDelSitio = (actividades: { texto: string }[]): boolean => actividades.some((a) => /desde el sitio web/iu.test(a.texto));
export const comoLlego = (origen: string | null, delSitio: boolean) => (delSitio && (origen === "whatsapp" || !origen) ? DEL_SITIO : (ORIGEN[origen ?? ""] ?? SIN_ORIGEN));

export const TONO_INTERES = { caliente: "verde", tibio: "ambar", frio: "gris" } as const;
/** Sin razones es que todavía no ha hecho nada: también se dice, o «ver por qué» abriría una lista vacía. */
export const interesEn = (i: Cliente["interes"]) =>
  i && { nombre: NIVEL_INTERES[i.nivel], tono: TONO_INTERES[i.nivel], razones: i.razones.length > 0 ? i.razones : ["Todavía no ha escrito ni ha visto casas"] };

const cuartos = (n: number) => `${n} ${n === 1 ? "cuarto" : "cuartos"}`;
const listaO = (partes: string[]) => (partes.length > 1 ? `${partes.slice(0, -1).join(", ")} o ${partes.at(-1)}` : (partes[0] ?? ""));

/** "Comprar casa en Escazú o Santa Ana, 3 cuartos, hasta $1.150.000". null si no ha dicho nada. */
export function queQuiere(b: Busca): string | null {
  const accion = b.operacion === "venta" ? "Comprar" : b.operacion === "alquiler" ? "Alquilar" : null;
  const que = [accion, b.tipo?.toLowerCase(), b.zonas?.length ? `en ${listaO(b.zonas)}` : null].filter(Boolean).join(" ");
  const tope = b.presupuesto_max ? `hasta ${montoExacto(b.presupuesto_max, monedaDe(b.moneda))}${b.operacion === "alquiler" ? " al mes" : ""}` : null;
  const todo = [que, b.habitaciones ? cuartos(b.habitaciones) : null, tope].filter(Boolean).join(", ");
  return todo ? todo.charAt(0).toUpperCase() + todo.slice(1) : null;
}

export type DatoQueFalta = "operacion" | "zonas" | "presupuesto" | "cuartos";
/** Lo que hay que saber para poder ofrecerle algo, en el orden en que se pregunta. */
export function faltaSaber(b: Busca): { dato: DatoQueFalta; pregunta: string }[] {
  const conCuartos = !b.tipo || !/lote|finca|local|oficina|terreno/iu.test(b.tipo);
  return [
    ...(b.operacion ? [] : [{ dato: "operacion" as const, pregunta: "¿Compra o alquila?" }]),
    ...(b.zonas?.length ? [] : [{ dato: "zonas" as const, pregunta: "¿En qué zona?" }]),
    ...(b.presupuesto_max ? [] : [{ dato: "presupuesto" as const, pregunta: b.operacion === "alquiler" ? "¿Hasta cuánto al mes?" : "¿Hasta cuánto puede pagar?" }]),
    ...(b.habitaciones || !conCuartos ? [] : [{ dato: "cuartos" as const, pregunta: "¿Cuántos cuartos?" }]),
  ];
}

/** Hasta `n` letras, sin partir la última palabra. */
export function corto(t: string, n: number): string {
  const letras = Array.from(t);
  if (letras.length <= n) return t;
  const cabe = letras.slice(0, n - 1).join("");
  const fin = cabe.lastIndexOf(" ");
  return `${(fin > n / 2 ? cabe.slice(0, fin) : cabe).replace(/[\s,;:·-]+$/u, "")}…`;
}

/** Para que ningún renglón empiece con «·» ni parta «4:00 p. m.». */
export const sinPuntoSuelto = (t: string) => t.replaceAll(" · ", "\u00a0· ").replace(/ ([ap])\. m\./gu, "\u00a0$1.\u00a0m.");

/** Lo que conviene tener presente: sus notas o, sin ellas, lo que la asistente resumió del chat. */
export function queRecordar(notas: string | null, chats: Pick<FilaChat, "resumen">[], asistente: string): { texto: string; segun: string | null } | null {
  const renglones = (notas ?? "").split("\n").map((r) => r.trim()).filter(Boolean).slice(0, 2);
  if (renglones.length > 0) return { texto: corto(renglones.join(" · "), 180), segun: null };
  const resumen = chats.map((c) => c.resumen?.trim()).find(Boolean);
  return resumen ? { texto: corto(resumen, 180), segun: `según ${asistente}` } : null;
}

/** "Ofreció $1.100.000 (12 % menos) · ganas $55.000", o "Casa en Escazú · pide $1.250.000 · ganas $62.500". null si no hay nada en juego. */
export function queHayEnJuego(c: Pick<Cliente, "activo" | "oferta_monto" | "oferta_moneda" | "comision" | "operacion">, casa: { titulo: string; precio: number | string | null; moneda: string | null } | null): string | null {
  if (!c.activo) return null;
  const alMes = c.operacion === "alquiler" ? " al mes" : "";
  const ganas = c.comision.monto > 0 ? `ganas ${montoClaro(c.comision.monto, c.comision.moneda)}` : null;
  const oferta = Number(c.oferta_monto ?? 0);
  if (oferta > 0) {
    const moneda = monedaDe(c.oferta_moneda);
    const lista = Number(casa?.precio ?? 0);
    const contra = lista > 0 && moneda === monedaDe(casa?.moneda) ? contraLista((oferta - lista) / lista) : null;
    return [`Ofreció ${montoClaro(oferta, moneda)}${alMes}${contra ? ` (${contra})` : ""}`, ganas].filter(Boolean).join(" · ");
  }
  if (!casa) return null;
  const pide = Number(casa.precio ?? 0) > 0 ? `pide ${montoClaro(Number(casa.precio), monedaDe(casa.moneda))}${alMes}` : null;
  // Un nombre largo se corta: lo que no puede faltar es el dinero.
  return [corto(casa.titulo, 36), pide, ganas].filter(Boolean).join(" · ");
}

/** De quien se perdió: si volvió a escribir y las casas que entraron después y le sirven. */
export function despuesDePerderse(c: Pick<Cliente, "etapa" | "etapa_at" | "busca">, escribio: string | null, casas: CasaCompleta[]): { volvio: string | null; nuevas: CasaCompleta[] } {
  if (c.etapa !== "perdido") return { volvio: null, nuevas: [] };
  const desde = Date.parse(c.etapa_at);
  return {
    volvio: escribio && Date.parse(escribio) > desde ? escribio : null,
    nuevas: casas
      .filter((x) => x.estado === "activa" && Date.parse(x.created_at) > desde && encaja(c.busca, { ...x, precio: x.precio === null ? null : Number(x.precio), moneda: monedaDe(x.moneda) }))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)),
  };
}
