import { etiquetaHorario } from "../agenda/formato";
import { diasEntreFechas, fechaDeIso, fechaIso, fechaLocal } from "../agenda/tiempo";
import { algunos } from "../formato";
import { paraBuscar } from "../panel/formato-panel";
import { esCodigoDelSitio, type EstadoCasa } from "../sitio/casa-del-sitio";
import type { AnuncioDeCasa } from "./casas";
import { visitasQueVienen, type DetalleCasa } from "./casas-detalle";
import { textoReserva } from "./casas-historia";
import { cuandoEs } from "./casas-reglas";
import { personasDe } from "./casas-ventanas";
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
    visitas: visitasQueVienen(visitas, x.ahora).flatMap((v): VisitaAbierta[] =>
      v.id
        ? [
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
          ]
        : [],
    ),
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
export const quienes = (nombres: string[]) => algunos(nombres, 4);

/** null: no se pidió avisarle. "no_se": se intentó y no se sabe si le llegó. */
export type AvisoAlCliente = "si" | "no" | "no_se" | null;
/** Lo que se dice va por persona y no por visita: quien tiene dos sale una vez. */
type DeQuien = Pick<VisitaAbierta, "clienteId" | "cliente">;

/** "la visita de Ana", "las 2 visitas de Ana" o, si son de varias personas, "3 visitas". */
function visitasDe(v: DeQuien[]): string {
  if (v.length === 1) return `la visita de ${v[0]!.cliente}`;
  const personas = personasDe(v);
  return personas.length === 1 ? `las ${v.length} visitas de ${personas[0]}` : `${v.length} visitas`;
}

/** Pausarla no toca la agenda: con visitas por venir se pregunta antes. */
export function dudaDePausar(vienen: DeQuien[]): string {
  const personas = personasDe(vienen);
  if (vienen.length === 1) return `Tiene una visita por venir, la de ${personas[0]}. Pausarla no la cancela.`;
  return `Tiene ${vienen.length} visitas por venir${personas.length === 1 ? `, las de ${personas[0]}` : `: ${quienes(personas)}`}. Pausarla no las cancela.`;
}

export function avisoDeVisitas(e: { canceladas: (DeQuien & { porGoogle: boolean; aviso: AvisoAlCliente })[]; fallaron: DeQuien[]; quedan: DeQuien[]; suyas: DeQuien[] }): string {
  const frases: string[] = [];
  const { canceladas, fallaron, quedan, suyas } = e;
  if (canceladas.length) {
    const cancele = `Cancelé ${visitasDe(canceladas)}`;
    const varios = personasDe(canceladas).length > 1;
    const con = (aviso: AvisoAlCliente) => personasDe(canceladas.filter((v) => v.aviso === aviso));
    if (canceladas.every((v) => v.aviso === null)) {
      const google = personasDe(canceladas.filter((v) => v.porGoogle));
      frases.push(`${cancele}: no ${varios ? "les" : "le"} escribí${google.length ? `, pero ${varios ? `a ${quienes(google)} ` : ""}Google le${google.length > 1 ? "s" : ""} manda la cancelación por correo` : ""}.`);
    } else if (canceladas.every((v) => v.aviso === "si")) frases.push(`${cancele} y ${varios ? "les" : "le"} avisé por WhatsApp.`);
    else {
      const [no, noSe] = [con("no"), con("no_se")];
      frases.push(`${cancele}.`);
      if (no.length) frases.push(no.length > 1 ? `No les pude avisar a ${quienes(no)}: escríbeles tú.` : `No le pude avisar${varios ? ` a ${no[0]}` : ""}: escríbele tú.`);
      if (noSe.length) frases.push(noSe.length > 1 ? `No sé si les llegó el aviso a ${quienes(noSe)}: míralo en sus chats.` : `No sé si le llegó el aviso${varios ? ` a ${noSe[0]}` : ""}: míralo en su chat.`);
    }
  }
  if (fallaron.length) frases.push(`No pude cancelar ${visitasDe(fallaron)}: ${fallaron.length > 1 ? "revísalas" : "revísala"} en la agenda.`);
  if (quedan.length) {
    const personas = personasDe(quedan);
    frases.push(personas.length > 1 ? `Siguen en la agenda ${quedan.length} visitas a esta casa: ${quienes(personas)}.` : `Sigue${quedan.length > 1 ? "n" : ""} en la agenda ${visitasDe(quedan)}.`);
  }
  if (suyas.length) {
    const [de, varias] = [suyas[0]!.cliente, suyas.length > 1];
    // Con otras ya nombradas basta con decir que la suya sigue.
    if (quedan.length || canceladas.length || fallaron.length) frases.push(varias ? `Las de ${de} siguen.` : `La de ${de} sigue.`);
    else frases.push(varias ? `Las ${suyas.length} visitas de ${de} siguen en la agenda.` : `La visita de ${de} sigue en la agenda.`);
  }
  return frases.join(" ");
}

/** A quien ya tenía uno no se le toca, y la ventana lo dice antes: aquí solo se cuenta si no se puso ninguno. */
export function avisoDeRecordatorios({ puestos, yaTenian }: { puestos: string[]; yaTenian: string[] }): string {
  if (puestos.length) return `Mañana te recuerdo ofrecerle${puestos.length > 1 ? "s" : ""} otra casa a ${quienes(puestos)}.`;
  return yaTenian.length ? `${quienes(yaTenian)} ya ${yaTenian.length > 1 ? "tenían" : "tenía"} un recordatorio y sigue igual.` : "";
}

/** Encuentra24 no se puede cambiar desde aquí: siempre le queda algo por hacer allá. `hecho`, si pidió bajarlo; null si no. */
export function avisoDelAnuncio(situacion: SituacionDelAnuncio, hecho: "pausado" | "fallo" | "ninguno" | null): string | null {
  if (hecho === "pausado") return "Pausé el anuncio aquí: quítalo también de Encuentra24.";
  if (hecho === "fallo") return "No pude pausar el anuncio: páusalo en Anuncios y quítalo de Encuentra24.";
  return A_LA_VISTA.includes(situacion) ? "El anuncio sigue publicado: quítalo de Encuentra24." : null;
}

/** La nota del recordatorio de quien se quedó sin la casa. */
export const notaOfrecerOtra = (casa: { titulo: string; operacion: string }) => `Ofrecerle otra casa: se ${casa.operacion === "alquiler" ? "alquiló" : "vendió"} ${casa.titulo}`;

/** Encuentra24 no se pone al día solo: hay que decirlo donde sea que se cambie el precio. */
export const ANUNCIO_CON_EL_DE_ANTES = "El anuncio de Encuentra24 sigue con el de antes: cámbialo allá.";

/** El precio nuevo, cuánto cambió, a quién vale la pena contárselo y dónde más hay que cambiarlo. */
export function avisoDePrecio(nuevo: PrecioDeCasa, antes: CasaConPrecio, e: { interesados: string[]; anuncio: SituacionDelAnuncio }): string {
  const quedo = `Listo: quedó en ${montoClaro(nuevo.precio, nuevo.moneda)}${antes.operacion === "alquiler" ? " al mes" : ""}`;
  if (antes.precio === null) return `${quedo}.`;
  const cambio = nuevo.moneda === antes.moneda ? Math.round((nuevo.precio / antes.precio - 1) * 1000) / 10 : 0;
  const contarle = cambio < 0 && e.interesados.length ? `: puedes contárselo a ${quienes(e.interesados)}` : "";
  return [
    `${quedo} (antes ${montoClaro(antes.precio, antes.moneda)}).`,
    cambio && `${cambio < 0 ? "Bajó" : "Subió"} ${porcentaje(Math.abs(cambio))}${contarle}.`,
    A_LA_VISTA.includes(e.anuncio) && ANUNCIO_CON_EL_DE_ANTES,
  ]
    .filter(Boolean)
    .join(" ");
}

interface AlDeshacer {
  /** Quien se agregó a la lista con la acción. */
  nuevo?: string | null;
  /** Quien la compró o la reservó, si lo suyo no se pudo quitar. */
  sinQuitar?: string | null;
  /** Una por visita. */
  avisados?: DeQuien[];
  sinReponer?: { cliente: string; motivo: string }[];
  anuncioSigue?: boolean;
}

/** Deshacer no llega a todo: un cliente agregado se queda y a quien ya se le avisó no se le repone la visita a escondidas. */
export function avisoAlDeshacer({ nuevo, sinQuitar, avisados = [], sinReponer = [], anuncioSigue }: AlDeshacer): string {
  const personas = personasDe(avisados);
  return [
    sinQuitar ? `La casa volvió a como estaba, pero no pude cambiar a ${sinQuitar}: revisa su ficha.` : "Listo, quedó como estaba.",
    nuevo && `${nuevo} sigue en tus clientes.`,
    personas.length > 1 && `Las visitas de ${quienes(personas)} siguen canceladas: ya les había avisado.`,
    personas.length === 1 && `${avisados.length > 1 ? `Las ${avisados.length} visitas de ${personas[0]} siguen canceladas` : `La visita de ${personas[0]} sigue cancelada`}: ya le había avisado.`,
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

/** «don Luis» y «Luis Solano» comparten el nombre; el trato no dice quién es. */
const nombresDe = (t: string) => paraBuscar(t).split(/[^\p{L}]+/u).filter((p) => p.length > 1 && !/^(don|dona|senor|senora|sra?|de|del|la|las|los)$/.test(p));

/** El teléfono que escribió ya es de un cliente que se llama de otra forma: puede ser un número mal escrito. null: se parecen. */
export function dudaDeOtroNombre(escrito: string, guardado: string): string | null {
  const suyos = nombresDe(guardado);
  return nombresDe(escrito).some((p) => suyos.includes(p)) ? null : `Ese teléfono es de ${guardado}, no de ${escrito}. Revisa el número.`;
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
