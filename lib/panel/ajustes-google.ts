// A dónde se vuelve después de dar el permiso en Google. Viaja con el estado (la cookie google_estado), así que sale de una
// lista fija: nunca una dirección que venga de afuera.

import { rutaAjustes } from "./ajustes-secciones";

const DESTINOS = { empezar: "/panel/empezar?paso=google" } as const;
type DestinoGoogle = keyof typeof DESTINOS;

const esDestino = (v: string | null | undefined): v is DestinoGoogle => !!v && Object.hasOwn(DESTINOS, v);

/** El estado de siempre (azar y corredor) y, si se pidió desde una de esas pantallas, cuál. */
export function estadoGoogle(azar: string, corredorId: string, volver: string | null): string {
  return [azar, corredorId, ...(esDestino(volver) ? [volver] : [])].join(".");
}

/** La pantalla a la que se vuelve, con su aviso. Sin destino, o con uno que no es de la lista, el resumen de Ajustes. */
export function vueltaDeGoogle(volver: string | null | undefined, aviso: string): string {
  return `${esDestino(volver) ? DESTINOS[volver] : rutaAjustes("resumen")}&aviso=${encodeURIComponent(aviso)}`;
}

/** El destino que quedó en el estado: la tercera parte (las cookies de antes no la traen). */
export const destinoDelEstado = (estado: string | undefined): string | undefined => estado?.split(".")[2];
