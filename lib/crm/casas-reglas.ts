import { diaLargo, horaCorta } from "../agenda/formato";
import { diasEntreFechas, fechaIso, fechaLocal } from "../agenda/tiempo";
import { fechaCorta } from "../formato";
import { haceDias } from "../panel/atencion-reglas";
import { MIN_FOTOS_BUENAS } from "../panel/herramientas-patty";
import type { Cliente } from "./cartera";
import type { CasaSinFrases, VisitaCorta } from "./casas";
import { montoExacto, type Moneda } from "./dinero";
import { telefonoBonito } from "./perfil";

// Qué sigue con una casa, cómo va y su línea en la lista. Son reglas, no opiniones: cada frase sale de cifras que están a la vista
// en la ficha y nunca propone un precio (eso lo hablan la corredora y el dueño). Puro; las cifras las arma lib/crm/casas.ts.

export interface Frase {
  texto: string;
  /** Un `Tono` del kit (app/panel/ui/piezas.tsx). */
  tono: "verde" | "ambar" | "rojo" | "azul" | "gris";
}

/** Lo que se hace en la misma pantalla de la casa, sin ir a otra. */
export type HacerConCasa = "vender" | "reservar" | "reactivar" | "proponer" | "informe" | "anunciar" | "fotos" | "datos";

export interface SigueCasa {
  tipo: "oferta" | "resultado" | "anuncio" | "interesado" | "proponer" | "falta" | "precio" | "visita" | "reserva" | "vender" | "reactivar" | "cierre";
  texto: string;
  /** Lo que dice el botón. */
  boton: string;
  /** Adónde lleva; si hay `hacer`, a la casa con eso pedido en la dirección. */
  href: string;
  hacer?: HacerConCasa;
  /** Alguien espera o algo ya se pasó: toca hoy. */
  urgente: boolean;
  clienteId?: string;
  visitaId?: string;
  anuncioId?: string;
}

export interface ContextoCasa {
  ahora: Date;
  zona: string;
  /** Hoy en la zona del corredor, AAAA-MM-DD. */
  hoy: string;
  /** Los que la quieren, enteros: con su chat, su recordatorio y lo que toca con cada uno. */
  interesados: Cliente[];
  /** Cuántos clientes llegaron por ella en los últimos 14 días. */
  nuevos: number;
  /** La última oferta que tuvo, aunque quien la hizo ya no siga. */
  ultimaOferta: string | null;
}

/** Días sin que pase nada con un interesado para que se le recuerde. */
const DIAS_INTERESADO = 3;
const DIAS_SIN_OFERTA = 60;
/** Con menos visitas, que nadie haya ofertado no dice nada. */
const MIN_VISITAS = 5;
const MIN_CAIDAS = 3;
/** Antes de esto una casa no se juzga. */
const DIAS_NUEVA = 14;
/** Una oferta sin movimiento desde hace estos días está quieta (los mismos de la campana, lib/panel/atencion.ts). */
export const DIAS_OFERTA_QUIETA = 4;

const alInicio = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const nombre = (c: Cliente) => c.nombre?.trim() || telefonoBonito(c.telefono);
const esAlquiler = (c: CasaSinFrases) => c.operacion === "alquiler";
const seCerro = (c: CasaSinFrases) => (c.estado === "alquilada" ? "se alquiló" : "se vendió");
const puesto = (c: CasaSinFrases) => c.anuncio.situacion === "publicado" || c.anuncio.situacion === "por_vencer" || c.anuncio.situacion === "vencido";
export const diasDesde = (iso: string, x: Pick<ContextoCasa, "zona" | "hoy">) => diasEntreFechas(fechaIso(fechaLocal(new Date(iso), x.zona)), x.hoy);

/** 3.6 → "3,6 %"; 12.4 → "12 %". */
const pct = (n: number) => `${String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).replace(".", ",")} %`;
/** Cuánto se aleja un monto del precio de lista: "8 % menos que el precio". null si no se puede comparar. */
export function contraElPrecio(monto: number, precio: number | null): string | null {
  if (precio === null) return null;
  if (monto === precio) return "lo que pide";
  const dif = Math.abs(monto / precio - 1) * 100;
  return dif < 0.1 ? "casi lo que pide" : `${pct(dif)} ${monto < precio ? "menos" : "más"} que el precio`;
}

/** "hoy, 3:00 p. m.", "mañana, 10:00 a. m.", "el lunes 28 de diciembre, 10:00 a. m.". */
export function cuandoEs(v: Pick<VisitaCorta, "inicio">, x: Pick<ContextoCasa, "zona" | "hoy">): { dias: number; texto: string } {
  const inicio = new Date(v.inicio);
  const dias = -diasDesde(v.inicio, x);
  return { dias, texto: `${dias === 0 ? "hoy" : dias === 1 ? "mañana" : `el ${diaLargo(inicio, x.zona)}`}, ${horaCorta(inicio, x.zona)}` };
}

const rutaVisita = (v: VisitaCorta) => (v.id ? `/panel/agenda/visita/${v.id}` : "/panel/agenda");
const enLaCasa = (c: CasaSinFrases, hacer: HacerConCasa) => ({
  hacer,
  href: `/panel/propiedades/${c.id}${hacer === "fotos" ? "?ver=fotos#fotos" : hacer === "datos" ? "?ver=datos" : `?hacer=${hacer}`}`,
});
const conCliente = (c: Cliente) =>
  c.paso?.tipo === "contestar" && c.chat
    ? { clienteId: c.id, boton: "Contestar", href: `/panel/conversaciones/${c.chat}` }
    : { clienteId: c.id, boton: "Abrir su ficha", href: `/panel/clientes/${c.id}` };

// --- Qué sigue ---------------------------------------------------------------------------------------------------

function laOferta(c: CasaSinFrases, x: ContextoCasa): SigueCasa | null {
  const o = c.ofertas.find((v) => v.pendiente);
  const quien = o && x.interesados.find((v) => v.id === o.clienteId);
  if (!o || !quien) return null;
  const monto = montoExacto(o.monto, o.moneda);
  const texto =
    quien.paso?.tipo === "contestar"
      ? `${o.cliente} espera tu respuesta y ya ofreció ${monto}`
      : quien.recordatorio
        ? `Toca hablar con ${o.cliente} de su oferta de ${monto}`
        : quien.quieto >= DIAS_OFERTA_QUIETA
          ? `La oferta de ${o.cliente} (${monto}) lleva ${quien.quieto} días sin moverse`
          : `${o.cliente} ofreció ${monto}${o.desde ? ` ${haceDias(diasDesde(o.desde, x))}` : ""}: falta contestarle`;
  return { tipo: "oferta", texto, ...conCliente(quien), urgente: true };
}

function laVisitaSinAnotar(c: CasaSinFrases, x: ContextoCasa): SigueCasa | null {
  const v = c.visitas.porAnotar;
  if (!v) return null;
  const fue = `fue ${haceDias(diasDesde(v.inicio, x))}`;
  const texto = c.visitas.sinAnotar > 1 ? `Faltan ${c.visitas.sinAnotar} visitas por anotar: la última, con ${v.cliente}, ${fue}` : `Anota cómo te fue con ${v.cliente}: la visita ${fue}`;
  return { tipo: "resultado", texto, boton: "Anotar", href: rutaVisita(v), urgente: true, clienteId: v.clienteId, ...(v.id ? { visitaId: v.id } : {}) };
}

function elAnuncioQueVence(c: CasaSinFrases): SigueCasa | null {
  const a = c.anuncio;
  if (!a.id || (a.situacion !== "vencido" && a.situacion !== "por_vencer")) return null;
  const texto = a.texto === "Anuncio vencido" ? "El anuncio está vencido" : `El anuncio ${alInicio(a.texto)}`;
  return { tipo: "anuncio", texto, boton: "Renovar", href: `/panel/anuncios/${a.id}`, urgente: a.situacion === "vencido" || a.faltan === 0, anuncioId: a.id };
}

/** Quien espera respuesta, a quien tocaba llamar o de quien no se sabe nada hace días y no tiene nada por delante. */
function elInteresado(lista: Cliente[], coletilla = ""): SigueCasa | null {
  const espera = lista.find((c) => c.paso?.tipo === "contestar");
  if (espera) return { tipo: "interesado", texto: `${nombre(espera)} espera tu respuesta`, ...conCliente(espera), urgente: true };
  const tocaba = lista.find((c) => c.paso?.tipo === "recordatorio" && c.paso.cuando !== "futuro");
  if (tocaba?.recordatorio) {
    const texto = tocaba.recordatorio.cuando === "hoy" ? `Hoy toca llamar a ${nombre(tocaba)}` : `Tocaba llamar a ${nombre(tocaba)} ${haceDias(tocaba.recordatorio.dias)}`;
    return { tipo: "interesado", texto, ...conCliente(tocaba), urgente: true };
  }
  const olvidados = lista.filter((c) => c.quieto >= DIAS_INTERESADO && (c.paso?.tipo === "enfriado" || c.paso?.tipo === "ninguno"));
  const primero = olvidados[0];
  if (!primero) return null;
  const mas = olvidados.length > 1 ? `; hay ${olvidados.length - 1} más así` : "";
  return { tipo: "interesado", texto: `Hace ${primero.quieto} días que no pasa nada con ${nombre(primero)}${coletilla}${mas}`, ...conCliente(primero), urgente: false };
}

function loQueFalta(c: CasaSinFrases, comienzo: string): SigueCasa | null {
  if (c.falta.length === 0) return null;
  // problemasDeCasa pone las fotos primero: si faltan, es por donde se empieza.
  const fotos = c.fotos < MIN_FOTOS_BUENAS;
  return { tipo: "falta", texto: `${comienzo}: ${c.falta.map(alInicio).join(", ")}`, boton: fotos ? "Subir fotos" : "Completar los datos", ...enLaCasa(c, fotos ? "fotos" : "datos"), urgente: false };
}

function publicarla(c: CasaSinFrases): SigueCasa | null {
  const a = c.anuncio;
  if (a.situacion === "ninguno") return { tipo: "anuncio", texto: "No tiene anuncio en Encuentra24", boton: "Preparar el anuncio", ...enLaCasa(c, "anunciar"), urgente: false };
  if (!a.id || (a.situacion !== "preparado" && a.situacion !== "pausado")) return null;
  const listo = a.situacion === "preparado";
  return {
    tipo: "anuncio",
    texto: listo ? "El anuncio está escrito y falta publicarlo" : "El anuncio está pausado",
    boton: listo ? "Publicarlo" : "Ver el anuncio",
    href: `/panel/anuncios/${a.id}${listo ? "/publicar" : ""}`,
    urgente: false,
    anuncioId: a.id,
  };
}

function elPrecio(c: CasaSinFrases, x: ContextoCasa): SigueCasa | null {
  if (c.ofertas.length > 0) return null;
  const desdeOferta = x.ultimaOferta ? diasDesde(x.ultimaOferta, x) : null;
  if (Math.min(c.publicada.dias, desdeOferta ?? Infinity) < DIAS_SIN_OFERTA) return null;
  const lleva = desdeOferta !== null ? `${desdeOferta} días desde la última oferta` : `${c.publicada.dias} días ${c.publicada.fuente === "encuentra24" ? "publicada" : "en el panel"} y ninguna oferta`;
  return { tipo: "precio", texto: `${lleva}: vale la pena revisar el precio con el dueño`, boton: "Informe para el dueño", ...enLaCasa(c, "informe"), urgente: false };
}

function laQueViene(c: CasaSinFrases, x: ContextoCasa): SigueCasa | null {
  const v = c.visitas.proxima;
  if (!v) return null;
  const { dias, texto } = cuandoEs(v, x);
  const pedir = !v.confirmada && dias <= 1;
  return { tipo: "visita", texto: `${pedir ? "Confirma la visita" : "Visita"} con ${v.cliente}: ${texto}`, boton: "Ver la visita", href: rutaVisita(v), urgente: pedir, clienteId: v.clienteId, ...(v.id ? { visitaId: v.id } : {}) };
}

/** Lo que quedó andando en una casa que ya no se ofrece: gente que va a llegar o un anuncio que sigue trayendo llamadas. */
function loQueQuedoAbierto(c: CasaSinFrases, comoEsta: string): SigueCasa | null {
  const v = c.visitas.proxima;
  if (v)
    return {
      tipo: "visita",
      texto: `${comoEsta} y tiene ${cuantos(c.visitas.vienen, "visita", "visitas")} por venir`,
      boton: "Ver la visita",
      href: rutaVisita(v),
      urgente: true,
      clienteId: v.clienteId,
      ...(v.id ? { visitaId: v.id } : {}),
    };
  if (puesto(c) && c.anuncio.id && c.anuncio.situacion !== "vencido")
    return { tipo: "anuncio", texto: `${comoEsta} y el anuncio sigue puesto en Encuentra24`, boton: "Ver el anuncio", href: `/panel/anuncios/${c.anuncio.id}`, urgente: true, anuncioId: c.anuncio.id };
  return null;
}

/** Lo próximo que toca con una casa, según su estado y en el orden acordado. null: no hay nada pendiente. */
export function queSigueConLaCasa(c: CasaSinFrases, x: ContextoCasa): SigueCasa | null {
  if (c.estado === "reservada") return conReservada(c, x);
  if (c.estado === "inactiva") {
    return (
      loQueQuedoAbierto(c, "Está pausada") ??
      loQueFalta(c, "Antes de ofrecerla, complétala") ?? {
        tipo: "reactivar",
        texto: "Cuando vuelva a estar disponible, ofrécela otra vez",
        boton: "Volver a ofrecerla",
        ...enLaCasa(c, "reactivar"),
        urgente: false,
      }
    );
  }
  if (!c.enOferta) {
    if (!c.cierre && !c.cerroOtro) return { tipo: "cierre", texto: `Falta anotar a quién y en cuánto ${seCerro(c)}`, boton: c.estado === "alquilada" ? "Anotar el alquiler" : "Anotar la venta", ...enLaCasa(c, "vender"), urgente: false };
    return loQueQuedoAbierto(c, `Ya ${seCerro(c)}`) ?? ofrecerlesOtra(c, x);
  }
  const raro = c.porM2.comparacion?.raro ? c.porM2.comparacion : null;
  return (
    laOferta(c, x) ??
    laVisitaSinAnotar(c, x) ??
    elAnuncioQueVence(c) ??
    elInteresado(x.interesados) ??
    (c.sirve.sinProponer
      ? { tipo: "proponer", texto: `Le puede servir a ${cuantos(c.sirve.sinProponer, "cliente", "clientes")} y no se la has ofrecido`, boton: "Ofrecérsela", ...enLaCasa(c, "proponer"), urgente: false }
      : null) ??
    loQueFalta(c, "Complétala") ??
    (raro
      ? {
          tipo: "falta",
          texto: `Revisa el precio o los metros: queda ${Math.abs(raro.pct)} % ${raro.pct > 0 ? "arriba" : "abajo"} de ${raro.contra}`,
          boton: "Revisar los datos",
          ...enLaCasa(c, "datos"),
          urgente: false,
        }
      : null) ??
    publicarla(c) ??
    elPrecio(c, x) ??
    laQueViene(c, x)
  );
}

function conReservada(c: CasaSinFrases, x: ContextoCasa): SigueCasa | null {
  const r = c.reserva;
  if (!r?.clienteId) return { tipo: "reserva", texto: "Está reservada y no dice por quién", boton: "Anotar quién", ...enLaCasa(c, "reservar"), urgente: false };
  if (r.vencida && r.hasta)
    return {
      tipo: "reserva",
      texto: `La reserva de ${r.cliente} venció el ${fechaCorta(r.hasta)}: ¿firmaron o se cayó?`,
      boton: "Anotar qué pasó",
      ...enLaCasa(c, "vender"),
      urgente: true,
      clienteId: r.clienteId,
    };
  const quien = x.interesados.filter((i) => i.id === r.clienteId);
  return (
    laVisitaSinAnotar(c, x) ??
    elInteresado(quien, r.anotada ? ", que la reservó" : ", que la está negociando") ?? {
      tipo: "vender",
      texto: `Cuando firmen, anota ${esAlquiler(c) ? "el alquiler" : "la venta"}: se cierra todo de una vez`,
      boton: esAlquiler(c) ? "Ya se alquiló" : "Ya se vendió",
      ...enLaCasa(c, "vender"),
      urgente: false,
      clienteId: r.clienteId,
    }
  );
}

/** Los que la querían y se quedaron sin ella valen oro: ya se sabe qué buscan. */
function ofrecerlesOtra(c: CasaSinFrases, x: ContextoCasa): SigueCasa | null {
  const sinPlan = x.interesados.filter((i) => i.recordatorio === null && i.paso?.tipo !== "visita");
  const primero = sinPlan[0];
  if (!primero) return null;
  if (sinPlan.length === 1) return { tipo: "interesado", texto: `${nombre(primero)} la quería: ofrécele otra`, boton: "Abrir su ficha", href: `/panel/clientes/${primero.id}`, urgente: false, clienteId: primero.id };
  return { tipo: "interesado", texto: `${sinPlan.length} clientes la querían: ofréceles otra`, boton: "Ver quiénes", href: `/panel/propiedades/${c.id}#interesados`, urgente: false };
}

// --- Cómo va -----------------------------------------------------------------------------------------------------

function faltaLoPrimero(c: CasaSinFrases): string | null {
  const pocas = c.fotos < MIN_FOTOS_BUENAS;
  if (!pocas && c.precio !== null) return null;
  if (c.fotos === 0) return `Sin fotos${c.precio === null ? " ni precio" : ""} casi nadie pregunta`;
  if (!pocas) return "Sin precio cuesta que pregunten";
  const fotos = cuantos(c.fotos, "foto", "fotos");
  return c.precio === null ? `Con ${fotos} y sin precio cuesta que pregunten` : `Con solo ${fotos} cuesta que pregunten`;
}

const cerroOtro = (c: CasaSinFrases) => `La ${c.estado === "alquilada" ? "alquiló" : "vendió"} otro corredor`;

/** «$450.000», o «$3.400 al mes» si se alquiló. */
const enCuantoCerro = (c: CasaSinFrases, precio: number, moneda: Moneda) => `${montoExacto(precio, moneda)}${c.estado === "alquilada" ? " al mes" : ""}`;

function comoCerro(c: CasaSinFrases): Frase {
  if (c.cerroOtro) return { texto: cerroOtro(c), tono: "gris" };
  if (!c.cierre) return { texto: `Falta anotar a quién y en cuánto ${seCerro(c)}`, tono: "ambar" };
  const { precio, moneda, dias } = c.cierre;
  const contra = precio !== null && moneda === c.moneda ? contraElPrecio(precio, c.precio) : null;
  const enCuanto = precio === null ? "" : ` en ${enCuantoCerro(c, precio, moneda)}${contra ? ` (${contra.replace("que pide", "que pedía")})` : ""},`;
  const visitas = c.visitas.hechas > 0 ? ` y con ${cuantos(c.visitas.hechas, "visita", "visitas")}` : "";
  return { texto: `S${seCerro(c).slice(1)}${enCuanto} en ${cuantos(dias, "día", "días")}${visitas}`, tono: "verde" };
}

function comoEstaReservada(c: CasaSinFrases): Frase {
  const r = c.reserva;
  if (!r?.cliente) return { texto: "Reservada, sin anotar por quién", tono: "ambar" };
  if (r.vencida && r.hasta) return { texto: `La reserva venció el ${fechaCorta(r.hasta)}`, tono: "rojo" };
  if (!r.anotada) return { texto: `Reservada; negocia ${r.cliente}`, tono: "azul" };
  return { texto: `Reservada por ${r.cliente}${r.hasta ? ` hasta el ${fechaCorta(r.hasta)}` : ""}`, tono: "azul" };
}

function comoEstaPausada(c: CasaSinFrases): Frase {
  const { motivo, desde } = c.pausa ?? { motivo: null, desde: null };
  if (!desde) return { texto: "Pausada: no se le ofrece a nadie", tono: "gris" };
  return { texto: `Pausada desde el ${fechaCorta(desde)}${motivo ? `: ${alInicio(motivo)}` : ""}`, tono: "gris" };
}

/** El diagnóstico en una frase. Lo primero que se cumple manda. */
export function comoVaLaCasa(c: CasaSinFrases, x: ContextoCasa): Frase | null {
  if (c.estado === "reservada") return comoEstaReservada(c);
  if (c.estado === "inactiva") return comoEstaPausada(c);
  if (!c.enOferta) return comoCerro(c);

  const mejores = c.mejoresOfertas.map((o) => o.texto).join(", y ");
  if (c.ofertas.length === 1) return { texto: `Ya tiene una oferta: ${mejores}`, tono: "verde" };
  if (c.ofertas.length > 1) return { texto: `Ya tiene ${c.ofertas.length} ofertas; ${c.mejoresOfertas.length > 1 ? "las mejores" : "la mejor"}, ${mejores}`, tono: "verde" };

  const primero = faltaLoPrimero(c);
  if (primero) return { texto: `${primero}: eso primero`, tono: "ambar" };

  const { hechas, noLlego, canceladas, vienen } = c.visitas;
  if (hechas >= MIN_VISITAS) return { texto: `${hechas} visitas y ninguna oferta${x.ultimaOferta ? " en pie" : ""}: vale la pena revisar el precio con el dueño`, tono: "ambar" };
  const caidas = noLlego + canceladas;
  if (caidas >= MIN_CAIDAS && caidas > 2 * hechas) return { texto: `Se te caen las visitas (${caidas} de ${caidas + hechas}): confírmalas el día antes`, tono: "ambar" };

  if (c.ritmo === "fria" && c.publicada.dias > DIAS_SIN_OFERTA) return { texto: "Nadie la está viendo: revisa la foto principal, el título y el precio", tono: "rojo" };
  if (c.ritmo === "se_mueve") {
    const partes = [vienen > 0 && `${cuantos(vienen, "visita", "visitas")} por venir`, x.nuevos > 0 && cuantos(x.nuevos, "interesado nuevo", "interesados nuevos")].filter(Boolean);
    return { texto: `Se mueve: ${partes.join(" y ")}`, tono: "verde" };
  }
  if (c.publicada.dias <= DIAS_NUEVA && c.enPanel.dias <= DIAS_NUEVA)
    return { texto: `${c.publicada.dias === 0 ? "Acaba de entrar" : `Lleva ${cuantos(c.publicada.dias, "día", "días")}`}: todavía es pronto para saber`, tono: "gris" };
  if (c.ritmo === "fria") return { texto: `Se enfrió: ${diasSinVisitas(c, x)} días sin visitas`, tono: "ambar" };
  const n = c.interesados.length;
  if (n > 0) return { texto: `${cuantos(n, "interesado", "interesados")} y ninguna visita por venir: ${n === 1 ? "proponle" : "proponles"} un día`, tono: "azul" };
  return { texto: c.movimiento.texto, tono: "gris" };
}

/** Desde la última que se hizo (o que pasó y nadie anotó); si nunca hubo, desde que entró al panel. */
function diasSinVisitas(c: CasaSinFrases, x: ContextoCasa): number {
  const pasadas = [c.visitas.ultima, c.visitas.porAnotar].flatMap((v) => (v ? [diasDesde(v.inicio, x)] : []));
  return pasadas.length ? Math.min(...pasadas) : c.enPanel.dias;
}

// --- La línea de la lista ------------------------------------------------------------------------------------------

/** Lo más importante de la casa en un renglón, para la lista. null si no hay nada que agregar a su estado. */
export function situacionDeLaCasa(c: CasaSinFrases, x: ContextoCasa): Frase | null {
  if (c.estado === "reservada") return comoEstaReservada(c);
  if (c.estado === "inactiva") {
    if (c.visitas.vienen > 0) return { texto: `${cuantos(c.visitas.vienen, "visita", "visitas")} por venir`, tono: "ambar" };
    if (puesto(c) && c.anuncio.situacion !== "vencido") return { texto: "El anuncio sigue puesto", tono: "ambar" };
    if (!c.pausa?.desde) return null;
    const el = `el ${fechaCorta(c.pausa.desde)}`;
    return { texto: c.pausa.motivo ? `${c.pausa.motivo}, ${el}` : `Pausada desde ${el}`, tono: "gris" };
  }
  if (!c.enOferta) {
    if (c.cerroOtro) return { texto: `${cerroOtro(c)}, el ${fechaCorta(c.cerroOtro.desde)}`, tono: "gris" };
    if (!c.cierre) return { texto: c.estado === "alquilada" ? "Falta anotar el alquiler" : "Falta anotar la venta", tono: "ambar" };
    const { precio, moneda, fecha } = c.cierre;
    const el = fechaCorta(fechaIso(fechaLocal(new Date(fecha), x.zona)));
    return { texto: `${c.estado === "alquilada" ? "Alquilada" : "Vendida"} el ${el}${precio === null ? "" : ` en ${enCuantoCerro(c, precio, moneda)}`}`, tono: "gris" };
  }
  const viene = c.visitas.proxima && cuandoEs(c.visitas.proxima, x);
  if (viene && viene.dias <= 1) return { texto: `Visita ${viene.texto}`, tono: "azul" };
  const oferta = c.mejoresOfertas[0];
  if (oferta) {
    const pendiente = c.ofertas.some((o) => o.pendiente);
    return { texto: `Oferta de ${montoExacto(oferta.monto, oferta.moneda)}${pendiente ? " por contestar" : ""}`, tono: pendiente ? "rojo" : "verde" };
  }
  if (viene) return { texto: `Visita ${viene.texto}`, tono: "azul" };
  if (c.visitas.porAnotar) return { texto: `Falta anotar la visita de ${haceDias(diasDesde(c.visitas.porAnotar.inicio, x))}`, tono: "ambar" };
  if (c.ritmo === "fria") return { texto: `Quieta: ${diasSinVisitas(c, x)} días sin visitas`, tono: "ambar" };
  const [falta, ...mas] = c.falta;
  if (falta) return { texto: mas.length ? `${falta} y ${cuantos(mas.length, "cosa", "cosas")} más por completar` : falta, tono: "ambar" };
  if (c.sirve.total > 0) return { texto: `Le sirve a ${cuantos(c.sirve.total, "cliente", "clientes")}`, tono: "azul" };
  return { texto: c.movimiento.texto, tono: "gris" };
}
