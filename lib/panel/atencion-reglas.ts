import { horaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { monedaDe, montoExacto } from "../crm/dinero";
import { telefonoBonito } from "../crm/perfil";
import type { PendienteAnuncio } from "../anuncios/que-hacer";
import type { EstadoCita } from "../datos/tipos";
import { porAnotar, type VisitaPorAnotar } from "./como-te-fue";
import { paraBuscar } from "./formato-panel";
import type { EnCola } from "./pendientes";

// Qué pide atención y en qué orden, con el texto que se ve. Puro: lo que se lee de la base viene en `DatosAtencion`.

/** "ya": un cliente espera respuesta (los mismos que cuenta Chats en el menú). "hoy": toca hacerlo hoy. "pronto": conviene esta semana. */
export type Urgencia = "ya" | "hoy" | "pronto";

/** Los grupos con el nombre y el color que llevan en Inicio y en la campana. */
export const GRUPOS_AVISOS: { urgencia: Urgencia; nombre: string; tono: "rojo" | "ambar" | "gris" }[] = [
  { urgencia: "ya", nombre: "Te esperan", tono: "rojo" },
  { urgencia: "hoy", nombre: "Para hoy", tono: "ambar" },
  { urgencia: "pronto", nombre: "Esta semana", tono: "gris" },
];

export type TipoAviso =
  | "respuesta"
  | "hablar"
  | "sin_contestar"
  | "no_llego"
  | "visita_hoy"
  | "visita_sin_confirmar"
  | "visita_manana"
  | "visita_sin_resultado"
  | "seguimiento"
  | "oferta_quieta"
  | "anuncio"
  | "correo"
  | "duda"
  | "google"
  | "duenos";

export interface AvisoPanel {
  clave: string;
  tipo: TipoAviso;
  urgencia: Urgencia;
  titulo: string;
  detalle?: string;
  /** De qué cliente es. En el teléfono el título es solo su nombre, y debajo va qué pasa con él (`ICONO_AVISO`). */
  quien?: string;
  /** A la derecha: "hace 3 h", "hace 3 días", "10:00 a. m.". */
  cuando?: string;
  href: string;
  /** Lo que se hace ahí, para el botón: "Revisar", "Confirmar". */
  accion: string;
  /** Los que junta varios en uno (dudas, dueños nuevos, lo que no cabe suelto): cuántos son. */
  cuantos?: number;
  /** Los clientes en juego que ponen algo para hoy en Clientes: el menú cuenta personas, y una misma puede salir en dos avisos. */
  clientes?: string[];
  /** Con teléfono se puede llamar sin abrir la ficha. */
  telefono?: string;
  /** Es un recordatorio de este cliente: se marca como hecho o se deja para otro día ahí mismo. */
  recordatorioDe?: { id: string; nombre: string };
  /** Es una visita que ya pasó: la fila abre «¿Cómo te fue?» en la misma pantalla. */
  visitaDe?: VisitaPorAnotar;
}

type Persona = { nombre: string | null; telefono: string };
/** Una casa que no está en Encuentra24 es una idea, no un pendiente: se ve en Anuncios. */
export type TipoAnuncio = Exclude<PendienteAnuncio["tipo"], "sin_anuncio">;

export interface DatosAtencion {
  ahora: Date;
  zona: string;
  hoyIso: string;
  asistente: string;
  pendientes: EnCola[];
  /** Chats en que lo último lo dijo el cliente y nadie le ha contestado (ni la asistente dejó una respuesta por aprobar). */
  sinContestar: { conversacionId: string; cliente: Persona; dijo: string | null; cuantos: number; desde: string }[];
  /** Las que siguen en pie: las que ya pasaron sin anotar (todas), las de hoy y las de mañana. `activo`: no cerró ni se perdió. */
  citas: { id: string; inicio: string; fin: string; estado: EstadoCita; cliente: (Persona & { id: string; activo: boolean }) | null; casa: { titulo: string; zona?: string | null } | null }[];
  /** Los de hoy y los atrasados, del más nuevo al más viejo. */
  seguimientos: { id: string; nombre: string | null; telefono: string; seguimiento_fecha: string; seguimiento_nota: string | null; activo: boolean }[];
  ofertas: { id: string; nombre: string | null; telefono: string; oferta_monto: number | null; oferta_moneda: string | null; ultima_actividad_at: string }[];
  /** Lo que pide cada anuncio (`queHacerAnuncios`). `faltan`: días para que venza, si se sabe. */
  anuncios: { id: string; tipo: TipoAnuncio; nombre: string; faltan: number | null }[];
  dudas: { total: number; primera: string | null };
  duenosNuevos: number;
  googleConError: boolean;
  /** Lo que no llegó, de lo más nuevo a lo más viejo. `ultimo`: lo último que sí salió o llegó en ese chat. */
  fallidos: { conversacionId: string; cuando: string; cliente: Persona | null; ultimo: string | null }[];
  /** Correos de clientes con la respuesta ya escrita en los borradores de Gmail. */
  correos: { id: string; remitente: string | null; resumen: string | null }[];
}

const DIA = 24 * 60 * 60_000;
/** Con más recordatorios que estos, el resto va en una sola fila. */
const LLAMADAS_SUELTAS = 30;
/** De lo mismo, hasta aquí va cada anuncio en su fila. */
const ANUNCIOS_SUELTOS = 2;
/** Varias fotos se mandan juntas: que llegue la siguiente no arregla la que falló. */
const MISMA_TANDA_MS = 2 * 60_000;
/** Una visita que pasó hace más de una semana ya no es de hoy, pero sigue faltando anotarla. */
const DIAS_VISITA_VIEJA = 7;
/** Las visitas sin anotar, en la agenda. Sin pedirle todo, mira tres meses atrás. */
const sinAnotar = (dias: number) => `/panel/agenda?vista=lista&ver=sin_anotar${dias >= 90 ? "&todo=si" : ""}`;
/** Ahí queda la respuesta de cada correo: nunca se manda sola. */
export const BORRADORES_GMAIL = "https://mail.google.com/mail/u/0/#drafts";
const nombreDe = (p: Persona | null) => (p ? (p.nombre ?? telefonoBonito(p.telefono)) : "un cliente");
/** La casa con su zona, que no se repite si el título ya la dice («Casa nueva en Río Oro»). */
export const lugarDe = (casa: { titulo: string; zona?: string | null } | null) =>
  casa ? (casa.zona && !paraBuscar(casa.titulo).includes(paraBuscar(casa.zona)) ? `${casa.titulo} · ${casa.zona}` : casa.titulo) : undefined;
const corta = (t: string, n = 90) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);

/** "hoy", "ayer", "hace 5 días", "mañana", "en 3 días". */
export function haceDias(dias: number): string {
  if (dias === 0) return "hoy";
  if (dias === 1) return "ayer";
  if (dias === -1) return "mañana";
  return dias > 0 ? `hace ${dias} días` : `en ${-dias} días`;
}

/** Cuánto lleva esperando: "hace 20 min", "hace 3 h", "ayer", "hace 5 días". */
export function haceRato(desde: string, ahora: Date, zona: string): string {
  const dias = diasEntreFechas(fechaIso(fechaLocal(new Date(desde), zona)), fechaIso(fechaLocal(ahora, zona)));
  if (dias > 0) return haceDias(dias);
  const min = Math.max(1, Math.floor((ahora.getTime() - Date.parse(desde)) / 60_000));
  return min < 60 ? `hace ${min} min` : `hace ${Math.floor(min / 60)} h`;
}

const ORDEN: Record<Urgencia, number> = { ya: 0, hoy: 1, pronto: 2 };
/** Lo de hoy: lo que falló, lo que tiene hora, a quién llamar, confirmar lo de mañana y al final lo que es solo anotar. */
const PESO: Partial<Record<TipoAviso, number>> = { visita_sin_confirmar: 1, visita_hoy: 1, seguimiento: 2, visita_manana: 3, visita_sin_resultado: 4, correo: 5, anuncio: 6 };
const pesoDe = (a: AvisoPanel) => (a.urgencia === "hoy" ? (PESO[a.tipo] ?? 0) : 0);

/** Lo que hay que hacer: todo menos las visitas de hoy ya confirmadas, que están en la agenda y no piden nada. */
export const tareasDe = (avisos: AvisoPanel[]): AvisoPanel[] => avisos.filter((a) => a.tipo !== "visita_hoy");
/** Cuántas cosas son: una fila puede juntar varias. */
export const cuantosSon = (avisos: AvisoPanel[]): number => avisos.reduce((n, a) => n + (a.cuantos ?? 1), 0);
/** El número de un grupo. En lo de la semana hay cosas distintas (preguntas, dueños) y cada fila ya dice cuántas son: van las filas. */
export const cuantosDelGrupo = (avisos: AvisoPanel[]): number => (avisos[0]?.urgencia === "pronto" ? avisos.length : cuantosSon(avisos));

const ANUNCIO: Record<TipoAnuncio, { uno: string; varios: (n: number) => string; accion: string }> = {
  vencido: { uno: "Un anuncio ya venció", varios: (n) => `${n} anuncios ya vencieron`, accion: "Renovar" },
  por_vencer: { uno: "Un anuncio está por vencer", varios: (n) => `${n} anuncios están por vencer`, accion: "Renovar" },
  por_publicar: { uno: "Falta publicar un anuncio", varios: (n) => `Falta publicar ${n} anuncios`, accion: "Publicar" },
  quitar: { uno: "Quita un anuncio: la casa ya no se ofrece", varios: (n) => `Quita ${n} anuncios de casas que ya no se ofrecen`, accion: "Quitar" },
  casa_pausada: { uno: "Un anuncio sigue publicado y su casa está pausada", varios: (n) => `${n} anuncios siguen publicados y su casa está pausada`, accion: "Ver" },
  pausado: { uno: "Un anuncio está pausado y su casa se ofrece", varios: (n) => `${n} anuncios están pausados y su casa se ofrece`, accion: "Ver" },
};

/** Los anuncios que piden lo mismo con la misma prisa, en el orden en que vienen. */
function juntar(anuncios: DatosAtencion["anuncios"], urgenciaDe: (a: DatosAtencion["anuncios"][number]) => Urgencia) {
  const grupos = new Map<string, { tipo: TipoAnuncio; urgencia: Urgencia; suyos: DatosAtencion["anuncios"] }>();
  for (const a of anuncios) {
    const urgencia = urgenciaDe(a);
    const g = grupos.get(`${a.tipo} ${urgencia}`) ?? { tipo: a.tipo, urgencia, suyos: [] };
    g.suyos.push(a);
    grupos.set(`${a.tipo} ${urgencia}`, g);
  }
  return [...grupos.values()];
}

export function armarAtencion(d: DatosAtencion): AvisoPanel[] {
  const avisos: AvisoPanel[] = [];
  const dia = (iso: string) => fechaIso(fechaLocal(new Date(iso), d.zona));

  // Un cliente espera. Primero quien pidió hablar con el corredor, después quien lleva desde ayer (o más) sin que nadie le conteste,
  // luego las respuestas que ya están listas y al final los que escribieron hoy.
  const hablar: AvisoPanel[] = [];
  const listas: AvisoPanel[] = [];
  for (const p of d.pendientes) {
    const quien = nombreDe(p.contacto);
    if (p.tipo === "hablar")
      hablar.push({
        clave: `hablar-${p.conversacionId}`,
        tipo: "hablar",
        urgencia: "ya",
        titulo: `${quien} quiere hablar contigo`,
        quien,
        detalle: p.dijo ? `«${corta(p.dijo)}»` : undefined,
        cuando: haceRato(p.desde, d.ahora, d.zona),
        href: `/panel/conversaciones/${p.conversacionId}`,
        accion: "Contestar",
      });
    else
      listas.push({
        clave: `respuesta-${p.mensajeId}`,
        tipo: "respuesta",
        urgencia: "ya",
        titulo: `Respuesta lista para ${quien}`,
        quien,
        detalle: p.dijo ? `Dijo: «${corta(p.dijo)}»` : undefined,
        cuando: haceRato(p.desde, d.ahora, d.zona),
        href: `/panel/conversaciones/${p.conversacionId}`,
        accion: "Revisar",
      });
  }
  const enCola = new Set(d.pendientes.map((p) => p.conversacionId));
  const solos = d.sinContestar.filter((x) => !enCola.has(x.conversacionId)).sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde));
  const sinRespuesta = (c: DatosAtencion["sinContestar"][number]): AvisoPanel => ({
    clave: `sin-contestar-${c.conversacionId}`,
    tipo: "sin_contestar",
    urgencia: "ya",
    titulo: `${nombreDe(c.cliente)} sigue sin respuesta`,
    quien: nombreDe(c.cliente),
    detalle: [c.cuantos > 1 ? `${c.cuantos} mensajes.` : "", c.dijo ? `«${corta(c.dijo)}»` : ""].filter(Boolean).join(" ") || undefined,
    cuando: haceRato(c.desde, d.ahora, d.zona),
    href: `/panel/conversaciones/${c.conversacionId}`,
    accion: "Contestar",
  });
  const deHoy = (c: { desde: string }) => dia(c.desde) === d.hoyIso;
  avisos.push(...hablar, ...solos.filter((c) => !deHoy(c)).map(sinRespuesta), ...listas, ...solos.filter(deHoy).map(sinRespuesta));

  // Lo que no le llegó a un cliente: uno por chat (viene de lo más nuevo a lo más viejo). Si ya está arriba, se ve al abrir su chat.
  const conFalla = new Set([...enCola, ...solos.map((c) => c.conversacionId)]);
  for (const m of d.fallidos) {
    if (conFalla.has(m.conversacionId)) continue;
    conFalla.add(m.conversacionId);
    // Después de eso ya se hablaron: no hay nada que arreglar.
    if (m.ultimo && Date.parse(m.ultimo) - Date.parse(m.cuando) > MISMA_TANDA_MS) continue;
    avisos.push({
      clave: `no-llego-${m.conversacionId}`,
      tipo: "no_llego",
      urgencia: "hoy",
      titulo: `Un mensaje no le llegó a ${nombreDe(m.cliente)}`,
      quien: m.cliente ? nombreDe(m.cliente) : undefined,
      cuando: haceDias(diasEntreFechas(dia(m.cuando), d.hoyIso)),
      href: `/panel/conversaciones/${m.conversacionId}`,
      accion: "Ver el chat",
    });
  }

  if (d.googleConError)
    avisos.push({
      clave: "google",
      tipo: "google",
      urgencia: "hoy",
      titulo: "Tu Google se desconectó",
      detalle: "Tus visitas y correos no se están pasando.",
      href: "/panel/ajustes#google",
      accion: "Conectar",
    });

  const enJuego = (c: { id: string; activo: boolean } | null) => (c?.activo ? [c.id] : []);
  const pasadas: DatosAtencion["citas"] = [];
  for (const c of d.citas) {
    const inicio = new Date(c.inicio);
    if (new Date(c.fin) <= d.ahora) {
      pasadas.push(c);
      continue;
    }
    const hoy = dia(c.inicio) === d.hoyIso;
    if (!hoy && c.estado !== "agendada") continue;
    const quien = nombreDe(c.cliente);
    avisos.push({
      clave: `visita-${c.id}`,
      tipo: !hoy ? "visita_manana" : c.estado === "agendada" ? "visita_sin_confirmar" : "visita_hoy",
      urgencia: "hoy",
      titulo: !hoy ? `Confirma la visita de mañana con ${quien}` : c.estado === "agendada" ? `Confirma la visita de hoy con ${quien}` : `Visita con ${quien}`,
      quien: c.cliente ? quien : undefined,
      detalle: lugarDe(c.casa),
      cuando: horaCorta(inicio, d.zona),
      href: `/panel/agenda/visita/${c.id}`,
      accion: c.estado === "agendada" ? "Confirmar" : "Ver",
      // Mientras está pasando ya no hay nada que hacer hoy con ese cliente.
      clientes: hoy && inicio > d.ahora ? enJuego(c.cliente) : undefined,
    });
  }

  // Las que ya pasaron y nadie dijo cómo salieron, de la más nueva a la más vieja. De las viejas, más de una va en una sola fila.
  const hace = (c: { inicio: string }) => diasEntreFechas(dia(c.inicio), d.hoyIso);
  pasadas.sort((a, b) => Date.parse(b.inicio) - Date.parse(a.inicio));
  const viejas = pasadas.filter((c) => hace(c) > DIAS_VISITA_VIEJA);
  for (const c of viejas.length > 1 ? pasadas.filter((x) => !viejas.includes(x)) : pasadas)
    avisos.push({
      clave: `resultado-${c.id}`,
      tipo: "visita_sin_resultado",
      urgencia: viejas.includes(c) ? "pronto" : "hoy",
      titulo: `¿Cómo te fue con ${nombreDe(c.cliente)}?`,
      detalle: lugarDe(c.casa),
      cuando: haceDias(hace(c)),
      href: `/panel/agenda/visita/${c.id}`,
      accion: "Anotar",
      visitaDe: c.cliente ? porAnotar({ ...c, cliente: { id: c.cliente.id, nombre: nombreDe(c.cliente) } }, d.zona) : undefined,
      clientes: enJuego(c.cliente),
    });
  if (viejas.length > 1)
    avisos.push({
      clave: "resultado-viejas",
      tipo: "visita_sin_resultado",
      urgencia: "pronto",
      titulo: `${viejas.length} visitas de antes sin anotar`,
      detalle: `La más vieja es de ${haceDias(hace(viejas.at(-1)!))}`,
      href: sinAnotar(hace(viejas.at(-1)!)),
      accion: "Anotar",
      cuantos: viejas.length,
      clientes: viejas.flatMap((c) => enJuego(c.cliente)),
    });

  for (const s of d.seguimientos.slice(0, LLAMADAS_SUELTAS)) {
    const dias = diasEntreFechas(s.seguimiento_fecha, d.hoyIso);
    avisos.push({
      clave: `seguimiento-${s.id}`,
      tipo: "seguimiento",
      urgencia: "hoy",
      titulo: `Llamar a ${nombreDe(s)}`,
      quien: nombreDe(s),
      detalle: s.seguimiento_nota ? corta(s.seguimiento_nota) : undefined,
      cuando: dias > 0 ? (dias === 1 ? "era para ayer" : `atrasado ${dias} días`) : undefined,
      href: `/panel/clientes/${s.id}`,
      accion: "Abrir",
      telefono: s.telefono,
      recordatorioDe: { id: s.id, nombre: nombreDe(s) },
      clientes: enJuego(s),
    });
  }
  const masLlamadas = d.seguimientos.slice(LLAMADAS_SUELTAS);
  if (masLlamadas.length)
    avisos.push({
      clave: "seguimientos-mas",
      tipo: "seguimiento",
      urgencia: "hoy",
      titulo: masLlamadas.length === 1 ? "1 recordatorio más" : `${masLlamadas.length} recordatorios más`,
      detalle: "Los más atrasados",
      href: "/panel/clientes?ver=atencion",
      accion: "Ver",
      cuantos: masLlamadas.length,
      clientes: masLlamadas.flatMap(enJuego),
    });

  for (const c of d.correos)
    avisos.push({
      clave: `correo-${c.id}`,
      tipo: "correo",
      urgencia: "hoy",
      titulo: `Respuesta por correo lista para ${c.remitente ?? "un cliente"}`,
      quien: c.remitente ?? undefined,
      detalle: c.resumen ? corta(c.resumen) : undefined,
      href: BORRADORES_GMAIL,
      accion: "Abrir Gmail",
    });

  for (const o of d.ofertas) {
    // Con seguimiento para hoy ya sale arriba.
    if (d.seguimientos.some((s) => s.id === o.id)) continue;
    const dias = Math.floor((d.ahora.getTime() - Date.parse(o.ultima_actividad_at)) / DIA);
    avisos.push({
      clave: `oferta-${o.id}`,
      tipo: "oferta_quieta",
      urgencia: "pronto",
      titulo: `La negociación con ${nombreDe(o)} está quieta`,
      quien: nombreDe(o),
      detalle: o.oferta_monto ? `Ofreció ${montoExacto(Number(o.oferta_monto), monedaDe(o.oferta_moneda))}` : undefined,
      cuando: `${dias} días`,
      href: `/panel/clientes/${o.id}`,
      accion: "Abrir",
    });
  }

  const urgenciaAnuncio = (a: DatosAtencion["anuncios"][number]): Urgencia => (a.tipo === "vencido" || (a.tipo === "por_vencer" && (a.faltan ?? 1) <= 0) ? "hoy" : "pronto");
  for (const { tipo, urgencia, suyos } of juntar(d.anuncios, urgenciaAnuncio)) {
    const como = ANUNCIO[tipo];
    if (suyos.length > ANUNCIOS_SUELTOS) {
      avisos.push({ clave: `anuncios-${tipo}-${urgencia}`, tipo: "anuncio", urgencia, titulo: como.varios(suyos.length), href: "/panel/anuncios", accion: "Ver", cuantos: suyos.length });
      continue;
    }
    for (const a of suyos)
      avisos.push({
        clave: `anuncio-${a.id}`,
        tipo: "anuncio",
        urgencia,
        titulo: tipo === "por_vencer" && a.faltan !== null ? `Un anuncio vence ${haceDias(-a.faltan)}` : como.uno,
        detalle: a.nombre,
        href: tipo === "por_publicar" ? `/panel/anuncios/${a.id}/publicar` : `/panel/anuncios/${a.id}`,
        accion: como.accion,
      });
  }

  if (d.dudas.total > 0)
    avisos.push({
      clave: "dudas",
      tipo: "duda",
      urgencia: "pronto",
      titulo: d.dudas.total === 1 ? `${d.asistente} tiene una pregunta para ti` : `${d.asistente} tiene ${d.dudas.total} preguntas para ti`,
      detalle: d.dudas.primera ? corta(d.dudas.primera) : undefined,
      href: "/panel/cerebro?ver=necesita",
      accion: "Contestar",
      cuantos: d.dudas.total,
    });
  if (d.duenosNuevos > 0)
    avisos.push({
      clave: "duenos",
      tipo: "duenos",
      urgencia: "pronto",
      titulo: d.duenosNuevos === 1 ? "Hay un dueño nuevo sin escribirle" : `Hay ${d.duenosNuevos} dueños nuevos sin escribirles`,
      href: "/panel/duenos",
      accion: "Ver",
      cuantos: d.duenosNuevos,
    });

  // Lo urgente primero; dentro de cada grupo se queda el orden de arriba.
  return avisos.map((a, i) => ({ a, i })).sort((x, y) => ORDEN[x.a.urgencia] - ORDEN[y.a.urgencia] || pesoDe(x.a) - pesoDe(y.a) || x.i - y.i).map((x) => x.a);
}
