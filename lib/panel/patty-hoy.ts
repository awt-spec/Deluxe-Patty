import type { AvisoPanel } from "./atencion-reglas";

// Lo de hoy en una línea, para abrir el chat con la asistente: "2 clientes te esperan · 1 visita hoy · 3 llamadas". La arma
// el código con los mismos avisos de la campana y el Inicio (nunca dicen cosas distintas) y cada parte lleva a su lugar.

export type ParteDeHoy = { texto: string; href: string; urgente?: boolean };

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Vacía si no hay nada pendiente. Con uno solo, el enlace va directo a él. */
export function lineaDeHoy(avisos: AvisoPanel[]): ParteDeHoy[] {
  const de = (...tipos: AvisoPanel["tipo"][]) => avisos.filter((a) => tipos.includes(a.tipo));
  const parte = (hrefs: string[], uno: string, varios: string, lugar: string, urgente = false): ParteDeHoy[] =>
    hrefs.length ? [{ texto: cuantos(hrefs.length, uno, varios), href: hrefs.length === 1 ? hrefs[0]! : lugar, ...(urgente ? { urgente } : {}) }] : [];
  const dirs = (lista: AvisoPanel[]) => lista.map((a) => a.href);
  // Por cliente, como el número del menú: quien escribió dos veces cuenta una.
  const esperan = [...new Set(dirs(de("respuesta", "hablar")))];
  const dudas = de("duda")[0];
  const duenos = de("duenos")[0];
  return [
    ...parte(esperan, "cliente te espera", "clientes te esperan", "/panel/revisar", true),
    ...parte(dirs(de("no_llego")), "mensaje no llegó", "mensajes no llegaron", "/panel/conversaciones", true),
    ...parte(dirs(de("visita_hoy", "visita_sin_confirmar").filter((a) => a.urgencia === "hoy")), "visita hoy", "visitas hoy", "/panel/agenda?vista=dia"),
    ...parte(dirs(de("visita_sin_resultado")), "visita por anotar", "visitas por anotar", "/panel/agenda?vista=lista&ver=sin_anotar"),
    ...parte(dirs(de("seguimiento")), "llamada", "llamadas", "/panel/clientes?ver=atencion"),
    ...parte(dirs(de("anuncio")), "anuncio por renovar", "anuncios por renovar", "/panel/anuncios"),
    ...(dudas ? [{ texto: cuantos(dudas.cuantos ?? 1, "pregunta para ti", "preguntas para ti"), href: dudas.href }] : []),
    ...(duenos ? [{ texto: cuantos(duenos.cuantos ?? 1, "dueño nuevo", "dueños nuevos"), href: duenos.href }] : []),
  ];
}
