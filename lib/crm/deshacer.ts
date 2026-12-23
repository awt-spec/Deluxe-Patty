import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// "Deshacer" en las acciones de clientes. Lo de antes viaja al navegador y vuelve, así que va firmado: sin la firma, un formulario
// armado a mano podría inventar una venta que nunca pasó por las reglas del cierre. Y solo se repone si el cliente sigue como la
// acción lo dejó: si alguien lo cambió después (otra pestaña, la asistente), no se le pasa por encima. Solo en el servidor.

type Valores = Record<string, unknown>;

export interface Vuelta {
  corredor: string;
  cliente: string;
  /** Hasta cuándo sirve (en milisegundos). */
  vence: number;
  /** Las columnas que cambió la acción, como estaban. */
  antes: Valores;
  /** Huella de cómo las dejó. */
  quedo: string;
  /** Lo que anotó en la Historia, y el "último movimiento" del cliente antes y después de anotarlo. */
  historia?: { ids: string[]; antes: string | null; despues: string | null };
  casa?: { id: string; antes: string; despues: string };
  visitas?: { id: string; estado: string }[];
}

/** De sobra para el aviso, que dura segundos; más tarde ya nadie recuerda qué deshace. */
const DURA_MS = 60 * 60_000;

/** Todo lo que se compara salió de la base, que escribe el mismo dato siempre igual. */
const huella = (valores: Valores) => createHash("sha256").update(JSON.stringify(valores)).digest("base64url");
/** Las mismas columnas de otra fila. */
export const lasMismas = (de: Valores, fila: object): Valores => Object.fromEntries(Object.keys(de).map((k) => [k, (fila as Valores)[k] ?? null]));

/** Derivada de la clave del backend, que siempre está donde se escriben clientes: una firma de aquí no sirve para nada más. */
function llave(): Buffer | null {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return base ? createHmac("sha256", base).update("deshacer-cliente").digest() : null;
}
const firmar = (cuerpo: string, k: Buffer) => createHmac("sha256", k).update(cuerpo).digest();

/** `despues`: las columnas de `antes` como las devolvió la base al guardar. null si no hay con qué firmar: entonces no se ofrece deshacer. */
export function sellarVuelta(v: Omit<Vuelta, "vence" | "quedo">, despues: Valores, ahora: number): string | null {
  const k = llave();
  if (!k) return null;
  const vuelta: Vuelta = { ...v, vence: ahora + DURA_MS, quedo: huella(despues) };
  const cuerpo = Buffer.from(JSON.stringify(vuelta)).toString("base64url");
  return `${cuerpo}.${firmar(cuerpo, k).toString("base64url")}`;
}

/** Lo sellado, o null si no lo firmó este servidor, es de otro corredor o de otro cliente, o ya venció. */
export function abrirVuelta(sello: string, de: { corredor: string; cliente: string; ahora: number }): Vuelta | null {
  const k = llave();
  const [cuerpo, firma] = sello.split(".");
  if (!k || !cuerpo || !firma) return null;
  const recibida = Buffer.from(firma, "base64url");
  const esperada = firmar(cuerpo, k);
  if (recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return null;
  const v = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")) as Vuelta;
  return v.corredor === de.corredor && v.cliente === de.cliente && v.vence >= de.ahora ? v : null;
}

/** Cómo está el cliente frente a lo que se quiere deshacer. */
export function comoSigue(v: Vuelta, fila: object): "como_antes" | "como_quedo" | "cambio" {
  const ahora = huella(lasMismas(v.antes, fila));
  if (ahora === huella(v.antes)) return "como_antes";
  return ahora === v.quedo ? "como_quedo" : "cambio";
}
