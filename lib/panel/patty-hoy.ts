import { cuantosSon, type AvisoPanel } from "./atencion-reglas";
import { CHATS_QUE_ESPERAN } from "./revisar-reglas";
import { contadoresDe, type Contadores } from "./secciones";

// Lo de hoy en una línea, para abrir el chat con la asistente: "2 clientes te esperan · 1 visita hoy · 3 recordatorios". La arma
// el código con los mismos avisos de la campana y el Inicio y con los mismos números del menú (nunca dicen cosas distintas), y
// cada parte lleva a su lugar. De esos avisos sale también quién espera, para cuando se lo preguntan.

export type ParteDeHoy = { texto: string; href: string; urgente?: boolean };
/** Lo que contesta /panel/patty/hoy. `numeros`: los del menú en ese mismo momento. */
export type LoDeHoy = { partes: ParteDeHoy[]; numeros: Contadores };

/**
 * El menú muestra lo que había cuando se dibujó la pantalla y la línea de hoy se acaba de leer: si alguien escribió entre tanto, dirían
 * números distintos uno al lado del otro.
 */
export const menuAtrasado = (leidos: Contadores, delMenu: Contadores) => JSON.stringify(leidos) !== JSON.stringify(delMenu);

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const tipos = (avisos: AvisoPanel[], ...cuales: AvisoPanel["tipo"][]) => avisos.filter((a) => cuales.includes(a.tipo));
/** Los que esperan respuesta: los que cuenta el menú en Chats. */
const queEsperan = (avisos: AvisoPanel[]) => tipos(avisos, "respuesta", "hablar", "sin_contestar");

const MAX_QUE_ESPERAN = 20;

/** Quién espera respuesta ahora, para lo que sabe la asistente. Lo que escribió cada cliente no va: lo lee en su chat. */
export function quienesEsperan(avisos: AvisoPanel[]): string {
  const uno = new Map(queEsperan(avisos).map((a) => [a.href, `- ${a.titulo}${a.cuando ? ` (${a.cuando})` : ""}`]));
  if (!uno.size) return "Clientes que esperan respuesta ahora: ninguno.";
  const lineas = [...uno.values()];
  return [
    `Clientes que esperan respuesta ahora (${lineas.length}; se atienden en [Chats](${CHATS_QUE_ESPERAN})):`,
    ...lineas.slice(0, MAX_QUE_ESPERAN),
    ...(lineas.length > MAX_QUE_ESPERAN ? [`- y ${lineas.length - MAX_QUE_ESPERAN} más`] : []),
  ].join("\n");
}

/** Vacía si no hay nada pendiente. Con uno solo, el enlace va directo a él. */
export function lineaDeHoy(avisos: AvisoPanel[]): ParteDeHoy[] {
  const n = contadoresDe(avisos);
  const de = (...cuales: AvisoPanel["tipo"][]) => tipos(avisos, ...cuales);
  /** Quien escribió dos veces es uno. */
  const parte = (lista: AvisoPanel[], total: number, texto: string, lugar: string, urgente = false): ParteDeHoy[] => {
    const hrefs = [...new Set(lista.map((a) => a.href))];
    return total ? [{ texto, href: total === 1 && hrefs.length === 1 ? hrefs[0]! : lugar, ...(urgente ? { urgente } : {}) }] : [];
  };
  const noLlego = de("no_llego");
  // Una fila puede juntar varias (las de hace más de una semana).
  const porAnotar = de("visita_sin_resultado");
  const anotar = cuantosSon(porAnotar);
  // «Por llamar», a donde lleva, suma a los que se enfrían: decirles «llamadas» daría dos números para lo mismo.
  const recordatorios = cuantosSon(de("seguimiento"));
  const dudas = de("duda")[0];
  const duenos = de("duenos")[0];
  return [
    ...parte(queEsperan(avisos), n.chats?.n ?? 0, n.chats?.dice ?? "", CHATS_QUE_ESPERAN, true),
    ...parte(noLlego, noLlego.length, cuantos(noLlego.length, "mensaje no llegó", "mensajes no llegaron"), "/panel/conversaciones", true),
    ...parte(de("visita_hoy", "visita_sin_confirmar"), n.agenda?.n ?? 0, n.agenda?.dice ?? "", "/panel/agenda?vista=dia"),
    ...parte(porAnotar, anotar, cuantos(anotar, "visita por anotar", "visitas por anotar"), porAnotar.find((a) => a.cuantos)?.href ?? "/panel/agenda?vista=lista&ver=sin_anotar"),
    ...parte(de("seguimiento"), recordatorios, cuantos(recordatorios, "recordatorio", "recordatorios"), "/panel/clientes?ver=atencion"),
    ...parte(de("anuncio"), n.anuncios?.n ?? 0, n.anuncios?.dice ?? "", "/panel/anuncios"),
    ...(dudas && n.cerebro ? [{ texto: n.cerebro.dice, href: dudas.href }] : []),
    ...(duenos && n.duenos ? [{ texto: cuantos(n.duenos.n, "dueño nuevo", "dueños nuevos"), href: duenos.href }] : []),
  ];
}
