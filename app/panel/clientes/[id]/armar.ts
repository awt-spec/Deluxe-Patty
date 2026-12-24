import { faltaConfirmar } from "@/lib/agenda/estado-visita";
import { etiquetaHorario, horaCorta } from "@/lib/agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "@/lib/agenda/tiempo";
import { casaYaCerrada, fechaCierre, type Cliente } from "@/lib/crm/cartera";
import { datosDelNegocio, liquidacionCierre, montoClaro, porcentaje, type FilaContable } from "@/lib/crm/contable";
import { monedaDe, type Moneda } from "@/lib/crm/dinero";
import { sinPartirHora } from "@/lib/crm/lista-clientes";
import { NOMBRE_ETAPA, origenCon, telefonoBonito, type Etapa } from "@/lib/crm/perfil";
import { nombreDelDia } from "@/lib/crm/seguimiento";
import { estadoDeVisita, mayuscula } from "@/lib/panel/agenda-vista";
import { haceDias, haceRato } from "@/lib/panel/atencion-reglas";
import { citar, cuerpoDe, resumenCuerpo } from "@/lib/panel/chat-reglas";
import { porAnotar, type VisitaPorAnotar } from "@/lib/panel/como-te-fue";
import { contraLista, cuandoCorto } from "@/lib/panel/inicio-reglas";
import { textoPaso, type TextoPaso } from "@/lib/panel/paso";
import { primerNombre } from "@/lib/panel/visita-reglas";
import type { Leido } from "./leer";
import { casaQueCerro, casasDelCliente, paraComparar, precioDeCasa } from "./reglas/casas";
import type { VisitaSuya } from "./reglas/filas";
import { cuandoOfrecio, historiaDe, ofertasDe, type OfertaPasada } from "./reglas/historia";
import { corto, haceTiempo } from "./reglas/palabras";
import { comoLlego, despuesDePerderse, faltaSaber, interesEn, queHayEnJuego, queQuiere, queRecordar } from "./reglas/resumen";
import { pedirRecomendado, queSigue, type PasoDeFicha } from "./reglas/sigue";
import { repartirVisitas, visitasSuyas } from "./reglas/visitas";

// De lo que se leyó de un cliente (leer.ts) a lo que enseña su ficha: todo en palabras y en datos planos, que también viajan al
// navegador. Puro.

/** Las que le sirven y no conoce, a la vista; de las demás se dice cuántas son. */
const SIRVEN = 12;

export interface PasoEnPantalla {
  clave: string;
  tipo: PasoDeFicha["tipo"];
  /** Qué espera su chat. */
  que: "hablar" | "respuesta" | "sin_contestar" | null;
  texto: string;
  detalle: string | null;
  tono: TextoPaso["tono"];
  /** Lo último que escribió, si hay que contestarle; la casa, si es una visita. */
  sobre: string | null;
  visita: string | null;
  porConfirmar: boolean;
  /** Es una visita que está pasando ahora. */
  ahora: boolean;
  anotar: VisitaPorAnotar | null;
}

export interface VisitaEnPantalla {
  id: string;
  titulo: string;
  /** "Mañana, 9:00 a. m." las que vienen; "14 dic" las que pasaron. */
  cuando: string;
  estado: { tono: "verde" | "ambar" | "rojo" | "morado" | "gris"; texto: string };
  comoFue: string | null;
  porConfirmar: boolean;
  /** Ya empezó: se puede anotar o corregir cómo salió. */
  anotar: VisitaPorAnotar | null;
  falta: boolean;
}

export interface Juego {
  /** Es un alquiler: los montos son de cada mes. */
  alMes: boolean;
  casa: { id: string; titulo: string; foto: string | null; zona: string | null; aviso: string | null; pide: string | null } | null;
  /** Está anotada como la que le interesa; si no, es la última que vio. */
  segura: boolean;
  /** La casa ya se vendió o se alquiló: esa comisión ya no va a entrar. */
  yaCerrada: boolean;
  oferta: { monto: string; contra: string | null; cuando: string | null } | null;
  comision: { monto: string; regla: string } | null;
  antes: OfertaPasada[];
  otros: { id: string; nombre: string; detalle: string }[];
}

export interface Cierre {
  alquiler: boolean;
  cuando: string;
  casa: { id: string; titulo: string; foto: string | null } | null;
  /** null: falta anotar en cuánto. */
  cuenta: { filas: FilaContable[]; moneda: Moneda } | null;
  datos: { nombre: string; valor: string }[];
  /** La casa sigue ofreciéndose: lo que hay que mandar para marcarla vendida o alquilada. */
  sigueEnOferta: Record<string, string> | null;
}

export interface Perdida {
  motivo: string | null;
  cuando: string;
  casa: { id: string; titulo: string } | null;
  /** Cuándo volvió a escribir, si lo hizo. */
  volvio: string | null;
  nuevas: { id: string; titulo: string; precio: string | null }[];
}

const COMO_ESTA: Record<string, string> = { reservada: "Reservada", vendida: "Ya se vendió", alquilada: "Ya se alquiló", inactiva: "Pausada" };
/** Para nombrarlo dentro de una frase: uno larguísimo, hasta donde alcance. */
const comoSeLlama = (c: Pick<Cliente, "nombre" | "telefono">) => corto(c.nombre?.trim() ?? "", 40) || telefonoBonito(c.telefono);

/** Hace cuánto fue un momento: "hace 19 min", "ayer", "hace 4 meses". */
function haceCuanto(iso: string, ahora: Date, zona: string): string {
  const dias = diasEntreFechas(fechaIso(fechaLocal(new Date(iso), zona)), fechaIso(fechaLocal(ahora, zona)));
  return dias < 45 ? haceRato(iso, ahora, zona) : haceTiempo(dias);
}

export function armarFicha(l: Leido, ahora: Date) {
  const { cliente: c, corredor } = l;
  const zona = corredor.zona_horaria;
  const asistente = corredor.nombre_asistente ?? "Patty";
  const hoy = fechaIso(fechaLocal(ahora, zona));
  const dia = (iso: string) => fechaIso(fechaLocal(new Date(iso), zona));
  const casas = new Map(l.casas.map((x) => [x.id, x]));

  const visitas = visitasSuyas({ cliente: c.id, visitas: l.visitas, casas, actividades: l.actividades, zona });
  const { vienen, pasadas } = repartirVisitas(visitas, ahora);
  const ofrecio = Number(c.oferta_monto ?? 0) > 0 ? cuandoOfrecio(l.actividades) : null;
  const llego = comoLlego(c.origen, l.delSitio);
  const seSabe = !!l.anuncio || origenCon(c.origen, l.delSitio) === "sitio";
  const dijo = loUltimoQueDijo(l, ahora);
  const conSuNombre = { id: c.id, nombre: comoSeLlama(c) };
  const paraAnotar = (v: VisitaSuya) => porAnotar({ id: v.id, inicio: v.inicio, estado: v.estado, cliente: conSuNombre, casa: v.titulo ? { titulo: v.titulo } : null, comoFue: v.comoFue }, zona);
  const enPantalla = (v: VisitaSuya, falta: boolean): VisitaEnPantalla => {
    const empezo = Date.parse(v.inicio) <= ahora.getTime();
    // La que se canceló antes de su día también dice cuándo iba a ser: «El 31 dic», no «Hoy».
    const cuando = empezo ? cuandoCorto(v.inicio, ahora, zona, (d) => `hoy, ${horaCorta(d, zona)}`) : textoPaso({ tipo: "visita", visita: v.id, inicio: v.inicio, confirmada: false }, ahora, zona)!.texto.replace(/^Visita /u, "");
    return {
      id: v.id,
      titulo: v.titulo ?? "Sin casa anotada",
      cuando: sinPartirHora(mayuscula(cuando)),
      estado: estadoDeVisita(v, ahora),
      comoFue: v.comoFue,
      porConfirmar: faltaConfirmar(v, ahora),
      anotar: empezo || v.estado === "cancelada" || v.estado === "no_asistio" ? paraAnotar(v) : null,
      falta,
    };
  };

  const pasos = queSigue({ cliente: c, espera: l.espera, visitas, ofrecio, ahora, zona }).map((p, i): PasoEnPantalla => {
    const visita = p.tipo === "visita" || p.tipo === "resultado" ? (visitas.find((v) => v.id === p.visita) ?? null) : null;
    const texto =
      p.tipo === "oferta"
        ? { texto: `Contéstale su oferta de ${montoClaro(Number(c.oferta_monto), monedaDe(c.oferta_moneda))}`, detalle: `la hizo ${haceDias(p.dias)}`, tono: "ambar" as const }
        : textoPaso(p, ahora, zona)!;
    const enCurso = p.tipo === "visita" && Date.parse(p.inicio) <= ahora.getTime();
    return {
      ...texto,
      texto: sinPartirHora(texto.texto),
      ...(enCurso ? { detalle: "Es ahora", tono: "verde" as const } : { detalle: texto.detalle && mayuscula(texto.detalle) }),
      clave: `${p.tipo}-${visita?.id ?? i}`,
      tipo: p.tipo,
      que: p.tipo === "contestar" ? p.que : null,
      sobre: p.tipo === "contestar" ? (dijo?.texto ?? null) : (visita?.titulo ?? null),
      visita: visita?.id ?? null,
      porConfirmar: p.tipo === "visita" && !p.confirmada && !enCurso,
      ahora: enCurso,
      anotar: p.tipo === "resultado" && visita ? paraAnotar(visita) : null,
    };
  });

  const relaciones = casasDelCliente({ cliente: c, casas: l.casas, visitas, actividades: l.actividades, anuncio: l.anuncio?.casa ?? null, marcas: l.marcas, ofrecio, ahora, zona });
  const suCasa = casas.get(c.casa?.id ?? "") ?? null;
  const aLaVista = relaciones.sirven.slice(0, SIRVEN);
  const comparables = [...relaciones.suyas, ...aLaVista].flatMap((x) => {
    const casa = casas.get(x.id);
    return casa && (casa.estado === "activa" || casa.estado === "reservada") ? [paraComparar(casa, c.busca, ahora, zona)] : [];
  });

  return {
    id: c.id,
    /** Cómo se le dice en títulos y botones. */
    alias: comoSeLlama(c),
    primer: primerNombre(c),
    nombre: c.nombre?.trim() || null,
    telefono: c.telefono,
    telefonoBonito: telefonoBonito(c.telefono),
    email: l.email,
    notas: l.notas,
    etapa: c.etapa as Etapa,
    enEtapa: haceTiempo(diasEntreFechas(dia(c.etapa_at), hoy)),
    activo: c.activo,
    operacion: c.operacion,
    interes: interesEn(c.interes),
    asistente,
    chat: c.chat,
    /** Alguna vez escribió por WhatsApp: su número ya no se cambia. */
    escribio: !!l.escribio,
    /** Cómo llegó, para corregirlo. null si se sabe de seguro: por un anuncio o por el sitio web. */
    origen: seSabe ? null : (c.origen ?? "otro"),
    llego: { como: llego.corto, frase: llego.frase, hace: haceTiempo(diasEntreFechas(dia(c.created_at), hoy)), cuando: nombreDelDia(dia(c.created_at), hoy), anuncio: l.anuncio && { id: l.anuncio.id, titulo: l.anuncio.titulo?.trim() || "Ver el anuncio" } },
    repetido: l.repetido && { id: l.repetido.otro.id, nombre: comoSeLlama(l.repetido.otro), telefono: telefonoBonito(l.repetido.otro.telefono), por: l.repetido.por },
    busca: c.busca,
    quiere: queQuiere(c.busca),
    falta: c.activo ? faltaSaber(c.busca) : [],
    recordatorio:
      c.seguimiento_fecha && c.recordatorio
        ? { fecha: c.seguimiento_fecha, nota: c.seguimiento_nota, dia: mayuscula(nombreDelDia(c.seguimiento_fecha, hoy)), ...textoPaso({ tipo: "recordatorio", ...c.recordatorio, fecha: c.seguimiento_fecha }, ahora, zona)! }
        : null,
    hoy,
    dijo,
    recuerda: queRecordar(l.notas, l.chats, asistente),
    enJuego: queHayEnJuego(c, suCasa),
    pasos,
    recomendado: pedirRecomendado(fechaCierre(c), l.actividades, ahora),
    juego: loQueEstaEnJuego(l, relaciones.suyas.find((x) => x.id === suCasa?.id)?.aviso ?? null, ofrecio, ahora),
    historia: historiaDe({
      actividades: l.actividades,
      correos: l.correos,
      chats: l.chats,
      visitas,
      llego: { cuando: c.created_at, frase: llego.frase, detalle: l.anuncio?.titulo ? `Por el anuncio «${l.anuncio.titulo.trim()}»` : null },
      asistente,
      ahora,
      zona,
    }),
    visitas: { vienen: vienen.map((v) => enPantalla(v, false)), pasadas: pasadas.map((v) => enPantalla(v, v.falta)) },
    /** Cuándo es cada una de las que se cancelarían al perderlo. */
    porCancelar: vienen.filter((v) => Date.parse(v.inicio) > ahora.getTime()).map((v) => etiquetaHorario(new Date(v.inicio), zona)),
    casas: { suyas: relaciones.suyas, sirven: aLaVista, masSirven: relaciones.sirven.length - aLaVista.length, no: relaciones.no },
    comparables,
    cierre: comoCerro(l, ahora),
    perdida: comoSePerdio(l, ahora),
  };
}

export type Ficha = ReturnType<typeof armarFicha>;

function loUltimoQueDijo(l: Leido, ahora: Date): { texto: string; cuando: string } | null {
  const suyos = l.chats.flatMap((c) => c.mensajes.filter((m) => m.direccion === "entrante"));
  const [ultimo] = suyos.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return ultimo ? { texto: sinPartirHora(citar(resumenCuerpo(cuerpoDe(ultimo)), 160)), cuando: haceCuanto(ultimo.created_at, ahora, l.corredor.zona_horaria) } : null;
}

function loQueEstaEnJuego(l: Leido, aviso: string | null, ofrecio: string | null, ahora: Date): Juego | null {
  const { cliente: c, corredor } = l;
  if (!c.activo) return null;
  const zona = corredor.zona_horaria;
  const casa = l.casas.find((x) => x.id === c.casa?.id) ?? null;
  const monto = Number(c.oferta_monto ?? 0);
  const moneda = monedaDe(c.oferta_moneda);
  const lista = Number(casa?.precio ?? 0);
  const ofertas = ofertasDe(l.actividades, ahora, zona);
  const actual = monto > 0 ? montoClaro(monto, moneda) : null;
  const cerrada = casaYaCerrada(c);
  return {
    alMes: (casa?.operacion ?? c.operacion) === "alquiler",
    casa: casa && { id: casa.id, titulo: casa.titulo.trim(), foto: casa.foto, zona: casa.zona ?? casa.canton, aviso: aviso ?? COMO_ESTA[casa.estado] ?? null, pide: lista > 0 ? montoClaro(lista, monedaDe(casa.moneda)) : null },
    segura: !!casa && c.propiedad_interes_id === casa.id,
    yaCerrada: cerrada,
    oferta: actual ? { monto: actual, contra: lista > 0 && moneda === monedaDe(casa?.moneda) ? contraLista((monto - lista) / lista) : null, cuando: ofrecio && haceCuanto(ofrecio, ahora, zona) } : null,
    comision:
      c.comision.monto > 0 && !cerrada
        ? { monto: montoClaro(c.comision.monto, c.comision.moneda), regla: c.operacion === "alquiler" ? "un mes de renta" : `${porcentaje(corredor.comision_pct ?? 5)} de ${actual ? "lo que ofreció" : "lo que pide"}` }
        : null,
    // La primera es la que está en pie: arriba ya sale con su monto.
    antes: actual && ofertas[0]?.monto === actual ? ofertas.slice(1) : ofertas,
    otros: c.compiten.flatMap(({ id }) => {
      const otro = l.clientes.find((x) => x.id === id);
      if (!otro) return [];
      const suya = Number(otro.oferta_monto ?? 0);
      return [{ id, nombre: comoSeLlama(otro), detalle: suya > 0 && otro.propiedad_interes_id === casa?.id ? `ofreció ${montoClaro(suya, monedaDe(otro.oferta_moneda))}` : `está en ${NOMBRE_ETAPA[otro.etapa]}` }];
    }),
  };
}

function comoCerro(l: Leido, ahora: Date): Cierre | null {
  const { cliente: c, corredor } = l;
  const cerro = fechaCierre(c);
  if (!cerro) return null;
  const zona = corredor.zona_horaria;
  const cual = casaQueCerro(c);
  const casa = l.casas.find((x) => x.id === cual) ?? null;
  const operacion = casa?.operacion ?? c.operacion;
  const alquiler = operacion === "alquiler";
  const moneda = monedaDe(c.cierre_moneda);
  const precio = c.cierre_precio === null ? null : Number(c.cierre_precio);
  const comision = c.cierre_comision === null ? null : Number(c.cierre_comision);
  const dia = fechaIso(fechaLocal(new Date(cerro), zona));
  return {
    alquiler,
    cuando: nombreDelDia(dia, fechaIso(fechaLocal(ahora, zona))),
    casa: casa && { id: casa.id, titulo: casa.titulo.trim(), foto: casa.foto },
    cuenta:
      precio === null
        ? null
        : { filas: liquidacionCierre({ precioFinal: precio, moneda, comision, comisionPct: corredor.comision_pct ?? 5, operacion, lista: casa && { precio: casa.precio === null ? null : Number(casa.precio), moneda: casa.moneda } }).filas, moneda },
    datos: precio === null ? [] : datosDelNegocio({ llegoAt: c.created_at, cierreAt: cerro, visitasHechas: c.visitasHechas, oferta: null, precioFinal: precio, moneda, zona }).map((d) => ({ nombre: d.k, valor: d.v })),
    sigueEnOferta:
      casa && precio !== null && (casa.estado === "activa" || casa.estado === "reservada")
        ? { cliente: c.id, casa: casa.id, precio: String(precio), moneda, comision: comision === null ? "" : `${moneda === "USD" ? "$" : "₡"}${comision}`, casa_cerrada: "si" }
        : null,
  };
}

function comoSePerdio(l: Leido, ahora: Date): Perdida | null {
  const { cliente: c, corredor } = l;
  if (c.etapa !== "perdido") return null;
  const zona = corredor.zona_horaria;
  const { volvio, nuevas } = despuesDePerderse(c, l.escribio, l.casas.filter((x) => !l.marcas.descartadas.has(x.id)));
  return {
    motivo: c.motivo_perdida?.trim() || null,
    cuando: nombreDelDia(fechaIso(fechaLocal(new Date(c.etapa_at), zona)), fechaIso(fechaLocal(ahora, zona))),
    casa: c.casa ? { id: c.casa.id, titulo: c.casa.titulo.trim() } : null,
    volvio: volvio && haceCuanto(volvio, ahora, zona),
    nuevas: nuevas.slice(0, 3).map((x) => ({ id: x.id, titulo: x.titulo.trim(), precio: precioDeCasa(x) })),
  };
}
