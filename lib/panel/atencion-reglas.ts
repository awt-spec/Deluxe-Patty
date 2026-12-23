import { diaLargo, horaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { monedaDe, montoExacto } from "../crm/dinero";
import { telefonoBonito } from "../crm/perfil";
import type { EstadoCita } from "../datos/tipos";
import { porAnotar, type VisitaPorAnotar } from "./como-te-fue";
import type { EnCola } from "./pendientes";

// Qué pide atención y en qué orden, con el texto que se ve. Puro: lo que se lee de la base viene en `DatosAtencion`.

/** "ya": alguien espera respuesta o algo falló. "hoy": toca hacerlo hoy. "pronto": conviene esta semana. */
export type Urgencia = "ya" | "hoy" | "pronto";

export type TipoAviso =
  | "respuesta"
  | "hablar"
  | "sin_contestar"
  | "no_llego"
  | "visita_hoy"
  | "visita_sin_confirmar"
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
  /** A la derecha: "hace 3 h", "hace 3 días", "10:00 a. m.". */
  cuando?: string;
  href: string;
  /** Lo que se hace ahí, para el botón: "Revisar", "Confirmar". */
  accion: string;
  /** Los que junta varios en uno (dudas, dueños nuevos): cuántos son. */
  cuantos?: number;
  /** Con teléfono se puede llamar sin abrir la ficha. */
  telefono?: string;
  /** Es un recordatorio de este cliente: se marca como hecho o se deja para otro día ahí mismo. */
  recordatorioDe?: { id: string; nombre: string };
  /** Es una visita que ya pasó: la fila abre «¿Cómo te fue?» en la misma pantalla. */
  visitaDe?: VisitaPorAnotar;
}

type Persona = { nombre: string | null; telefono: string };

export interface DatosAtencion {
  ahora: Date;
  zona: string;
  hoyIso: string;
  asistente: string;
  pendientes: EnCola[];
  /** Chats en que lo último lo dijo el cliente y nadie le ha contestado (ni la asistente dejó una respuesta por aprobar). */
  sinContestar: { conversacionId: string; cliente: Persona; dijo: string | null; cuantos: number; desde: string }[];
  citas: { id: string; inicio: string; fin: string; estado: EstadoCita; cliente: (Persona & { id: string }) | null; casa: { titulo: string; zona?: string | null } | null }[];
  seguimientos: { id: string; nombre: string | null; telefono: string; seguimiento_fecha: string; seguimiento_nota: string | null }[];
  ofertas: { id: string; nombre: string | null; telefono: string; oferta_monto: number | null; oferta_moneda: string | null; ultima_actividad_at: string }[];
  anuncios: { id: string; titulo: string; estado: string; vence_en: string; casaEstado: string | null }[];
  dudas: { total: number; primera: string | null };
  duenosNuevos: number;
  googleConError: boolean;
  fallidos: { conversacionId: string; cuando: string; cliente: Persona | null }[];
  /** Correos de clientes con la respuesta ya escrita en los borradores de Gmail. */
  correos: { id: string; remitente: string | null; resumen: string | null }[];
}

const DIA = 24 * 60 * 60_000;
/** Ahí queda la respuesta de cada correo: nunca se manda sola. */
export const BORRADORES_GMAIL = "https://mail.google.com/mail/u/0/#drafts";
const nombreDe = (p: Persona | null) => (p ? (p.nombre ?? telefonoBonito(p.telefono)) : "un cliente");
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
/** Lo de hoy: primero lo que tiene hora (confirmar la visita), luego a quién llamar y al final lo que es solo anotar. */
const PESO: Partial<Record<TipoAviso, number>> = { seguimiento: 1, visita_sin_resultado: 2, correo: 3, anuncio: 4 };
const pesoDe = (a: AvisoPanel) => (a.urgencia === "hoy" ? (PESO[a.tipo] ?? 0) : 0);

export function armarAtencion(d: DatosAtencion): AvisoPanel[] {
  const avisos: AvisoPanel[] = [];
  const dia = (iso: string) => fechaIso(fechaLocal(new Date(iso), d.zona));

  // Alguien espera: respuestas por aprobar y clientes que pidieron hablar con el corredor.
  for (const p of d.pendientes) {
    const quien = nombreDe(p.contacto);
    if (p.tipo === "hablar")
      avisos.push({
        clave: `hablar-${p.conversacionId}`,
        tipo: "hablar",
        urgencia: "ya",
        titulo: `${quien} quiere hablar contigo`,
        detalle: p.dijo ? `«${corta(p.dijo)}»` : undefined,
        cuando: haceRato(p.desde, d.ahora, d.zona),
        href: `/panel/conversaciones/${p.conversacionId}`,
        accion: "Contestar",
      });
    else
      avisos.push({
        clave: `respuesta-${p.mensajeId}`,
        tipo: "respuesta",
        urgencia: "ya",
        titulo: `Respuesta lista para ${quien}`,
        detalle: p.dijo ? `Dijo: «${corta(p.dijo)}»` : undefined,
        cuando: haceRato(p.desde, d.ahora, d.zona),
        href: `/panel/conversaciones/${p.conversacionId}`,
        accion: "Revisar",
      });
  }

  // Y los que escribieron y siguen sin respuesta: el que más lleva, primero.
  const enCola = new Set(d.pendientes.map((p) => p.conversacionId));
  for (const c of d.sinContestar.filter((x) => !enCola.has(x.conversacionId)).sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde)))
    avisos.push({
      clave: `sin-contestar-${c.conversacionId}`,
      tipo: "sin_contestar",
      urgencia: "ya",
      titulo: `${nombreDe(c.cliente)} escribió y nadie le ha contestado`,
      detalle: [c.cuantos > 1 ? `${c.cuantos} mensajes.` : "", c.dijo ? `«${corta(c.dijo)}»` : ""].filter(Boolean).join(" ") || undefined,
      cuando: haceRato(c.desde, d.ahora, d.zona),
      href: `/panel/conversaciones/${c.conversacionId}`,
      accion: "Contestar",
    });

  // Lo que no le llegó a un cliente: uno por chat (viene de lo más nuevo a lo más viejo).
  const conFalla = new Set<string>();
  for (const m of d.fallidos) {
    if (conFalla.has(m.conversacionId)) continue;
    conFalla.add(m.conversacionId);
    avisos.push({
      clave: `no-llego-${m.conversacionId}`,
      tipo: "no_llego",
      urgencia: "ya",
      titulo: `Un mensaje no le llegó a ${nombreDe(m.cliente)}`,
      cuando: haceDias(diasEntreFechas(dia(m.cuando), d.hoyIso)),
      href: `/panel/conversaciones/${m.conversacionId}`,
      accion: "Ver el chat",
    });
  }

  for (const c of d.citas) {
    const inicio = new Date(c.inicio);
    const casa = c.casa ? [c.casa.titulo, c.casa.zona].filter(Boolean).join(" · ") : undefined;
    const hora = horaCorta(inicio, d.zona);
    const diaCita = dia(c.inicio);
    const base = { detalle: casa, href: `/panel/agenda/visita/${c.id}` };
    if (new Date(c.fin) <= d.ahora)
      avisos.push({
        clave: `resultado-${c.id}`,
        tipo: "visita_sin_resultado",
        urgencia: "hoy",
        titulo: `¿Cómo te fue con ${nombreDe(c.cliente)}?`,
        cuando: haceDias(diasEntreFechas(diaCita, d.hoyIso)),
        accion: "Anotar",
        visitaDe: c.cliente ? porAnotar({ ...c, cliente: { id: c.cliente.id, nombre: nombreDe(c.cliente) } }, d.zona) : undefined,
        ...base,
      });
    else if (diaCita === d.hoyIso)
      avisos.push({
        clave: `visita-${c.id}`,
        tipo: c.estado === "agendada" ? "visita_sin_confirmar" : "visita_hoy",
        urgencia: "hoy",
        titulo: c.estado === "agendada" ? `Confirma la visita de hoy con ${nombreDe(c.cliente)}` : `Visita con ${nombreDe(c.cliente)}`,
        cuando: hora,
        accion: c.estado === "agendada" ? "Confirmar" : "Ver",
        ...base,
      });
    else if (c.estado === "agendada")
      avisos.push({
        clave: `visita-${c.id}`,
        tipo: "visita_sin_confirmar",
        urgencia: "pronto",
        titulo: `Confirma la visita de mañana con ${nombreDe(c.cliente)}`,
        cuando: hora,
        accion: "Confirmar",
        ...base,
      });
  }

  for (const s of d.seguimientos) {
    const dias = diasEntreFechas(s.seguimiento_fecha, d.hoyIso);
    avisos.push({
      clave: `seguimiento-${s.id}`,
      tipo: "seguimiento",
      urgencia: "hoy",
      titulo: `Llamar a ${nombreDe(s)}`,
      detalle: s.seguimiento_nota ? corta(s.seguimiento_nota) : undefined,
      cuando: dias > 0 ? (dias === 1 ? "era para ayer" : `atrasado ${dias} días`) : "hoy",
      href: `/panel/clientes/${s.id}`,
      accion: "Abrir",
      telefono: s.telefono,
      recordatorioDe: { id: s.id, nombre: nombreDe(s) },
    });
  }

  for (const c of d.correos)
    avisos.push({
      clave: `correo-${c.id}`,
      tipo: "correo",
      urgencia: "hoy",
      titulo: `Respuesta por correo lista para ${c.remitente ?? "un cliente"}`,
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
      detalle: o.oferta_monto ? `Ofreció ${montoExacto(Number(o.oferta_monto), monedaDe(o.oferta_moneda))}` : undefined,
      cuando: `${dias} días`,
      href: `/panel/clientes/${o.id}`,
      accion: "Abrir",
    });
  }

  for (const a of d.anuncios) {
    // Si la casa ya no se ofrece, el anuncio no se renueva.
    if (a.casaEstado && a.casaEstado !== "activa" && a.casaEstado !== "reservada") continue;
    const faltan = diasEntreFechas(d.hoyIso, a.vence_en);
    avisos.push({
      clave: `anuncio-${a.id}`,
      tipo: "anuncio",
      urgencia: faltan <= 0 ? "hoy" : "pronto",
      titulo: faltan < 0 ? "Un anuncio ya venció" : faltan === 0 ? "Un anuncio vence hoy" : faltan === 1 ? "Un anuncio vence mañana" : `Un anuncio vence en ${faltan} días`,
      detalle: a.titulo,
      href: `/panel/anuncios/${a.id}/publicar`,
      accion: "Renovar",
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
  if (d.googleConError)
    avisos.push({
      clave: "google",
      tipo: "google",
      urgencia: "pronto",
      titulo: "Tu Google se desconectó",
      detalle: "Tus visitas y correos no se están pasando.",
      href: "/panel/ajustes#google",
      accion: "Conectar",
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

/** "miércoles 23 de diciembre" con mayúscula al principio, para los títulos. */
export const fechaTitulo = (fecha: Date, zona: string) => {
  const t = diaLargo(fecha, zona);
  return t.charAt(0).toUpperCase() + t.slice(1);
};
