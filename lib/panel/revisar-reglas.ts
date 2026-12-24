import { etiquetaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { montoExacto } from "../crm/dinero";
import { resumenBusca, type Etapa } from "../crm/perfil";
import type { CasaPropuesta, ClientePropuesta } from "../crm/propuestas";
import { precio, textoBanos } from "../formato";
import { esObjeto } from "./almacen";
import { haceDias, tareasDe, type AvisoPanel } from "./atencion-reglas";
import type { Chat, MensajeChat, PropuestaChat } from "./chat";
import { enUnaLinea } from "./chat-reglas";
import { paraBuscar } from "./formato-panel";
import { mismosDatos, type Resultado } from "./resultado";

// Las reglas de la pantalla Revisar: qué pestaña se abre, quién sigue al resolver uno y qué se dice de cada casa. Puro; lo que se
// lee de la base está en `pendientes.ts` y `propuestas.ts`.

export type VistaRevisar = "respuestas" | "casas";

/** La dirección de siempre para llegar a las casas (Inicio y los avisos enlazan ahí). */
export const ANCLA_CASAS = "casas-para-clientes";
/** Una sola de esas casas: `/panel/revisar?ver=casas#casa-<id>`. */
export const anclaDeCasa = (id: string) => `casa-${id}`;
/** Los que esperan y todavía no tienen respuesta lista se atienden en Chats. */
export const CHATS_QUE_ESPERAN = "/panel/conversaciones?ver=esperan";

/** La pestaña que se pide; si no se pide ninguna, la que tiene algo que hacer: primero las respuestas, porque alguien espera. */
export function vistaDe(pedido: { ver?: string | null; chat?: string | null; ancla?: string | null }, hay: { respuestas: number; casas: number }): VistaRevisar {
  if (pedido.ver === "respuestas" || pedido.ver === "casas") return pedido.ver;
  if (pedido.ancla === `#${ANCLA_CASAS}` || pedido.ancla?.startsWith(`#${anclaDeCasa("")}`)) return "casas";
  if (pedido.chat) return "respuestas";
  return hay.respuestas === 0 && hay.casas > 0 ? "casas" : "respuestas";
}

/** La casa que pide la dirección, cuando su pestaña ya está a la vista: escondida no hay a dónde bajar. */
export const casaPedida = (vista: VistaRevisar, ancla: string): string | null => (vista === "casas" && ancla.startsWith(`#${anclaDeCasa("")}`) ? ancla.slice(1) : null);

/** Lo que hay que hacer cuando ya no queda nadie por revisar: lo mismo que cuentan Inicio y la campana, sin los que esperan (van arriba). */
export const loQueSigue = (avisos: AvisoPanel[]): AvisoPanel[] => tareasDe(avisos).filter((a) => a.urgencia !== "ya");

/**
 * A quién se pasa cuando `ido` sale de la fila: el que le seguía y, si era el último, el de antes. `antes` y `ahora` son la fila en
 * orden, de un momento y del siguiente. null si ya no queda nadie.
 */
export function siguienteDe(antes: string[], ahora: string[], ido: string): string | null {
  const lugar = antes.indexOf(ido);
  const quedan = new Set(ahora.filter((x) => x !== ido));
  return antes.slice(lugar + 1).find((x) => quedan.has(x)) ?? antes.slice(0, Math.max(0, lugar)).findLast((x) => quedan.has(x)) ?? [...quedan][0] ?? null;
}

/**
 * A quién se abre cuando cambia la fila o la dirección (`pedida` es el `?chat=`). Si la que estaba abierta salió sin que ella la tocara
 * (la atendió en otro lado) o se pidió a alguien que ya no espera, `seFue` dice quién: abrir a otra persona sin explicarlo confunde.
 */
export function abrirEnFila(
  antes: { ids: string[]; pedida: string | null; elegida: string | null },
  ahora: { ids: string[]; pedida: string | null },
  tocada: string | null,
): { elegida: string | null; seFue: string | null } | null {
  const { pedida } = ahora;
  if (pedida && pedida !== antes.pedida && pedida !== antes.elegida) {
    if (ahora.ids.includes(pedida)) return { elegida: pedida, seFue: null };
    return { elegida: antes.elegida && ahora.ids.includes(antes.elegida) ? antes.elegida : (ahora.ids[0] ?? null), seFue: pedida };
  }
  if (antes.elegida && ahora.ids.includes(antes.elegida)) return null;
  if (!antes.elegida) return ahora.ids[0] ? { elegida: ahora.ids[0], seFue: null } : null;
  return { elegida: siguienteDe(antes.ids, ahora.ids, antes.elegida), seFue: antes.elegida === tocada ? null : antes.elegida };
}

/** Los que se llaman igual que otra persona de `personas`: sin el teléfono a la vista no se sabe a cuál se le manda. */
export function nombresRepetidos(personas: { id: string; nombre: string | null }[]): Set<string> {
  const porNombre = new Map<string, Set<string>>();
  for (const { id, nombre } of personas) {
    const clave = paraBuscar(nombre ?? "");
    if (clave) porNombre.set(clave, (porNombre.get(clave) ?? new Set()).add(id));
  }
  return new Set([...porNombre.values()].filter((ids) => ids.size > 1).flatMap((ids) => [...ids]));
}

export interface ClienteDeCasa {
  id: string;
  nombre: string | null;
  telefono: string;
  etapa: Etapa;
  /** Por qué le sirve: "Busca en Escazú", "Entra en su presupuesto". `ojo`: en eso no calza del todo ("Se pasa 8 % de su presupuesto"). */
  porque: { texto: string; ojo: boolean }[];
  /** Por qué no se le puede escribir desde aquí; null si WhatsApp deja. */
  cerrada: string | null;
  /** Hay otra persona en la lista con el mismo nombre. */
  repetido: boolean;
}

/** Una casa nueva y a quiénes les sirve, con las fechas y los montos ya escritos. */
export interface CasaDeRevisar {
  casa: CasaPropuesta;
  precio: string;
  /** "Escazú", "3 cuartos", "2½ baños". */
  datos: string[];
  /** Cuándo entró: "hoy", "ayer", "hace 5 días". */
  entro: string;
  clientes: ClienteDeCasa[];
}

export interface GrupoDeCasa {
  casa: CasaPropuesta;
  clientes: { cliente: ClientePropuesta; porque: string[]; ventana: { abierta: boolean; razon: string | null } }[];
}

/** `repetidos`: quienes se llaman igual que otro de todos sus clientes (`nombresRepetidos`); sin él, solo entre los de estas casas. */
export function casasDeRevisar(grupos: GrupoDeCasa[], ahora: Date, zona: string, repetidos = nombresRepetidos(grupos.flatMap((g) => g.clientes.map((c) => c.cliente)))): CasaDeRevisar[] {
  const hoy = fechaIso(fechaLocal(ahora, zona));
  return grupos
    .filter((g) => g.clientes.length > 0)
    .map(({ casa, clientes }) => ({
      casa,
      precio: casa.precio ? `${precio(Number(casa.precio), casa.moneda)}${casa.operacion === "alquiler" ? " al mes" : ""}` : "Sin precio",
      datos: [casa.zona?.trim() || null, casa.habitaciones ? `${casa.habitaciones} ${casa.habitaciones === 1 ? "cuarto" : "cuartos"}` : null, casa.banos ? textoBanos(Number(casa.banos)) : null].filter(
        (x): x is string => !!x,
      ),
      entro: haceDias(diasEntreFechas(fechaIso(fechaLocal(new Date(casa.created_at), zona)), hoy)),
      clientes: clientes.map(({ cliente, porque, ventana }) => ({
        id: cliente.id,
        nombre: cliente.nombre?.trim() || null,
        telefono: cliente.telefono,
        etapa: cliente.etapa as Etapa,
        // Si lo que busca no da para una razón, al menos lo que pidió.
        porque: (porque.length ? porque : [resumenBusca(cliente.busca ?? {})].filter(Boolean)).map((texto) => ({ texto, ojo: /^Se pasa /.test(texto) })),
        cerrada: ventana.abierta ? null : (ventana.razon ?? "WhatsApp no deja escribirle desde aquí. Ábrelo en tu WhatsApp."),
        repetido: repetidos.has(cliente.id),
      })),
    }));
}

const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** `deCasas`: el que en el teléfono sobra, porque ya lo dice la pestaña. */
export interface HechoDeArriba {
  texto: string;
  href?: string;
  deCasas?: true;
}

/** La línea debajo del título, con hechos: "5 por revisar", "3 sin contestar" (están en Chats), "3 casas para 7 clientes". */
export function resumenRevisar(d: { esperan: number; sinContestar: number; casas: CasaDeRevisar[] }): HechoDeArriba[] {
  const personas = new Set(d.casas.flatMap((c) => c.clientes.map((x) => x.id))).size;
  const hechos: HechoDeArriba[] = [];
  if (d.esperan) hechos.push({ texto: d.sinContestar ? `${d.esperan} por revisar` : cuantos(d.esperan, "cliente te espera", "clientes te esperan") });
  if (d.sinContestar) hechos.push({ texto: d.esperan ? `${d.sinContestar} sin contestar` : cuantos(d.sinContestar, "cliente sin contestar", "clientes sin contestar"), href: CHATS_QUE_ESPERAN });
  if (hechos.length === 0) hechos.push({ texto: "Nadie te espera" });
  if (d.casas.length) hechos.push({ texto: `${cuantos(d.casas.length, "casa", "casas")} para ${cuantos(personas, "cliente", "clientes")}`, deCasas: true });
  return hechos;
}

/** El par cliente y casa, para reconocerlo en la pantalla. */
export const parDe = (cliente: string, casa: string) => `${cliente}.${casa}`;

// ---------- Quien espera ----------

const enMedio = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** Lo que más pesa para contestarle, de una vez: qué ofreció o qué casa quiere y su próxima visita; si no hay nada, lo que busca. */
export function hechosDe(t: Pick<Chat, "oferta" | "casa" | "proximaVisita" | "cliente">, zona: string): string[] {
  const { oferta, casa, proximaVisita } = t;
  const hechos = [
    oferta ? `Ofreció ${montoExacto(oferta.monto, oferta.moneda)}${casa ? ` por ${casa.titulo}` : ""}` : casa ? `Le interesa ${casa.titulo}` : null,
    proximaVisita ? `Visita: ${enMedio(etiquetaCorta(new Date(proximaVisita.inicio), zona))}${proximaVisita.confirmada ? "" : ", sin confirmar"}` : null,
  ].filter((x): x is string => !!x);
  const busca = resumenBusca(t.cliente.busca);
  return hechos.length || !busca ? hechos : [`Busca: ${busca}`];
}

const LARGO_RESUMEN = 90;

/** Lo de «Sobre X» en una línea, para el teléfono, donde llega plegado: lo que ella anotó de él pesa más que lo que se puede averiguar. */
export function resumenSobre(t: Pick<Chat, "recordatorio" | "casa" | "oferta" | "historia"> & { cliente: Pick<Chat["cliente"], "notas" | "busca"> }): string {
  const nota = enUnaLinea(t.cliente.notas ?? "") || enUnaLinea(t.recordatorio?.nota ?? "");
  if (nota) return nota.length > LARGO_RESUMEN ? `${nota.slice(0, LARGO_RESUMEN).trimEnd()}…` : nota;
  const hay = [resumenBusca(t.cliente.busca) && "lo que busca", t.casa && (t.oferta ? "la casa por la que ofreció" : "la casa que le interesa"), t.historia.length > 0 && "lo último que pasó", "su teléfono"].filter((x): x is string => !!x);
  const frase = hay.length > 1 ? `${hay.slice(0, -1).join(", ")} y ${hay.at(-1)}` : hay[0]!;
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

/**
 * Desde qué mensaje se muestra: lo último que se le dijo (`previo`) y todo lo que escribió después; lo de antes queda a un toque, y
 * `apretado` (la caja es alta) también lo que se le dijo. Lo último que dijo el cliente sale siempre, aunque espere desde más tarde (la
 * asistente le contestó «se lo paso» y ahí quedó).
 */
export function desdeCual(mensajes: Pick<MensajeChat, "cuando" | "autor">[], espera: string, apretado = false): { desde: number; previo: boolean } {
  const o = (i: number) => (i < 0 ? mensajes.length : i);
  let suyo = o(mensajes.findLastIndex((m) => m.autor === "cliente"));
  while (mensajes[suyo - 1]?.autor === "cliente") suyo--;
  const primero = Math.min(suyo, o(mensajes.findIndex((m) => Date.parse(m.cuando) >= Date.parse(espera))));
  const previo = !apretado && primero > 0 && primero < mensajes.length;
  return { desde: previo ? primero - 1 : Math.max(0, Math.min(primero, mensajes.length - 1)), previo };
}

/** Las letras que caben en un renglón de la caja en un teléfono de 360 px. */
const LETRAS_POR_RENGLON = 34;
/** Lo que miden, en renglones, un aviso o lo que además pasa con la visita. */
export const RENGLONES_DE_AVISO = 4;
/**
 * Cuánto ocupa la caja en un teléfono, con lo que va junto (`demas`, en renglones). Va pegada abajo con los botones, y si es alta taparía
 * lo que dijo el cliente: con "algo" ya no se pega en uno chico y con "mucho", en ninguno (revisar.css). Se decide con la respuesta como
 * llegó, no con lo que se va escribiendo.
 */
export function altoDeCaja(p: Pick<PropuestaChat, "texto" | "pasa" | "vieja" | "anterior" | "impedimento"> | null, demas = 0): "algo" | "mucho" | undefined {
  if (p && (p.vieja || p.anterior || p.impedimento)) return "mucho";
  const suya = p ? p.texto.split("\n").reduce((n, r) => n + Math.max(1, Math.ceil(r.length / LETRAS_POR_RENGLON)), p.pasa ? RENGLONES_DE_AVISO : 0) : 2;
  return suya + demas > 8 ? "mucho" : suya + demas > 4 ? "algo" : undefined;
}

interface Tramo {
  arriba: number;
  abajo: number;
}
/** Lo menos que puede quedar a la vista de un botón para acertarle. */
const SE_ALCANZA = 24;

/**
 * Cuánto baja la pantalla al abrir a alguien: lo justo para que la caja (`pie`) no tape lo último que dijo (`dicho`) y se vean los botones.
 * Si así algo de la `cabecera` quedaría cortado por la `barra` de arriba, baja hasta `tope`: la persona de primera y lo de arriba, fuera.
 * Todo en px desde arriba de la ventana; `libre` es donde termina lo que se ve (en el teléfono, la barra de abajo).
 */
export function cuantoBaja(d: { dicho: number; pie: Tramo; libre: number; tope: number; barra: number; cabecera: Tramo[] }): number {
  const baja = Math.max(d.dicho - d.pie.arriba, d.pie.abajo - d.libre);
  if (baja <= 0) return 0;
  const cortado = d.cabecera.some((c) => {
    const arriba = c.arriba - baja;
    const abajo = c.abajo - baja;
    return abajo > d.barra ? abajo - d.barra < Math.min(SE_ALCANZA, abajo - arriba) : abajo > 0 && arriba < 0;
  });
  return Math.max(0, Math.ceil(cortado ? d.tope : Math.min(d.tope, baja)));
}

// ---------- Lo que queda guardado en la pestaña ----------

const esCodigoCorto = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f.-]{1,80}$/i.test(x);

/** A quién se le abrió WhatsApp y falta saber si se le escribió. */
export const listaDeCodigos = (v: unknown): string[] | null => (Array.isArray(v) && v.length <= 200 && v.every(esCodigoCorto) ? v : null);

/** Lo que lleva a medio escribir: por chat, por respuesta o por cliente y casa. */
export type Escritos = Record<string, string>;
export const textosPorChat = (v: unknown): Escritos | null =>
  esObjeto(v) && Object.keys(v).length <= 200 && Object.entries(v).every(([k, t]) => esCodigoCorto(k) && typeof t === "string" && t.length <= 10_000) ? (v as Escritos) : null;
/** Con lo último de `clave`. Se quedan los 50 más recientes, para que la pestaña no los junte sin fin. */
export const conEscrito = (escritos: Escritos, clave: string, texto: string): Escritos => Object.fromEntries([...Object.entries(escritos).filter(([c]) => c !== clave), [clave, texto]].slice(-50));

/** Lo que llevaba escrito en la respuesta que corregía (`corregia`), si el cliente escribió otra vez y la de ahora (`clave`) ya es otra. */
export const loDeAntes = (escritos: Escritos, corregia: string, clave: string): string | undefined => (corregia === clave || clave in escritos ? undefined : escritos[corregia]);

export interface DudaLeida {
  duda: string;
  datos: FormData;
}

/**
 * El servidor pregunta antes de mandar («Diego escribió después de esta respuesta»). Si al leerlo ella corrigió el texto, el formulario
 * manda lo nuevo sin el sí y el servidor vuelve a preguntar lo mismo: esa duda ya la leyó, así que sale lo corregido.
 */
export async function sinPreguntarDosVeces(accion: (f: FormData) => Promise<Resultado>, f: FormData, leida: { current: DudaLeida | null }): Promise<Resultado> {
  const r = await accion(f);
  const antes = leida.current;
  leida.current = !r.ok && r.seguir ? { duda: r.error, datos: f } : null;
  if (r.ok || antes?.duda !== r.error || mismosDatos(antes.datos, f)) return r;
  f.set("seguro", "si");
  return accion(f);
}
