import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Datos que salen hacia el navegador y vuelven, como lo que hace falta para "Deshacer". Van firmados: lo que se repone lo escribe el
// backend, y un formulario armado a mano podría pedirle cualquier cosa. `para` dice qué es y de quién: con el sello de otro no abre.

/** De sobra para el aviso, que dura segundos; más tarde ya nadie recuerda qué deshace. */
const DURA_MS = 60 * 60_000;

/** Derivada de la clave del backend, que siempre está donde se escribe: una firma de aquí no sirve para nada más. */
function firmar(para: string, cuerpo: string): Buffer | null {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return base ? createHmac("sha256", base).update(JSON.stringify(["sello", para, cuerpo])).digest() : null;
}

/** null si no hay con qué firmar: entonces no se ofrece deshacer. */
export function sellar(para: string, datos: unknown, ahora = new Date()): string | null {
  const cuerpo = Buffer.from(JSON.stringify({ vence: ahora.getTime() + DURA_MS, datos })).toString("base64url");
  const firma = firmar(para, cuerpo);
  return firma && `${cuerpo}.${firma.toString("base64url")}`;
}

/** Lo sellado, o null si no lo firmó este servidor, es para otra cosa o ya venció. */
export function abrir<T>(para: string, sello: string, ahora = new Date()): T | null {
  const [cuerpo, firma] = sello.split(".");
  if (!cuerpo || !firma) return null;
  const recibida = Buffer.from(firma, "base64url");
  const esperada = firmar(para, cuerpo);
  if (!esperada || recibida.length !== esperada.length || !timingSafeEqual(recibida, esperada)) return null;
  const { vence, datos } = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")) as { vence: number; datos: T };
  return vence >= ahora.getTime() ? datos : null;
}
