import { etiquetaHorario, horaCorta } from "@/lib/agenda/formato";
import { fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { textoDeHistoria } from "@/lib/crm/actividades";
import { esComoFue, leerDeCasa, loQueAnoto, montoDeOferta, tituloDeOferta } from "@/lib/crm/casas-historia";
import { citar, cuerpoDe, resumenCuerpo } from "@/lib/panel/chat-reglas";
import { cuandoCorto } from "@/lib/panel/inicio-reglas";
import type { FilaActividad, FilaChat, FilaCorreo, VisitaSuya } from "./filas";
import { repartirVisitas } from "./visitas";

// La Historia de un cliente: un renglón por cada cosa que pasó, de lo más nuevo a lo más viejo. Junta lo que se anotó, sus visitas, sus
// correos y los días en que hablaron por WhatsApp, sin contar dos veces lo mismo. Puro.

export const FILTROS = [
  { id: "todo", nombre: "Todo" },
  { id: "anotado", nombre: "Lo que anoté" },
  { id: "visitas", nombre: "Visitas" },
  { id: "dinero", nombre: "Dinero" },
  { id: "mensajes", nombre: "Mensajes" },
] as const;
export type Filtro = (typeof FILTROS)[number]["id"];
type Grupo = Exclude<Filtro, "todo">;

/** Qué es: de aquí sale su ícono. */
export type Clase = "llamada" | "mensaje" | "persona" | "nota" | "hecho" | "visita" | "falta" | "oferta" | "cierre" | "etapa" | "casa" | "correo" | "chat" | "llego" | "otro";

export interface Hecho {
  clave: string;
  clase: Clase;
  grupos: Grupo[];
  titulo: string;
  detalle: string | null;
  /** Cuándo fue (ISO) y cómo se lee: "10:58 a. m.", "Ayer", "14 ago". */
  cuando: string;
  fecha: string;
  href: string | null;
}
type SinFecha = Omit<Hecho, "fecha">;

const ms = (iso: string) => Date.parse(iso);
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Lo que sigue a «Lo llamé: ». null si se tocó el botón y nada más. */
const despuesDe = (texto: string, prefijo: RegExp) => mayuscula(texto.replace(prefijo, "").trim()) || null;
/** "Casa en Escazú" de «Le propuse Casa en Escazú (P-001)». */
const tituloCon = (texto: string, empieza: string) => texto.slice(empieza.length).replace(/ \([^()]*\)[^()]*$/su, "").trim();

const LLAMADA = /^L[oa] llam[eé]:?\s*\.?/iu;
const ESCRIBI = /^Le escrib[ií]:?\s*\.?/iu;
const PERSONA = /^L[oa] vi en persona:?\s*\.?/iu;
const ATENDIDO = /^Ya l[oa] atend[ií]:?\s*\.?/iu;
const DEL_SITIO = /^Pidió la visita desde el sitio web\.?\s*/iu;

/** Un renglón de los que se anotaron. null: ya sale en otro lado o no cuenta nada nuevo. */
function deActividad(a: FilaActividad, x: { conVisitas: boolean; empezoAlguna: boolean; conCorreo: boolean; ofertaEseDia: boolean; cierreEseDia: boolean }): Omit<SinFecha, "clave" | "cuando"> | null {
  const texto = a.texto.trim();
  const hecho = (clase: Clase, grupos: Grupo[], titulo: string, detalle: string | null = null) => ({ clase, grupos, titulo, detalle, href: null });
  const deCasa = leerDeCasa(texto);
  if (deCasa?.que === "propuesta") return hecho("casa", ["mensajes"], `Le propusiste ${tituloCon(texto, "Le propuse ")}`);
  if (deCasa?.que === "no_le_intereso") return hecho("casa", ["mensajes"], `No le interesó ${tituloCon(texto, "No le interesó ")}`);
  if (deCasa) return hecho("oferta", ["dinero"], texto.replace(/ \([^()]*\)/u, ""));

  if (a.tipo === "llamada") return hecho("llamada", ["anotado"], "Llamada", despuesDe(texto, LLAMADA));
  if (a.tipo === "mensaje") return hecho("mensaje", ["anotado", "mensajes"], "Le escribiste", despuesDe(texto, ESCRIBI));
  if (a.tipo === "visita") {
    if (PERSONA.test(texto)) return hecho("persona", ["anotado", "visitas"], "Se vieron", despuesDe(texto, PERSONA));
    // Lo que el panel escribe solo de cada visita ya está en el renglón de esa visita.
    if (loQueAnoto(a) === null) return x.conVisitas ? null : hecho("visita", ["visitas"], texto);
    return hecho("persona", ["anotado", "visitas"], "Se vieron", texto);
  }
  if (a.tipo === "oferta") {
    const monto = montoDeOferta(texto);
    const casa = tituloDeOferta(texto);
    return hecho("oferta", ["dinero"], monto ? `Ofreció ${monto}${casa ? ` por ${casa}` : ""}` : textoDeHistoria(texto));
  }
  if (a.tipo === "cierre") {
    // El título de la casa también puede llevar un « · ».
    const [que = texto, cuenta = ""] = textoDeHistoria(texto).split(/ · (?=comisión )/u);
    return hecho("cierre", ["dinero"], que, mayuscula(cuenta) || null);
  }
  if (a.tipo === "etapa") {
    const [, etapa, motivo] = /^Pasó a ([^:]+?)(?:: (.+))?$/su.exec(texto) ?? [];
    // «Pasó a Negociando» al lado de la oferta, o «Pasó a Cerró» al lado de la venta, dicen lo mismo dos veces.
    if ((etapa === "Negociando" && x.ofertaEseDia) || (etapa === "Cerró" && x.cierreEseDia)) return null;
    if (etapa === "Perdido" || texto.startsWith("Se perdió")) return hecho("etapa", [], "Se perdió", motivo ?? (texto.replace(/^Se perdió:?\s*/u, "") || null));
    return hecho("etapa", [], texto);
  }
  // Lo de verdad está en los correos leídos; estos renglones son del mismo correo contado otra vez.
  if (a.tipo === "correo") return x.conCorreo && a.autor === "asistente" ? null : hecho("correo", ["mensajes"], ...enDos(texto));

  if (esComoFue(texto)) return x.empezoAlguna ? null : hecho("visita", ["anotado", "visitas"], "Cómo fue la visita", loQueAnoto(a));
  if (texto.startsWith("Se quitó su oferta")) return hecho("oferta", ["dinero"], textoDeHistoria(texto));
  if (texto.startsWith("Hecho: ")) return hecho("hecho", ["anotado"], "Hecho", despuesDe(texto, /^Hecho: /u));
  if (texto.startsWith("Se unió con otro cliente")) return hecho("otro", [], "Se unió con otro cliente", mayuscula(texto.replace(/^Se unió con otro cliente\s*/u, "")) || null);
  if (texto.startsWith("Se pausó ")) return hecho("otro", [], ...enDos(texto.replace(/ \([^()]*\)/u, "")));
  if (DEL_SITIO.test(texto)) return hecho("visita", ["visitas", "mensajes"], "Pidió una visita desde tu sitio web", texto.replace(DEL_SITIO, "").replace(/^Comentario:\s*/iu, "").trim() || null);
  if (ATENDIDO.test(texto)) return hecho("mensaje", ["anotado", "mensajes"], "Le contestaste", despuesDe(texto, ATENDIDO));
  if (a.tipo === "nota") return hecho("nota", ["anotado"], "Nota", texto);
  return hecho("otro", [], ...enDos(texto));
}

/** "Escribió por correo: quiere ver la casa" → el título y lo demás. */
function enDos(texto: string): [string, string | null] {
  const [, titulo, resto] = /^([^:]{3,60}): (.+)$/su.exec(texto) ?? [];
  return titulo ? [titulo, mayuscula(resto!)] : [texto, null];
}

function deVisita(v: VisitaSuya & { falta: boolean }, cancelada: string | null, ahora: Date, zona: string): SinFecha | null {
  const comun = { clave: `visita-${v.id}`, href: `/panel/agenda/visita/${v.id}`, cuando: v.inicio, grupos: (v.comoFue ? ["visitas", "anotado"] : ["visitas"]) as Grupo[] };
  if (v.falta) return { ...comun, clase: "falta", titulo: `Visita${v.titulo ? ` a ${v.titulo}` : ""}`, detalle: "Falta anotar cómo salió" };
  if (v.estado === "cancelada") {
    // Se cancela antes de que llegue el día: su renglón va en la fecha en que se canceló, y si no se sabe, solo si ya pasó.
    const cuando = cancelada ?? (ms(v.inicio) <= ahora.getTime() ? v.inicio : null);
    return cuando === null ? null : { ...comun, cuando, clase: "visita", titulo: `Se canceló la visita${v.titulo ? ` a ${v.titulo}` : ""}`, detalle: v.comoFue ?? `Era el ${etiquetaHorario(new Date(v.inicio), zona)}` };
  }
  if (v.estado === "no_asistio") return { ...comun, clase: "visita", titulo: `No llegó a ${v.titulo ? `ver ${v.titulo}` : "la visita"}`, detalle: v.comoFue };
  return { ...comun, clase: "visita", titulo: v.titulo ? `Vio ${v.titulo}` : "Hizo una visita", detalle: v.comoFue };
}

/** Un renglón por cada día en que hablaron por WhatsApp, con lo último que dijo. */
function deChat(chat: FilaChat, asistente: string, dia: (iso: string) => string): SinFecha[] {
  const dias = new Map<string, FilaChat["mensajes"]>();
  for (const m of chat.mensajes) if (m.autor !== "sistema") dias.set(dia(m.created_at), [...(dias.get(dia(m.created_at)) ?? []), m]);
  return [...dias].map(([clave, mensajes]) => {
    // Vienen del más nuevo al más viejo.
    const suyos = mensajes.filter((m) => m.direccion === "entrante");
    const ultimo = suyos[0] ?? mensajes[0]!;
    const titulo = suyos.length > 1 ? `Te mandó ${suyos.length} mensajes` : suyos.length === 1 ? "Te escribió" : ultimo.autor === "corredor" ? "Le escribiste" : `${asistente} le escribió`;
    return { clave: `chat-${chat.id}-${clave}`, clase: "chat", grupos: ["mensajes"], titulo, detalle: citar(resumenCuerpo(cuerpoDe(ultimo))), cuando: ultimo.created_at, href: `/panel/conversaciones/${chat.id}` };
  });
}

export function historiaDe(e: {
  /** De la más nueva a la más vieja. */
  actividades: FilaActividad[];
  correos: FilaCorreo[];
  chats: FilaChat[];
  visitas: VisitaSuya[];
  /** Cuándo llegó y cómo: siempre es el último renglón. */
  llego: { cuando: string; frase: string; detalle: string | null };
  asistente: string;
  ahora: Date;
  zona: string;
}): Hecho[] {
  const { ahora, zona } = e;
  const dia = (iso: string) => fechaIso(fechaLocal(new Date(iso), zona));
  const diasDe = (tipo: string) => new Set(e.actividades.filter((a) => a.tipo === tipo).map((a) => dia(a.created_at)));
  const [ofertas, cierres, correos] = [diasDe("oferta"), diasDe("cierre"), new Set(e.correos.map((c) => dia(c.created_at)))];

  const canceladas = e.actividades.filter((a) => a.tipo === "visita" && a.texto.trim().endsWith(" cancelada"));
  const seCancelo = (v: VisitaSuya) => canceladas.find((a) => a.texto.includes(etiquetaHorario(new Date(v.inicio), zona)))?.created_at ?? null;

  const hechos: SinFecha[] = [
    ...repartirVisitas(e.visitas, ahora).pasadas.flatMap((v) => deVisita(v, v.estado === "cancelada" ? seCancelo(v) : null, ahora, zona) ?? []),
    ...e.actividades.flatMap((a): SinFecha[] => {
      const suDia = dia(a.created_at);
      const hecho = deActividad(a, {
        conVisitas: e.visitas.length > 0,
        empezoAlguna: e.visitas.some((v) => ms(v.inicio) <= ms(a.created_at)),
        conCorreo: correos.has(suDia),
        ofertaEseDia: ofertas.has(suDia),
        cierreEseDia: cierres.has(suDia),
      });
      return hecho ? [{ ...hecho, clave: a.id, cuando: a.created_at }] : [];
    }),
    ...e.correos.map((c): SinFecha => ({ clave: `correo-${c.gmail_id}`, clase: "correo", grupos: ["mensajes"], titulo: "Te escribió un correo", detalle: c.resumen?.trim() || c.asunto?.trim() || null, cuando: c.created_at, href: null })),
    ...e.chats.flatMap((c) => deChat(c, e.asistente, dia)),
  ];
  return [
    ...hechos.sort((a, b) => ms(b.cuando) - ms(a.cuando)),
    { clave: "llego", clase: "llego", grupos: [], titulo: e.llego.frase, detalle: e.llego.detalle, cuando: e.llego.cuando, href: null } satisfies SinFecha,
  ].map((h) => ({ ...h, fecha: cuandoCorto(h.cuando, ahora, zona, (d) => horaCorta(d, zona)) }));
}

/** Cuándo hizo la oferta que está en pie: la última que quedó anotada. */
export const cuandoOfrecio = (actividades: FilaActividad[]): string | null =>
  actividades.reduce<string | null>((ultima, a) => (a.tipo === "oferta" && (ultima === null || ms(a.created_at) > ms(ultima)) ? a.created_at : ultima), null);

export interface OfertaPasada {
  clave: string;
  monto: string;
  casa: string | null;
  fecha: string;
}
/** Sus ofertas, de la última a la primera. Las que se anotaron dos veces seguidas con el mismo monto cuentan una. */
export function ofertasDe(actividades: FilaActividad[], ahora: Date, zona: string): OfertaPasada[] {
  return actividades
    .filter((a) => a.tipo === "oferta" && montoDeOferta(a.texto))
    .sort((a, b) => ms(b.created_at) - ms(a.created_at))
    .filter((a, i, todas) => textoDeHistoria(a.texto) !== textoDeHistoria(todas[i + 1]?.texto ?? ""))
    .map((a) => ({ clave: a.id, monto: montoDeOferta(a.texto)!, casa: tituloDeOferta(a.texto), fecha: cuandoCorto(a.created_at, ahora, zona, (d) => `hoy, ${horaCorta(d, zona)}`) }));
}

/** Los de un filtro. «Todo» los lleva todos. */
export const filtrar = <T extends { grupos: string[] }>(hechos: T[], filtro: Filtro): T[] => (filtro === "todo" ? hechos : hechos.filter((h) => h.grupos.includes(filtro)));
