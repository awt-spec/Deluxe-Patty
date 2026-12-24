import type { MensajeChat } from "@/lib/panel/chat";
import type { Resultado } from "@/lib/panel/resultado";

// Lo que decide la caja de escribir. Puro.

/** Un toque las pone en la caja y se pueden cambiar antes de mandar. */
export const RAPIDAS = [
  ["¿Coordinamos visita?", "¿Le gustaría que coordinemos una visita para conocerla?"],
  ["Le envío fotos", "Con gusto le envío más fotos."],
  ["Lo confirmo", "Déjeme confirmarlo y le escribo en un momento."],
  ["¿Presupuesto?", "¿Qué presupuesto tiene en mente?"],
  ["¿Qué zona?", "¿En qué zona le gustaría vivir?"],
  ["Gracias", "Muchas gracias, quedo atenta a cualquier consulta."],
] as const;

export const conLaRapida = (escrito: string, rapida: string) => (escrito.trim() ? `${escrito.trimEnd()} ${rapida}` : rapida);

/** Lo que no salió vuelve a la caja, delante de lo que ella alcanzó a escribir mientras tanto. */
export const devolver = (noSalio: string, escrito: string) => (escrito.trim() ? `${noSalio.trimEnd()}\n${escrito}` : noSalio);

/** Lo de abajo del chat: `cual` es la respuesta por aprobar, y `elegida` lo que ella tocó, mientras siga habiendo una. */
export interface Vista {
  cual: string | null;
  elegida: "patty" | "otra" | null;
}
/** Si la respuesta llega mientras ella escribe, graba o elige fotos (`ocupada`), se queda su caja y la propuesta se le ofrece arriba. */
export const alCambiarRespuesta = (antes: Vista, cual: string | null, ocupada: boolean): Vista => ({
  cual,
  elegida: cual === null ? null : (antes.elegida ?? (antes.cual === null && ocupada ? "otra" : null)),
});

/**
 * Al volver al chat (o recargar) con algo suyo a medias, sale su caja y la propuesta se le ofrece arriba: si saliera la propuesta, lo que
 * escribió parecería perdido. No si también le puso mano a la propuesta (`laToco`), ni si ya eligió qué ver.
 */
export const siguioEnLaSuya = (vista: Vista, suyo: string | undefined, laToco: boolean): boolean => vista.cual !== null && vista.elegida === null && !laToco && !!suyo?.trim();

/** Más que estos no se guardan: se olvidan los que llevan más tiempo sin tocarse. */
const MAX_ESCRITOS = 100;

export type Escritos = Record<string, string>;
/** El último que se toca queda de último. Vacío también se guarda: borrar entera la respuesta propuesta no la trae de vuelta. */
export function conEscrito(escritos: Escritos, clave: string, texto: string): Escritos {
  if (escritos[clave] === texto) return escritos;
  const otros = Object.entries(escritos).filter(([c]) => c !== clave);
  return Object.fromEntries([...otros.slice(1 - MAX_ESCRITOS), [clave, texto]]);
}
export const sinEscritos = (escritos: Escritos, claves: (string | null)[]): Escritos =>
  claves.some((c) => c !== null && c in escritos) ? Object.fromEntries(Object.entries(escritos).filter(([c]) => !claves.includes(c))) : escritos;

/**
 * La respuesta que ella corregía (`corregia`) se quitó sin que tocara «No mandar»: le mandó una casa o una nota de voz, o la quitó desde
 * otro aparato. Lo que llevaba escrito pasa a la caja de ella. Si esa respuesta sí salió, no: le llegaría repetido.
 */
export function pasarALaSuya(escritos: Escritos, chat: string, corregia: string, mensajes: Pick<MensajeChat, "id" | "descartado">[]): Escritos {
  const llevaba = escritos[corregia];
  if (!llevaba?.trim() || !mensajes.some((m) => m.id === corregia && m.descartado)) return escritos;
  return conEscrito(sinEscritos(escritos, [corregia]), chat, devolver(llevaba, escritos[chat] ?? ""));
}

/** Si lo mandado ya se ve en la conversación, «Enviado a Laura.» sobra. Lo que diga de más («No lo mandes otra vez…») se muestra. */
export function sinLoObvio<R extends Resultado>(r: R, obvio: string): R {
  if (!r.ok || !r.aviso?.startsWith(obvio)) return r;
  const resto = r.aviso.slice(obvio.length).trim();
  return { ...r, aviso: resto || undefined };
}

/** Si después de uno que no le llegó ya se le mandó lo mismo y sí salió: ofrecer mandarlo otra vez se lo haría llegar repetido. */
export function yaSeReenvio(m: MensajeChat, mensajes: MensajeChat[]): boolean {
  if (m.cuerpo.tipo !== "texto") return false;
  const texto = m.cuerpo.texto.trim();
  const despues = mensajes.slice(mensajes.findIndex((x) => x.id === m.id) + 1);
  return despues.some((x) => x.autor !== "cliente" && !x.descartado && x.entrega !== "fallido" && x.cuerpo.tipo === "texto" && x.cuerpo.texto.trim() === texto);
}

/** Los globos de lo que va saliendo empiezan así hasta que el servidor trae el de verdad. */
export const ENVIANDO = "enviando-";

export const globoProvisional = (texto: string, id: string, cuando: string): MensajeChat => ({
  id: `${ENVIANDO}${id}`,
  autor: "corredor",
  cuando,
  cuerpo: { tipo: "texto", texto },
  entrega: null,
  descartado: false,
  corregido: false,
});
