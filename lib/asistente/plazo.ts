// Tiempo para contestarle a un cliente. El webhook de WhatsApp corre en una función de Vercel que se corta a los 300 s
// y Meta ya recibió su 200: si la función se corta, nadie le contesta al cliente. Por eso todo el aviso tiene un plazo
// (240 s desde que llegó, con 60 s de margen para guardar, enviar y avisar) y cada llamada a Claude usa el tiempo que
// queda: con tiempo, su tope y un reintento; con poco, sin reintento y más corta; sin tiempo, no se llama y el corredor
// recibe el aviso de que la asistente no alcanzó a contestar.

/** Plazo de todo el aviso de WhatsApp, desde que llega. */
export const PLAZO_WEBHOOK_MS = 240_000;
/** Lo que se deja para guardar, enviar y avisar después de la última llamada. */
const MARGEN_MS = 15_000;
/** Menos que esto no alcanza para una respuesta útil: mejor avisar al corredor. */
const MINIMO_MS = 8_000;
/** Lo que el SDK espera entre un intento y su reintento (y un poco más). */
const ESPERA_REINTENTO_MS = 5_000;

/** Topes por llamada en la conversación con el cliente. */
export const TOPE_CLASIFICAR_MS = 20_000;
export const TOPE_REDACTAR_MS = 60_000;

/** Lo que va como opciones de la llamada al SDK de Claude. */
export interface OpcionesLlamada {
  timeout: number;
  maxRetries: number;
}

/** Se acabó el plazo antes de una llamada: no se llama a Claude. */
export class SinTiempo extends Error {
  constructor() {
    super("Se acabó el tiempo para contestar");
    this.name = "SinTiempo";
  }
}

/**
 * Tiempo y reintentos de una llamada según lo que queda del plazo (`plazo` en milisegundos de época). Sin plazo (panel,
 * simulador, pruebas), el tope con un reintento.
 */
export function tiempoParaLlamada(plazo: number | undefined, ahoraMs: number, tope: number): OpcionesLlamada {
  if (plazo === undefined) return { timeout: tope, maxRetries: 1 };
  const queda = plazo - ahoraMs - MARGEN_MS;
  if (queda < MINIMO_MS) throw new SinTiempo();
  if (queda >= 2 * tope + ESPERA_REINTENTO_MS) return { timeout: tope, maxRetries: 1 };
  return { timeout: Math.min(tope, queda), maxRetries: 0 };
}
