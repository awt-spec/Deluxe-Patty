import { etiquetaHorario } from "../agenda/formato";
import { diasEntreFechas, fechaDeIso, fechaIso, fechaLocal } from "../agenda/tiempo";
import { enLista } from "../panel/ajustes-reglas";
import { esCodigoDelSitio, type EstadoCasa } from "../sitio/casa-del-sitio";
import type { AnuncioDeCasa } from "./casas";
import type { DetalleCasa } from "./casas-detalle";
import { textoReserva } from "./casas-historia";
import { cuandoEs } from "./casas-reglas";
import { montoAlto } from "./cierre";
import { montoClaro, porcentaje } from "./contable";
import { monedaDe, montoExacto, type Moneda } from "./dinero";
import type { Etapa } from "./perfil";
import { ventanaDelCliente } from "./propuestas";

// Vender, reservar, pausar y cambiarle el precio a una casa: qué queda abierto, qué se le escribe a cada quien, qué montos hay que
// confirmar y cómo se cuenta lo que se hizo. Puro: la pantalla lo muestra antes de confirmar y la acción dice lo mismo después
// (app/panel/propiedades/ciclo-acciones.ts).

/** En qué estado queda al cerrar el negocio. */
export const alCerrar = (operacion: string): "vendida" | "alquilada" => (operacion === "alquiler" ? "alquilada" : "vendida");

// --- Antes de vender ------------------------------------------------------------------------------------------

/** Alguien a quien se le puede haber vendido. */
export interface Candidato {
  id: string;
  nombre: string;
  etapa: Etapa;
  /** La tiene reservada. */
  reservo: boolean;
  visito: boolean;
  /** Lo que ofreció por esta casa: casi siempre es el precio final. */
  oferta: { monto: number; moneda: Moneda; texto: string } | null;
}

export interface VisitaAbierta {
  id: string;
  clienteId: string;
  cliente: string;
  inicio: string;
  /** "mañana, 10:00 a. m.". */
  cuando: string;
  /** Lo que se le mandaría por WhatsApp al cancelarla. */
  mensaje: string;
  /** Por qué no se le puede escribir desde aquí; null si sí se puede. */
  noSeLeEscribe: string | null;
  /** Al cancelarla, Google le manda la cancelación por correo aunque no se le escriba. */
  porGoogle: boolean;
}

/** Lo que va a pasar al marcarla vendida o alquilada. */
export interface PreviaDeVender {
  casa: { id: string; codigo: string; titulo: string; operacion: "venta" | "alquiler"; estado: EstadoCasa; precio: number | null; moneda: Moneda };
  quedaComo: "vendida" | "alquilada";
  /** De lo más probable a lo menos: quien la reservó, quien ofreció, los demás interesados y quien la vio. */
  candidatos: Candidato[];
  /** El porcentaje con que se calcula la comisión si se deja vacía. */
  comisionPct: number;
  /** Las visitas que vienen, de la más próxima a la más lejana. */
  visitas: VisitaAbierta[];
  /** Sigue puesto en Encuentra24. Sin `id`, el panel solo conoce el enlace: no hay qué pausar aquí. */
  anuncio: { id: string | null; url: string | null; texto: string } | null;
  /** Los demás que la quieren hoy. */
  otros: { id: string; nombre: string; conRecordatorio: boolean }[];
  /** Qué hacer también en el sitio web; null si la casa no viene de allá. */
  enElSitio: string | null;
  /** La venta ya está anotada: se corrige en la ficha de quien la compró. */
  yaAnotada: { texto: string; href: string; cliente: string } | null;
}

export interface AlrededorDeLaCasa {
  /** El chat de cada cliente y cuándo escribió por última vez. Quien no está, no tiene chat. */
  chats: ReadonlyMap<string, { id: string; escribio: string | null }>;
  /** Visitas que están en Google Calendar con el cliente invitado. */
  porGoogle: ReadonlySet<string>;
  comisionPct: number;
  ahora: Date;
  zona: string;
}

/** `usted`, porque es para el cliente. Empieza como los demás avisos de una visita (lib/agenda/mensaje-visita.ts), que la agenda reconoce. */
export const mensajeYaNoEsta = (v: { inicio: Date; casa: string; zona: string }) =>
  `Le escribo para avisarle que ${v.casa} ya no está disponible, así que la visita del ${etiquetaHorario(v.inicio, v.zona)} queda cancelada. Con gusto le ayudo a buscar otra opción.`;

type SituacionDelAnuncio = AnuncioDeCasa["situacion"];
const A_LA_VISTA: SituacionDelAnuncio[] = ["publicado", "por_vencer", "solo_enlace"];
/** Uno vencido ya no lo ve nadie, pero sigue en la cuenta de Encuentra24. */
const SIGUE_PUESTO: SituacionDelAnuncio[] = [...A_LA_VISTA, "vencido"];

export function previaDe({ casa, interesados, tambien, visitas }: DetalleCasa, x: AlrededorDeLaCasa): PreviaDeVender {
  const hoy = fechaIso(fechaLocal(x.ahora, x.zona));
  const reservadaPor = casa.reserva?.anotada ? casa.reserva.clienteId : null;
  // Los interesados ya vienen del que va más adelante al que menos; el orden se respeta en los empates.
  const peso = (c: Candidato) => (c.reservo ? 2 : c.oferta ? 1 : 0);
  const candidatos = [...interesados, ...tambien]
    .map((c): Candidato => ({
      id: c.id,
      nombre: c.nombre,
      etapa: c.etapa,
      reservo: c.id === reservadaPor,
      visito: c.visito !== null,
      oferta: c.oferta && { monto: c.oferta.monto, moneda: c.oferta.moneda, texto: c.oferta.texto },
    }))
    .sort((a, b) => peso(b) - peso(a));
  const { cierre, anuncio } = casa;
  return {
    casa: { id: casa.id, codigo: casa.codigo, titulo: casa.titulo, operacion: casa.operacion, estado: casa.estado, precio: casa.precio, moneda: casa.moneda },
    quedaComo: alCerrar(casa.operacion),
    candidatos,
    comisionPct: x.comisionPct,
    visitas: visitas
      .flatMap((v): VisitaAbierta[] => {
        if (v.situacion !== "por_venir" || !v.id || Date.parse(v.inicio) <= x.ahora.getTime()) return [];
        return [
          {
            id: v.id,
            clienteId: v.clienteId,
            cliente: v.cliente,
            inicio: v.inicio,
            cuando: cuandoEs(v, { zona: x.zona, hoy }).texto,
            mensaje: mensajeYaNoEsta({ inicio: new Date(v.inicio), casa: casa.titulo, zona: x.zona }),
            noSeLeEscribe: ventanaDelCliente(x.chats.get(v.clienteId)?.escribio ?? null, x.ahora).razon,
            porGoogle: x.porGoogle.has(v.id),
          },
        ];
      })
      .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio)),
    anuncio: SIGUE_PUESTO.includes(anuncio.situacion) ? { id: anuncio.id, url: anuncio.url, texto: anuncio.texto } : null,
    otros: interesados.map((c) => ({ id: c.id, nombre: c.nombre, conRecordatorio: c.recordatorio !== null })),
    enElSitio: esCodigoDelSitio(casa.codigo) ? "Tu sitio no cambia solo: si sigue publicada, cámbiala también allá." : null,
    yaAnotada: cierre && {
      texto: `${casa.operacion === "alquiler" ? "El alquiler ya está anotado" : "La venta ya está anotada"}: ${cierre.cliente}${cierre.precio === null ? "" : `, ${montoExacto(cierre.precio, cierre.moneda)}`}.`,
      href: `/panel/clientes/${cierre.clienteId}`,
      cliente: cierre.cliente,
    },
  };
}

/** Lo que queda abierto si la compró esa persona (null: alguien que no está en la lista). Sus visitas y su recordatorio son otra cosa. */
export const quedaAbierto = (p: Pick<PreviaDeVender, "visitas" | "otros">, compradorId: string | null) => ({
  visitas: p.visitas.filter((v) => v.clienteId !== compradorId),
  suyas: p.visitas.filter((v) => v.clienteId === compradorId),
  otros: p.otros.filter((o) => o.id !== compradorId),
});

// --- Cómo se cuenta lo que se hizo ------------------------------------------------------------------------------

/** "Ana, Luis, Eva y 2 más": en un aviso no caben diez nombres. */
export const quienes = (nombres: string[]) => enLista(nombres.length > 4 ? [...nombres.slice(0, 3), `${nombres.length - 3} más`] : nombres);

/** null: no se pidió avisarle. "no_se": se intentó y no se sabe si le llegó. */
export type AvisoAlCliente = "si" | "no" | "no_se" | null;
type Visita = Pick<VisitaAbierta, "cliente" | "porGoogle">;

const visitasDe = (v: Visita[], articulo = "la visita") => (v.length === 1 ? `${articulo} de ${v[0]!.cliente}` : `${v.length} visitas`);

export function avisoDeVisitas(e: { canceladas: (Visita & { aviso: AvisoAlCliente })[]; fallaron: Visita[]; quedan: Visita[]; suyas: Visita[] }): string {
  const frases: string[] = [];
  const { canceladas, fallaron, quedan, suyas } = e;
  const varias = canceladas.length > 1;
  if (canceladas.length) {
    const cancele = `Cancelé ${visitasDe(canceladas)}`;
    const con = (aviso: AvisoAlCliente) => canceladas.filter((v) => v.aviso === aviso).map((v) => v.cliente);
    const [si, no, noSe, sinPedir] = [con("si"), con("no"), con("no_se"), canceladas.filter((v) => v.aviso === null)];
    if (sinPedir.length === canceladas.length) {
      const google = canceladas.filter((v) => v.porGoogle).map((v) => v.cliente);
      frases.push(`${cancele}: no ${varias ? "les" : "le"} escribí${google.length ? `, pero ${varias ? `a ${quienes(google)} ` : ""}Google le${google.length > 1 ? "s" : ""} manda la cancelación por correo` : ""}.`);
    } else if (si.length === canceladas.length) frases.push(`${cancele} y ${varias ? "les" : "le"} avisé por WhatsApp.`);
    else {
      frases.push(`${cancele}.`);
      if (no.length) frases.push(no.length > 1 ? `No les pude avisar a ${quienes(no)}: escríbeles tú.` : `No le pude avisar${varias ? ` a ${no[0]}` : ""}: escríbele tú.`);
      if (noSe.length) frases.push(noSe.length > 1 ? `No sé si les llegó el aviso a ${quienes(noSe)}: míralo en sus chats.` : `No sé si le llegó el aviso${varias ? ` a ${noSe[0]}` : ""}: míralo en su chat.`);
    }
  }
  if (fallaron.length) frases.push(`No pude cancelar ${visitasDe(fallaron)}: ${fallaron.length > 1 ? "revísalas" : "revísala"} en la agenda.`);
  if (quedan.length) frases.push(quedan.length > 1 ? `Siguen en la agenda ${quedan.length} visitas a esta casa: ${quienes(quedan.map((v) => v.cliente))}.` : `Sigue en la agenda la visita de ${quedan[0]!.cliente}.`);
  if (suyas.length) {
    const de = suyas[0]!.cliente;
    frases.push(quedan.length || canceladas.length ? `La de ${de}, que se queda con la casa, no la toqué.` : `La visita de ${de} sigue en la agenda.`);
  }
  return frases.join(" ");
}

export function avisoDeRecordatorios({ puestos, yaTenian }: { puestos: string[]; yaTenian: string[] }): string {
  return [
    puestos.length && `Mañana te recuerdo ofrecerle${puestos.length > 1 ? "s" : ""} otra casa a ${quienes(puestos)}.`,
    yaTenian.length && `${quienes(yaTenian)} ya ${yaTenian.length > 1 ? "tenían" : "tenía"} un recordatorio y sigue igual.`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Encuentra24 no se puede cambiar desde aquí: siempre le queda algo por hacer allá. `hecho`, si pidió bajarlo; null si no. */
export function avisoDelAnuncio(situacion: SituacionDelAnuncio, hecho: "pausado" | "fallo" | "ninguno" | null): string | null {
  if (hecho === "pausado") return "Pausé el anuncio aquí: quítalo también de Encuentra24.";
  if (hecho === "fallo") return "No pude pausar el anuncio: páusalo en Anuncios y quítalo de Encuentra24.";
  return A_LA_VISTA.includes(situacion) ? "El anuncio sigue publicado: quítalo de Encuentra24." : null;
}

/** La nota del recordatorio de quien se quedó sin la casa. */
export const notaOfrecerOtra = (casa: { titulo: string; operacion: string }) => `Ofrecerle otra casa: se ${casa.operacion === "alquiler" ? "alquiló" : "vendió"} ${casa.titulo}`;

/** El precio nuevo, cuánto cambió, a quién vale la pena contárselo y dónde más hay que cambiarlo. */
export function avisoDePrecio(nuevo: PrecioDeCasa, antes: CasaConPrecio, e: { interesados: string[]; anuncio: SituacionDelAnuncio }): string {
  const quedo = `Listo: quedó en ${montoClaro(nuevo.precio, nuevo.moneda)}${antes.operacion === "alquiler" ? " al mes" : ""}`;
  if (antes.precio === null) return `${quedo}.`;
  const cambio = nuevo.moneda === antes.moneda ? Math.round((nuevo.precio / antes.precio - 1) * 1000) / 10 : 0;
  const contarle = cambio < 0 && e.interesados.length ? `: puedes contárselo a ${quienes(e.interesados)}` : "";
  return [
    `${quedo} (antes ${montoClaro(antes.precio, antes.moneda)}).`,
    cambio && `${cambio < 0 ? "Bajó" : "Subió"} ${porcentaje(Math.abs(cambio))}${contarle}.`,
    A_LA_VISTA.includes(e.anuncio) && "El anuncio de Encuentra24 sigue con el de antes: cámbialo allá.",
  ]
    .filter(Boolean)
    .join(" ");
}

interface AlDeshacer {
  /** Quien se agregó a la lista con la acción. */
  nuevo?: string | null;
  /** Quien la compró o la reservó, si lo suyo no se pudo quitar. */
  sinQuitar?: string | null;
  avisados?: string[];
  sinReponer?: { cliente: string; motivo: string }[];
  anuncioSigue?: boolean;
}

/** Deshacer no llega a todo: un cliente agregado se queda y a quien ya se le avisó no se le repone la visita a escondidas. */
export function avisoAlDeshacer({ nuevo, sinQuitar, avisados = [], sinReponer = [], anuncioSigue }: AlDeshacer): string {
  const varios = avisados.length > 1;
  return [
    sinQuitar ? `La casa volvió a como estaba, pero no pude cambiar a ${sinQuitar}: revisa su ficha.` : "Listo, quedó como estaba.",
    nuevo && `${nuevo} sigue en tus clientes.`,
    avisados.length && (varios ? `Las visitas de ${quienes(avisados)} siguen canceladas: ya les había avisado.` : `La visita de ${avisados[0]} sigue cancelada: ya le había avisado.`),
    ...sinReponer.map((v) => `La visita de ${v.cliente} sigue cancelada. ${v.motivo}`),
    anuncioSigue && "El anuncio sigue pausado: cámbialo en Anuncios.",
  ]
    .filter(Boolean)
    .join(" ");
}

// --- Lo que se escribe a mano --------------------------------------------------------------------------------------

/** Hasta cuándo queda reservada: puede ir vacío. `hoy` y lo escrito, AAAA-MM-DD. */
export function leerHasta(escrito: string, hoy: string): { ok: true; valor: string | null } | { ok: false; motivo: string } {
  if (!escrito) return { ok: true, valor: null };
  if (!fechaDeIso(escrito)) return { ok: false, motivo: "Elige hasta qué día la reservó, o déjalo vacío." };
  if (escrito < hoy) return { ok: false, motivo: "Ese día ya pasó. Elige hoy o uno que venga." };
  if (diasEntreFechas(hoy, escrito) > 366) return { ok: false, motivo: "Falta más de un año para ese día. Revisa el año." };
  return { ok: true, valor: escrito };
}

interface PrecioDeCasa {
  precio: number;
  moneda: Moneda;
}
interface CasaConPrecio {
  precio: number | null;
  moneda: Moneda;
  operacion: string;
}

/** Bajarle más de esto de una vez casi siempre es un cero de menos. */
const REBAJA_RARA = 0.5;
const EN_MONEDA: Record<Moneda, string> = { USD: "en dólares", CRC: "en colones" };

/** Un precio que se entiende, pero que hay que confirmar contra el que ya tenía. null si es un cambio normal (o el primer precio). */
export function dudaDePrecio(nuevo: PrecioDeCasa, casa: CasaConPrecio): string | null {
  if (casa.precio === null) return montoAlto(nuevo.precio, nuevo.moneda, { operacion: casa.operacion });
  const [antes, ahora] = [montoClaro(casa.precio, casa.moneda), montoClaro(nuevo.precio, nuevo.moneda)];
  if (nuevo.moneda !== casa.moneda) return `Hoy está ${EN_MONEDA[casa.moneda]} (${antes}) y quedaría ${EN_MONEDA[nuevo.moneda]} (${ahora}).`;
  if (nuevo.precio < casa.precio * REBAJA_RARA) return `Entendí ${ahora} y hoy está en ${antes}: baja más de la mitad. Revisa que no falte un cero.`;
  return montoAlto(nuevo.precio, nuevo.moneda, { operacion: casa.operacion, lista: { precio: casa.precio, moneda: casa.moneda } });
}

interface QuienYaCerro {
  nombre: string;
  etapa: Etapa;
  cierre_propiedad_id: string | null;
  cierre_precio: number | string | null;
  cierre_moneda: string | null;
}

/**
 * Cada cliente guarda una sola venta. Si quien compra ya tiene una de otra casa, anotar esta borraría aquella; si no dice de cuál es,
 * se pregunta si es esta. null: no tiene, o es la de esta misma casa.
 */
export function dudaDeOtraVenta(c: QuienYaCerro, casaId: string, otra: { titulo: string; operacion: string } | null): { esEsta: boolean; texto: string } | null {
  if (c.etapa !== "cerrado" || c.cierre_propiedad_id === casaId) return null;
  if (c.cierre_propiedad_id) {
    const cual = otra?.operacion === "alquiler" ? "anotado el alquiler" : "anotada la venta";
    return { esEsta: false, texto: `${c.nombre} ya tiene ${cual} de ${otra?.titulo ?? "otra casa"}, y cada cliente lleva una sola.` };
  }
  if (c.cierre_precio === null) return null;
  return { esEsta: true, texto: `${c.nombre} ya tiene anotada una venta de ${montoClaro(Number(c.cierre_precio), monedaDe(c.cierre_moneda))} que no dice de qué casa es. ¿Es esta?` };
}

interface QuienReserva {
  etapa: Etapa;
  propiedad_interes_id: string | null;
  oferta_monto: number | string | null;
  oferta_moneda: string | null;
}

/** Quien reserva está negociando y quiere esa casa. `cliente` null: es nuevo. A quien ya cerró no se le mueve nada: de ahí sale su venta. */
export function planearReserva(e: { cliente: QuienReserva | null; casa: { id: string; titulo: string; codigo: string }; hasta: string | null; ahora: string }): {
  cambios: Record<string, unknown>;
  historia: { tipo: "nota" | "etapa"; texto: string }[];
  aviso: string | null;
} {
  const { cliente: c, casa } = e;
  const reservo = { tipo: "nota" as const, texto: textoReserva(casa, e.hasta) };
  if (c?.etapa === "cerrado") return { cambios: {}, historia: [reservo], aviso: null };
  const otraCasa = c?.propiedad_interes_id !== casa.id;
  const avanza = c?.etapa !== "negociando";
  return {
    cambios: {
      ...(otraCasa ? { propiedad_interes_id: casa.id } : {}),
      ...(avanza ? { etapa: "negociando", etapa_at: e.ahora } : {}),
      ...(c?.etapa === "perdido" ? { motivo_perdida: null } : {}),
    },
    historia: [reservo, ...(avanza && c ? [{ tipo: "etapa" as const, texto: "Pasó a Negociando" }] : [])],
    aviso: otraCasa && c && c.oferta_monto !== null ? `Su oferta de ${montoClaro(Number(c.oferta_monto), monedaDe(c.oferta_moneda))} sigue anotada: cámbiala si era por otra casa.` : null,
  };
}
