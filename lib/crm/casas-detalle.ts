import { activa as sigueEnPie, faltaAnotar, sigueValiendo } from "../agenda/estado-visita";
import { etiquetaHorario } from "../agenda/formato";
import { seHizo } from "../agenda/lo-contado";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import type { EstadoCita } from "../datos/tipos";
import { fechaCorta } from "../formato";
import { haceDias } from "../panel/atencion-reglas";
import { textoRecordatorio, type Cliente, type FilaVisita } from "./cartera";
import { agrupar, metrosDe, nombreCliente, type Casa, type DatosCasas, type FilaActividad, type Oferta } from "./casas";
import { casasDeOferta, esComoFue, leerDeCasa, loQueAnoto, montoDeOferta, seCancelo, tituloDeVisita } from "./casas-historia";
import { cuandoEs, diasDesde } from "./casas-reglas";
import { montoExacto } from "./dinero";
import { buscaVacia, encaja, resumenBusca, type Etapa } from "./perfil";
import { puntajeEncaje } from "./propuestas";

// Una sola casa por dentro: cada interesado, cada visita con lo que dijeron, a quién se le propuso, a quién más le sirve, con qué se
// compara y lo que ha pasado. Las cifras son las de `armarCasas`: aquí se ve de quién son. Puro; se lee en lib/panel/casas-datos.ts.

export interface DatosDetalle extends DatosCasas {
  /** Todas, ya armadas (armarCasas). */
  armadas: Casa[];
  /** "contacto:casa" → cuándo quedó la marca de propuesta o de descarte. */
  cuando: ReadonlyMap<string, string>;
}

export interface PasoDeCliente {
  tipo: NonNullable<Cliente["paso"]>["tipo"];
  /** "Visita mañana, 10:00 a. m.", "Era para ayer · Preguntarle qué le pareció". */
  texto: string;
  urgente: boolean;
}

export interface ClienteDeCasa {
  id: string;
  nombre: string;
  telefono: string;
  etapa: Etapa;
  /** Su conversación de WhatsApp; null si no tiene. */
  chat: string | null;
  quieto: number;
  ultimoMovimiento: string;
  /** Lo que ofreció por esta casa. */
  oferta: Oferta | null;
  /** La última vez que la vio y la próxima que viene a verla. */
  visito: string | null;
  proxima: string | null;
  /** Lo que toca con él; null en quien ya cerró o se perdió. */
  paso: PasoDeCliente | null;
  /** El día que tiene puesto para llamarle (AAAA-MM-DD), aunque ya haya pasado. */
  recordatorio: string | null;
  /** La que hoy le interesa, si es otra. */
  otra: { id: string; titulo: string } | null;
  /** Por qué se perdió. */
  motivo: string | null;
}

export interface Dicho {
  texto: string;
  cuando: string;
  tipo: "nota" | "llamada" | "visita";
  /** Se escribió al anotar esta visita. Si es false, es lo que se anotó en los días siguientes y puede hablar de otra cosa. */
  segura: boolean;
}

export interface VisitaDeCasa {
  id: string | null;
  clienteId: string;
  cliente: string;
  inicio: string;
  fin: string | null;
  estado: EstadoCita;
  situacion: "por_venir" | "sin_anotar" | "hecha" | "no_llego" | "cancelada";
  /** Lo anotado después de la visita, de lo primero a lo último. */
  dijeron: Dicho[];
  /** Otras casas que vio en esos días: lo que dijo puede ser de ellas. */
  tambienVio: string[];
}

/** Las que todavía no empiezan, de la más cercana a la más lejana. La que está pasando ahora ya no se cancela ni se anuncia. */
export const visitasQueVienen = (visitas: VisitaDeCasa[], ahora: Date): VisitaDeCasa[] =>
  visitas.filter((v) => v.situacion === "por_venir" && Date.parse(v.inicio) > ahora.getTime()).sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));

export interface PropuestaDeCasa {
  clienteId: string;
  cliente: string;
  cuando: string;
  noLeIntereso: boolean;
}

export interface ClienteQueSirve {
  id: string;
  nombre: string;
  telefono: string;
  etapa: Etapa;
  /** "Compra · Escazú · hasta $600.000". */
  busca: string;
  quieto: number;
  /** Cuándo se la propusiste; null si no. */
  propuesta: string | null;
}

export interface CasaComparable {
  id: string;
  codigo: string;
  titulo: string;
  zona: string | null;
  precio: number;
  moneda: Casa["moneda"];
  m2: number;
  porM2: number;
  texto: string;
  /** Días publicada. */
  dias: number;
  /** Visitas hechas. */
  visitas: number;
  /** Es la casa que se está viendo. */
  esta: boolean;
}

export interface Movimiento {
  que: "entro" | "anuncio" | "llego" | "visita" | "oferta" | "propuesta" | "no_le_intereso" | "reserva" | "cierre";
  /** ISO o, con `soloDia`, AAAA-MM-DD. */
  cuando: string;
  soloDia: boolean;
  texto: string;
  clienteId: string | null;
}

export interface DetalleCasa {
  casa: Casa;
  interesados: ClienteDeCasa[];
  /** La vieron o preguntaron por ella y hoy quieren otra. */
  tambien: ClienteDeCasa[];
  perdidos: ClienteDeCasa[];
  /** De la más nueva a la más vieja; primero las que vienen. */
  visitas: VisitaDeCasa[];
  propuestas: PropuestaDeCasa[];
  sirve: ClienteQueSirve[];
  /** Con ella incluida, de la más cara por metro a la más barata. Vacía si no hay otra parecida en oferta. */
  comparables: CasaComparable[];
  /** De lo más nuevo a lo más viejo. */
  movimientos: Movimiento[];
  /** Los que escribieron desde sus anuncios. */
  llegaron: { id: string; nombre: string; cuando: string }[];
}

/** Los días en que lo que se anota de un cliente todavía suele ser de la visita. */
const DIAS_DESPUES = 3;
/** El renglón de la visita y lo que se contó de ella se escriben juntos. */
const JUNTOS_MS = 60_000;

export function pasoDeCliente(c: Cliente, x: { zona: string; hoy: string }): PasoDeCliente | null {
  const p = c.paso;
  if (!p) return null;
  const dice = (texto: string, urgente: boolean): PasoDeCliente => ({ tipo: p.tipo, texto, urgente });
  switch (p.tipo) {
    case "contestar":
      return dice(p.que === "hablar" ? "Quiere hablar contigo" : p.que === "respuesta" ? "Tiene una respuesta por revisar" : "Espera tu respuesta", true);
    case "resultado":
      return dice(`Anotar cómo te fue en la visita de ${haceDias(diasDesde(p.inicio, x))}`, true);
    case "recordatorio": {
      const cuando = p.cuando === "futuro" ? -p.dias : p.dias;
      const sinNota = cuando === 0 ? "Hoy toca llamarle" : `${cuando > 0 ? "Tocaba" : "Toca"} llamarle ${haceDias(cuando)}`;
      return dice(p.nota?.trim() ? `${textoRecordatorio(p)} · ${p.nota.trim()}` : sinNota, p.cuando !== "futuro");
    }
    case "visita": {
      const { dias, texto } = cuandoEs(p, x);
      return dice(`Visita ${texto}`, !p.confirmada && dias <= 1);
    }
    case "enfriado":
      return dice(`Hace ${p.dias} días que no pasa nada`, false);
    case "ninguno":
      return dice("Ponle un recordatorio", false);
  }
}

/** null si esa casa no está. */
export function detalleDeCasa(id: string, d: DatosDetalle): DetalleCasa | null {
  const casa = d.armadas.find((c) => c.id === id);
  if (!casa) return null;
  const x = { ahora: d.ahora, zona: d.zona, hoy: fechaIso(fechaLocal(d.ahora, d.zona)) };
  const diaDe = (iso: string) => fechaIso(fechaLocal(new Date(iso), d.zona));
  const masNuevo = <T extends { cuando: string }>(a: T, b: T) => Date.parse(b.cuando) - Date.parse(a.cuando);
  const clientes = new Map(d.clientes.map((c) => [c.id, c]));
  const nombre = (cliente: string) => (clientes.has(cliente) ? nombreCliente(clientes.get(cliente)!) : "Un cliente");
  const titulos = new Map(d.armadas.map((c) => [c.id, c.titulo.trim()]));
  const actividades = [...d.actividades].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

  // --- Las visitas y lo que dijeron ---
  const situacion = (v: FilaVisita): VisitaDeCasa["situacion"] => {
    const estado = v.estado as EstadoCita;
    if (!sigueEnPie(estado)) return estado === "realizada" ? "hecha" : estado === "no_asistio" ? "no_llego" : "cancelada";
    return faltaAnotar({ inicio: v.inicio, fin: v.fin ?? v.inicio, estado }, d.ahora) ? "sin_anotar" : "por_venir";
  };
  const suyas = d.visitas.filter((v) => v.propiedad_id === id);
  const visitasDe = agrupar(d.visitas, (v) => v.contacto_id);
  const dichos = new Map<FilaVisita, Dicho[]>();
  const ultimaVisita = new Map<string, FilaActividad>();
  for (const a of actividades) {
    if (a.tipo === "visita" && tituloDeVisita(a.texto)) ultimaVisita.set(a.contacto_id, a);
    const texto = loQueAnoto(a);
    if (!texto) continue;
    const [t, dia] = [Date.parse(a.created_at), diaDe(a.created_at)];
    // "Cómo fue la visita" va pegado al renglón de su visita, que dice de qué casa era.
    const junto = esComoFue(a.texto) ? ultimaVisita.get(a.contacto_id) : undefined;
    const renglon = junto && t - Date.parse(junto.created_at) <= JUNTOS_MS ? junto.texto : null;
    if (renglon && seCancelo(renglon)) continue;
    const nombrada = renglon && tituloDeVisita(renglon);
    if (nombrada && nombrada !== casa.titulo.trim() && [...titulos.values()].includes(nombrada)) continue;
    const segura = nombrada === casa.titulo.trim();
    // Vienen de la más nueva a la más vieja: la primera que ya había empezado es la última que hizo.
    const visita = (visitasDe.get(a.contacto_id) ?? []).find(
      (v) => v.propiedad_id === id && v.estado !== "cancelada" && Date.parse(v.inicio) <= t && (segura || diasEntreFechas(diaDe(v.inicio), dia) <= DIAS_DESPUES),
    );
    // Lo que se contó de una visita que después se corrigió ya no es de ella: «Le gustó mucho» no va en una a la que al final no llegó.
    const hizo = renglon ? seHizo(renglon) : null;
    if (visita && (hizo === null || sigueValiendo(hizo, visita.estado as EstadoCita))) {
      dichos.set(visita, [...(dichos.get(visita) ?? []), { texto, cuando: a.created_at, tipo: a.tipo as Dicho["tipo"], segura }]);
    }
  }
  const visitas = suyas.map((v): VisitaDeCasa => {
    const otras = (visitasDe.get(v.contacto_id) ?? []).filter(
      (o) => o.propiedad_id && o.propiedad_id !== id && ["hecha", "sin_anotar"].includes(situacion(o)) && Math.abs(diasEntreFechas(diaDe(v.inicio), diaDe(o.inicio))) <= DIAS_DESPUES,
    );
    return {
      id: v.id ?? null,
      clienteId: v.contacto_id,
      cliente: nombre(v.contacto_id),
      inicio: v.inicio,
      fin: v.fin ?? null,
      estado: v.estado as EstadoCita,
      situacion: situacion(v),
      dijeron: dichos.get(v) ?? [],
      tambienVio: [...new Set(otras.flatMap((o) => titulos.get(o.propiedad_id!) ?? []))],
    };
  });

  // --- Cada cliente ---
  const ficha = (clienteId: string, oferta: Oferta | null = null): ClienteDeCasa | null => {
    const c = clientes.get(clienteId);
    if (!c) return null;
    const susVisitas = visitas.filter((v) => v.clienteId === clienteId);
    return {
      id: c.id,
      nombre: nombreCliente(c),
      telefono: c.telefono,
      etapa: c.etapa,
      chat: c.chat,
      quieto: c.quieto,
      ultimoMovimiento: c.ultimoMovimiento,
      oferta,
      visito: susVisitas.find((v) => v.situacion === "hecha")?.inicio ?? null,
      proxima: susVisitas.filter((v) => v.situacion === "por_venir").at(-1)?.inicio ?? null,
      paso: pasoDeCliente(c, x),
      recordatorio: c.seguimiento_fecha,
      otra: c.casa && c.casa.id !== id ? { id: c.casa.id, titulo: c.casa.titulo } : null,
      motivo: c.etapa === "perdido" ? c.motivo_perdida : null,
    };
  };
  const enFicha = (lista: { id: string; oferta?: Oferta | null }[]) => lista.flatMap((i) => ficha(i.id, i.oferta) ?? []);

  // --- A quién se le propuso: por la marca o por la Historia ---
  const deEsta = actividades.flatMap((a) => {
    const paso = leerDeCasa(a.texto);
    return paso && paso.codigo === casa.codigo.toUpperCase() ? [{ ...a, paso }] : [];
  });
  const propuestas = new Map<string, PropuestaDeCasa>();
  const proponer = (clienteId: string, cuando: string, noLeIntereso: boolean) => {
    const antes = propuestas.get(clienteId);
    if (!antes || Date.parse(cuando) >= Date.parse(antes.cuando)) propuestas.set(clienteId, { clienteId, cliente: nombre(clienteId), cuando, noLeIntereso: noLeIntereso || !!antes?.noLeIntereso });
  };
  const deLaMarca = (pares: ReadonlySet<string> | undefined) =>
    [...(pares ?? [])].flatMap((par) => {
      const [clienteId, casaId] = par.split(":");
      const cuando = d.cuando.get(par);
      return clienteId && casaId === id && cuando ? [{ clienteId, cuando }] : [];
    });
  for (const m of deLaMarca(d.propuestas?.hechas)) proponer(m.clienteId, m.cuando, false);
  for (const a of deEsta) if (a.paso.que === "propuesta" || a.paso.que === "no_le_intereso") proponer(a.contacto_id, a.created_at, a.paso.que === "no_le_intereso");
  // Descartar a alguien sin proponérsela también deja esa marca: solo dice que no le interesó si antes se la propusieron.
  for (const m of deLaMarca(d.propuestas?.descartadas)) if (propuestas.has(m.clienteId)) proponer(m.clienteId, m.cuando, true);

  // --- A quién más le sirve: los mismos que cuenta `casa.sirve` ---
  const yaLaConocen = new Set([...casa.interesados, ...casa.tambien].map((i) => i.id));
  const descartados = new Set(deLaMarca(d.propuestas?.descartadas).map((m) => m.clienteId));
  const cerrada = casa.estado === "vendida" || casa.estado === "alquilada";
  const paraEncajar = { ...casa, foto: null };
  const sirve = d.clientes
    .filter((c) => !cerrada && c.activo && !buscaVacia(c.busca) && !yaLaConocen.has(c.id) && !descartados.has(c.id) && !propuestas.get(c.id)?.noLeIntereso && encaja(c.busca, casa))
    .map((c) => ({ c, puntos: puntajeEncaje(c.busca, paraEncajar), propuesta: propuestas.get(c.id)?.cuando ?? null }))
    .sort((a, b) => Number(a.propuesta !== null) - Number(b.propuesta !== null) || b.puntos - a.puntos || a.c.quieto - b.c.quieto || nombreCliente(a.c).localeCompare(nombreCliente(b.c), "es"))
    .map(({ c, propuesta }): ClienteQueSirve => ({ id: c.id, nombre: nombreCliente(c), telefono: c.telefono, etapa: c.etapa, busca: resumenBusca(c.busca), quieto: c.quieto, propuesta }));

  // --- Contra sus otras: el mismo grupo de la mediana ---
  const donde = casa.porM2.comparacion?.donde?.trim().toLowerCase();
  const comparables = d.armadas
    .filter((c) => c.id === id || (c.enOferta && c.tipo === casa.tipo && c.operacion === casa.operacion && c.moneda === casa.moneda && (!donde || c.zona?.trim().toLowerCase() === donde)))
    .flatMap((c): CasaComparable[] => {
      const m2 = metrosDe(c);
      if (c.precio === null || m2 === null || c.porM2.valor === null || !c.porM2.texto) return [];
      return [{ id: c.id, codigo: c.codigo, titulo: c.titulo, zona: c.zona, precio: c.precio, moneda: c.moneda, m2, porM2: c.porM2.valor, texto: c.porM2.texto, dias: c.publicada.dias, visitas: c.visitas.hechas, esta: c.id === id }];
    })
    .sort((a, b) => b.porM2 - a.porM2);

  // --- Lo que ha pasado ---
  const anuncios = d.anuncios.filter((a) => a.propiedad_id === id);
  const susAnuncios = new Set(anuncios.map((a) => a.id));
  const llegaron = d.clientes
    .filter((c) => c.anuncio_id && susAnuncios.has(c.anuncio_id))
    .map((c) => ({ id: c.id, nombre: nombreCliente(c), cuando: c.created_at }))
    .sort(masNuevo);
  const movimientos: Movimiento[] = [{ que: "entro", cuando: casa.created_at, soloDia: false, texto: casa.delSitio ? "Llegó de tu sitio" : "Entró al panel", clienteId: null }];
  const paso = (que: Movimiento["que"], cuando: string, texto: string, clienteId: string | null = null, soloDia = false) => movimientos.push({ que, cuando, soloDia, texto, clienteId });
  for (const a of anuncios) if (a.publicado_en) paso("anuncio", a.publicado_en.slice(0, 10), "Se publicó en Encuentra24", null, true);
  for (const l of llegaron) paso("llego", l.cuando, `${l.nombre} escribió desde el anuncio`, l.id);
  for (const v of visitas) {
    const quien = v.cliente;
    if (v.situacion === "hecha") paso("visita", v.inicio, `${quien} la visitó`, v.clienteId);
    else if (v.situacion === "no_llego") paso("visita", v.inicio, `${quien} no llegó a la visita`, v.clienteId);
    else if (v.situacion === "sin_anotar") paso("visita", v.inicio, `Visita con ${quien}, sin anotar cómo salió`, v.clienteId);
    else if (v.situacion === "cancelada") {
      // La Historia dice cuándo se canceló. Sin eso, el día de la visita, si ya pasó: una de la semana que viene no "pasó" todavía.
      const fin = `del ${etiquetaHorario(new Date(v.inicio), d.zona)} cancelada`;
      const cuando = actividades.find((a) => a.contacto_id === v.clienteId && a.tipo === "visita" && a.texto.endsWith(fin))?.created_at ?? (Date.parse(v.inicio) <= d.ahora.getTime() ? v.inicio : null);
      if (cuando) paso("visita", cuando, `Se canceló la visita de ${quien}`, v.clienteId);
    }
  }
  const porTitulo = agrupar(d.armadas, (c) => c.titulo.trim());
  for (const a of actividades) {
    const monto = a.tipo === "oferta" && casasDeOferta(a.texto, porTitulo, clientes.get(a.contacto_id)?.propiedad_interes_id).includes(id) ? montoDeOferta(a.texto) : null;
    if (monto) paso("oferta", a.created_at, `${nombre(a.contacto_id)} ofreció ${monto}`, a.contacto_id);
  }
  for (const a of deEsta) {
    const quien = nombre(a.contacto_id);
    if (a.paso.que === "propuesta") paso("propuesta", a.created_at, `Se la propusiste a ${quien}`, a.contacto_id);
    else if (a.paso.que === "no_le_intereso") paso("no_le_intereso", a.created_at, `A ${quien} no le interesó`, a.contacto_id);
    else if (a.paso.que === "reservo") paso("reserva", a.created_at, `${quien} la reservó${a.paso.hasta ? ` hasta el ${fechaCorta(a.paso.hasta)}` : ""}`, a.contacto_id);
    else paso("reserva", a.created_at, `Se quitó la reserva de ${quien}`, a.contacto_id);
  }
  const alquilada = casa.estado === "alquilada";
  if (casa.cierre) {
    const { precio, moneda, fecha, cliente, clienteId } = casa.cierre;
    paso("cierre", fecha, `Se ${alquilada ? "alquiló" : "vendió"} a ${cliente}${precio === null ? "" : ` en ${montoExacto(precio, moneda)}${alquilada ? " al mes" : ""}`}`, clienteId);
  } else if (casa.cerroOtro) paso("cierre", casa.cerroOtro.desde, `La ${alquilada ? "alquiló" : "vendió"} otro corredor`, null, true);
  // Una fecha sin hora cuenta como el mediodía de ese día.
  const instante = (m: Movimiento) => Date.parse(m.soloDia ? `${m.cuando}T18:00:00Z` : m.cuando);

  return {
    casa,
    interesados: enFicha(casa.interesados),
    tambien: enFicha(casa.tambien),
    perdidos: enFicha(casa.perdidos),
    visitas,
    propuestas: [...propuestas.values()].sort(masNuevo),
    sirve,
    comparables: comparables.length > 1 && comparables.some((c) => c.esta) ? comparables : [],
    movimientos: movimientos.sort((a, b) => instante(b) - instante(a)),
    llegaron,
  };
}
