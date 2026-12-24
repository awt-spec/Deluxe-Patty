import { horaCorta } from "../agenda/formato";
import { diasEntreFechas } from "../agenda/tiempo";
import { direccionDe } from "../anuncios/pantalla";
import type { EstadoCasa } from "../sitio/casa-del-sitio";
import { fechaCorta } from "../formato";
import { haceDias } from "../panel/atencion-reglas";
import type { Bloque } from "../propiedades/datos-casa";
import { montoPorMetro, type Casa } from "./casas";
import { alCerrar, quienes } from "./casas-ciclo";
import type { ClienteDeCasa, Movimiento, VisitaDeCasa } from "./casas-detalle";
import { contraElPrecio, cuandoEs, diasDesde } from "./casas-reglas";
import { nombreParaSaludar } from "./como-saludar";
import { montoClaro, porcentaje } from "./contable";
import type { Moneda } from "./dinero";
import { cerrada, contraLaLista, diaDe, fechaChica, motivoDePausa, nombreEstado, rebajaEnTexto, type Hoy } from "./lista-casas";
import { telefonoBonito, type Etapa } from "./perfil";

// Lo que dice la ficha de una casa: a qué estados puede pasar, sus seis cifras, qué abre el botón de «Qué sigue», cómo se lee cada
// interesado, cada visita y cada renglón de su historia, y con qué texto se manda. Puro: las cifras las arman casas.ts y casas-detalle.ts.

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** La hora no se parte en dos renglones. */
const deUna = (t: string) => t.replace(/ /g, "\u00a0");
/** Una frase con hora adentro: que «9:00 a.» no quede en un renglón y «m.» en el otro. */
export const horaEntera = (t: string): string => t.replace(/\d{1,2}:\d{2} [ap]\. m\./g, deUna);

// ---------- El estado ----------

/** Lo que pasa al tocar un estado: `volver` y `quitar_reserva` se hacen de un toque (con Deshacer); los demás abren su ventana. */
export type AlTocarEstado = "nada" | "vender" | "reservar" | "pausar" | "reactivar" | "quitar_reserva" | "volver";

export interface EstadoPosible {
  estado: EstadoCasa;
  nombre: string;
  detalle: string;
  actual: boolean;
  hace: AlTocarEstado;
}

/** El menú de estado. En una cerrada no se ofrece Reservada ni Pausada: primero se vuelve a ofrecer. */
export function estadosDeLaCasa(c: Pick<Casa, "estado" | "operacion" | "cierre" | "cerroOtro" | "reserva" | "pausa">): EstadoPosible[] {
  const e = (estado: EstadoCasa, hace: AlTocarEstado, detalle: string): EstadoPosible => ({ estado, nombre: nombreEstado(estado), detalle, actual: c.estado === estado, hace });
  const final = alCerrar(c.operacion);
  if (cerrada(c)) {
    const falta = !c.cierre && !c.cerroOtro;
    const comoFue = c.cerroOtro ? "La cerró otro corredor" : c.cierre ? `Con ${c.cierre.cliente}` : "Falta anotar a quién y en cuánto";
    return [e("activa", "reactivar", "Volver a ofrecerla"), { ...e(c.estado, falta ? "vender" : "nada", comoFue), actual: true }];
  }
  const vender = e(final, "vender", "Dices a quién y en cuánto");
  if (c.estado === "reservada") {
    const quien = c.reserva?.anotada && c.reserva.cliente ? `De ${c.reserva.cliente}: cambiar quién o hasta cuándo` : "Anotar quién y hasta cuándo";
    return [e("activa", "quitar_reserva", "Se cayó la reserva"), e("reservada", "reservar", quien), vender, e("inactiva", "pausar", "Deja de ofrecerse un tiempo")];
  }
  if (c.estado === "inactiva") {
    const motivo = c.pausa?.motivo ? `${c.pausa.motivo}: cambiar el motivo` : "Anotar por qué";
    return [e("activa", "volver", "Vuelve a ofrecerse"), e("reservada", "reservar", "Dices quién y hasta cuándo"), vender, e("inactiva", "pausar", motivo)];
  }
  return [e("activa", "nada", "Se está ofreciendo"), e("reservada", "reservar", "Dices quién y hasta cuándo"), vender, e("inactiva", "pausar", "Deja de ofrecerse un tiempo")];
}

// ---------- Las cifras ----------

export interface CifraDeCasa {
  id: "dias" | "metro" | "interesados" | "visitas" | "oferta" | "anuncio" | "final" | "comision" | "lista";
  etiqueta: string;
  valor: string;
  nota: string | null;
  tono?: "ambar" | "rojo";
  /** La parte de la ficha que la explica. */
  ancla: string;
}

/** "hoy, 3:00 p. m." · "mañana, 10:00 a. m." · "28 dic, 10:00 a. m.". */
export function cuandoCorta(iso: string, x: Hoy): string {
  const { dias } = cuandoEs({ inicio: iso }, x);
  const hora = deUna(horaCorta(new Date(iso), x.zona));
  const dia = dias === 0 ? "hoy" : dias === 1 ? "mañana" : dias === -1 ? "ayer" : deUna(fechaChica(diaDe(iso, x.zona), x.hoy));
  return `${dia}, ${hora}`;
}

function cifraDias(c: Casa, x: Hoy): CifraDeCasa {
  if (c.estado === "inactiva" && c.pausa?.desde)
    return { id: "dias", etiqueta: "Días en pausa", valor: String(Math.max(0, diasEntreFechas(c.pausa.desde, x.hoy))), nota: motivoDePausa(c), ancla: "historia" };
  // Pausada sin decir desde cuándo: no se sabe cuántos días estuvo en venta.
  if (c.estado === "inactiva") return { id: "dias", etiqueta: "Días en el panel", valor: String(c.enPanel.dias), nota: `Desde el ${fechaCorta(c.enPanel.desde)}`, ancla: "historia" };
  return {
    id: "dias",
    etiqueta: c.operacion === "alquiler" ? "Días en alquiler" : "Días en venta",
    valor: String(c.publicada.dias),
    nota: c.publicada.texto,
    ancla: "historia",
  };
}

function cifraMetro({ porM2, precio, moneda }: Casa): CifraDeCasa {
  const etiqueta = porM2.base === "terreno" ? "Por m² de terreno" : "Precio por m²";
  if (porM2.valor === null) return { id: "metro", etiqueta, valor: "—", nota: porM2.nota, ancla: precio === null ? "datos-precio" : "datos-medidas" };
  // La tarjeta es angosta: la frase entera va en «Contra tus otras casas».
  return { id: "metro", etiqueta, valor: montoPorMetro(porM2.valor, moneda), nota: porM2.nota.replace(/: revisa el precio o los metros$/, ": revísalo"), ...(porM2.comparacion?.raro ? { tono: "ambar" as const } : {}), ancla: "comparacion" };
}

function cifraInteresados(c: Casa): CifraDeCasa {
  const n = c.interesados.length;
  const leSirve = c.enOferta ? (c.sirve.sinProponer ?? 0) : 0;
  return {
    id: "interesados",
    etiqueta: "Interesados",
    valor: String(n),
    nota: n ? quienes(c.interesados.map((i) => i.nombre)) : leSirve ? `Le puede servir a ${plural(leSirve, "cliente", "clientes")}` : "Nadie todavía",
    ancla: !n && leSirve ? "sirve" : "interesados",
  };
}

function cifraVisitas(c: Casa, x: Hoy): CifraDeCasa {
  const { hechas, sinAnotar, proxima, vienen, ultima } = c.visitas;
  const base = { id: "visitas", etiqueta: "Visitas hechas", valor: String(hechas), ancla: "visitas" } as const;
  if (sinAnotar) return { ...base, nota: `Falta anotar ${sinAnotar === 1 ? "una" : sinAnotar}`, tono: "ambar" };
  if (proxima) return { ...base, nota: `Viene ${cuandoCorta(proxima.inicio, x)}${vienen > 1 ? ` y ${vienen - 1} más` : ""}` };
  if (ultima) return { ...base, nota: `La última, ${haceDias(diasDesde(ultima.inicio, x))}` };
  return { ...base, nota: c.visitas.texto === "Sin visitas" ? "Ninguna todavía" : c.visitas.texto };
}

function cifraOferta(c: Casa): CifraDeCasa {
  const [mejor, otra] = c.mejoresOfertas;
  const base = { id: "oferta", etiqueta: "Mejor oferta", ancla: "interesados" } as const;
  if (!mejor) return { ...base, valor: "—", nota: "Sin ofertas todavía" };
  const contra = contraLaLista(mejor.pctDelPrecio);
  // Dólares y colones nunca se suman ni se comparan: la mejor en la otra moneda va aparte.
  const aparte = otra ? `Otra de ${montoClaro(otra.monto, otra.moneda)}` : null;
  return { ...base, valor: montoClaro(mejor.monto, mejor.moneda), nota: [contra, mejor.cliente, aparte].filter(Boolean).join(" · ") };
}

const enDias = (n: number) => (n === 0 ? "Hoy" : n === 1 ? "Mañana" : `${n} días`);
function cifraAnuncio(c: Casa): CifraDeCasa {
  const { situacion, faltan } = c.anuncio;
  const contactos = c.contactos.total ? `${plural(c.contactos.total, "persona escribió", "personas escribieron")} desde ahí` : "Nadie ha escrito desde ahí";
  const base = { id: "anuncio", etiqueta: "Anuncio", ancla: "anuncio" } as const;
  switch (situacion) {
    case "publicado":
    case "por_vencer":
      if (faltan === null) return { ...base, valor: "Publicado", nota: contactos };
      return { ...base, etiqueta: "El anuncio vence en", valor: enDias(faltan), nota: contactos, ...(situacion === "por_vencer" ? { tono: "ambar" as const } : {}) };
    case "vencido":
      return { ...base, valor: "Vencido", nota: faltan === null ? contactos : `Venció ${haceDias(-faltan)}`, tono: "rojo" };
    case "pausado":
      return { ...base, valor: "Pausado", nota: contactos };
    case "preparado":
      return { ...base, valor: "Por publicar", nota: "Está escrito, falta publicarlo" };
    case "solo_enlace":
      return { ...base, valor: "Publicado", nota: "Sin fecha anotada" };
    case "ninguno":
      return { ...base, valor: "No tiene", nota: "Todavía no está en Encuentra24" };
  }
}

/**
 * Las cifras de arriba, cada una con la parte que la explica: seis de una casa en oferta o pausada, cuatro de una cerrada. Nunca suman
 * monedas ni hablan del valor de la casa: la comparación por metro es solo contra las otras de la corredora.
 */
export function cifrasDeLaCasa(c: Casa, x: Hoy): CifraDeCasa[] {
  if (!cerrada(c)) return [cifraDias(c, x), cifraMetro(c), cifraInteresados(c), cifraVisitas(c, x), cifraOferta(c), cifraAnuncio(c)];
  const visitas: CifraDeCasa = { ...cifraVisitas(c, x), nota: c.visitas.sinAnotar ? `Falta anotar ${c.visitas.sinAnotar === 1 ? "una" : c.visitas.sinAnotar}` : null };
  const alquiler = c.operacion === "alquiler";
  if (!c.cierre) {
    const querian = c.interesados.length + c.perdidos.length;
    return [
      { id: "lista", etiqueta: alquiler ? "Renta de lista" : "Precio de lista", valor: c.precio === null ? "—" : montoClaro(c.precio, c.moneda), nota: c.precio === null ? "No tenía precio" : null, ancla: "datos-precio" },
      { id: "dias", etiqueta: "Días en el panel", valor: String(c.enPanel.dias), nota: `Desde el ${fechaCorta(c.enPanel.desde)}`, ancla: "historia" },
      visitas,
      { id: "interesados", etiqueta: "La querían", valor: String(querian), nota: null, ancla: querian ? "interesados" : "cierre" },
    ];
  }
  const { precio, moneda, comision, dias, fecha, rebaja } = c.cierre;
  const contra = rebajaEnTexto(rebaja);
  return [
    {
      id: "final",
      etiqueta: alquiler ? "Renta acordada" : "Precio final",
      valor: precio === null ? "Sin anotar" : montoClaro(precio, moneda),
      nota: contra === null ? null : contra === "el de lista" ? "Lo que pedía" : `${contra} que el de lista`,
      ancla: "cierre",
    },
    {
      id: "comision",
      etiqueta: "Tu comisión",
      valor: comision === null ? "Sin anotar" : montoClaro(comision, moneda),
      // En un alquiler se cobra sobre la renta de un mes: un porcentaje ahí confunde.
      nota: comision === null || !precio || alquiler ? null : `${porcentaje((comision / precio) * 100)} del precio final`,
      ancla: "cierre",
    },
    // Se cuentan desde que entró o desde que se publicó, lo primero que pasó. Si salió al anuncio después, se dicen también esos: son los
    // que llevaba «en venta» y los que lleva el informe para el dueño.
    {
      id: "dias",
      etiqueta: "Días que tardó",
      valor: String(dias),
      nota: `Del ${fechaChica([c.enPanel.desde, c.publicada.desde].sort()[0], x.hoy)} al ${fechaChica(diaDe(fecha, x.zona), x.hoy)}${c.publicada.dias < dias ? ` · ${c.publicada.dias} en Encuentra24` : ""}`,
      ancla: "historia",
    },
    visitas,
  ];
}

/**
 * El enlace que se le puede pasar a un cliente: el de su anuncio mientras se ve. Uno vencido o pausado ya no está, y la portada de
 * Encuentra24 no es el de esta casa.
 */
export const enlaceDelAnuncio = (c: Pick<Casa, "anuncio" | "url_e24">): string | null =>
  ["publicado", "por_vencer", "solo_enlace"].includes(c.anuncio.situacion) ? (direccionDe(c.anuncio) ?? direccionDe({ url: c.url_e24 })) : null;

// ---------- Qué sigue ----------

/** Lo que hace el botón de «Qué sigue», sin salir de la ficha cuando se puede. */
export type AccionDeSigue =
  | { que: "como_te_fue"; visita: string }
  | { que: "ventana"; ventana: "vender" | "reservar" | "reactivar" | "informe" | "anunciar" }
  | { que: "mandar" }
  | { que: "parte"; ancla: string }
  | { que: "ir"; href: string };

export function accionDeSigue(c: Pick<Casa, "id" | "sigue" | "falta">): AccionDeSigue | null {
  const s = c.sigue;
  if (!s) return null;
  if (s.tipo === "resultado" && s.visitaId) return { que: "como_te_fue", visita: s.visitaId };
  switch (s.hacer) {
    case "proponer":
      return { que: "mandar" };
    case "fotos":
      return { que: "parte", ancla: "fotos" };
    case "datos":
      return { que: "parte", ancla: `datos-${bloqueQueFalta(c.falta) ?? "precio"}` };
    case undefined: {
      const [ruta, ancla] = s.href.split("#");
      return ruta === `/panel/propiedades/${c.id}` && ancla ? { que: "parte", ancla } : { que: "ir", href: s.href };
    }
    default:
      return { que: "ventana", ventana: s.hacer };
  }
}

/**
 * El renglón de apoyo de «Qué sigue»: solo lo que agrega a la frase de arriba. El monto, el nombre o el consejo que ya dijo ella no se
 * repiten. null si no queda nada que agregar.
 */
export function apoyoDeSigue(c: Pick<Casa, "sigue" | "comoVa" | "ofertas" | "precio" | "moneda">): string | null {
  // Qué va primero lo dice la frase de arriba.
  const texto = c.comoVa?.texto.replace(/: eso primero$/, "") ?? null;
  switch (c.sigue?.tipo) {
    case "oferta": {
      const [o, ...mas] = c.ofertas;
      if (!o || mas.length) return texto;
      const contra = o.moneda === c.moneda ? contraElPrecio(o.monto, c.precio) : null;
      return contra && `Es ${contra}`;
    }
    case "cierre":
      return "Hasta entonces no cuenta en tus resultados";
    case "reserva":
      return null;
    default: {
      const consejo = c.sigue?.texto.match(/: .+$/)?.[0];
      return consejo && texto?.endsWith(consejo) ? texto.slice(0, -consejo.length) : texto;
    }
  }
}

/** Dónde se arregla lo que falta: el bloque de datos, las fotos o ninguno (lo del sitio web se hace allá). */
export function dondeSeArregla(falta: string): Bloque | "fotos" | null {
  if (/foto/i.test(falta)) return "fotos";
  if (/precio|zona/i.test(falta)) return "precio";
  if (/cuartos|baños|metros|terreno/i.test(falta)) return "medidas";
  if (/descripci/i.test(falta)) return "descripcion";
  return null;
}
const bloqueQueFalta = (falta: string[]): Bloque | null => falta.map(dondeSeArregla).find((b): b is Bloque => b !== null && b !== "fotos") ?? null;

// ---------- Interesados ----------

export interface FilaDeInteresado {
  id: string;
  nombre: string;
  telefono: string;
  /** null si el nombre ya es el teléfono. */
  bajoElNombre: string | null;
  etapa: Etapa;
  chat: string | null;
  quieto: number;
  ultimoContacto: string;
  visito: { texto: string; detalle: string | null; viene: boolean; orden: string } | null;
  oferta: { monto: string; contra: string | null; valor: number; moneda: Moneda } | null;
  sigue: { texto: string; urgente: boolean } | null;
  motivo: string | null;
}

/** Si la visitó. La que ya pasó y no se anotó no es un «No»: todavía no se sabe cómo salió. */
function siLaVisito(c: ClienteDeCasa, x: Hoy, visitas: readonly VisitaDeCasa[]): FilaDeInteresado["visito"] {
  const elDia = (iso: string) => deUna(fechaChica(diaDe(iso, x.zona), x.hoy));
  if (c.proxima) {
    const { dias } = cuandoEs({ inicio: c.proxima }, x);
    const dia = dias > 1 ? `el ${elDia(c.proxima)}` : dias === 1 ? "mañana" : "hoy";
    return { texto: `Viene ${dia}`, detalle: deUna(horaCorta(new Date(c.proxima), x.zona)), viene: true, orden: c.proxima };
  }
  const ultima = visitas.find((v) => v.clienteId === c.id && ["hecha", "sin_anotar", "no_llego"].includes(v.situacion));
  const paso = (v: VisitaDeCasa, texto: string) => {
    const dias = diasDesde(v.inicio, x);
    return { texto, detalle: `Visita ${dias === 0 ? "de hoy" : dias === 1 ? "de ayer" : `del ${elDia(v.inicio)}`}`, viene: false, orden: v.inicio };
  };
  if (ultima?.situacion === "sin_anotar") return paso(ultima, "Falta anotar");
  if (c.visito) return { texto: `La vio ${haceDias(diasDesde(c.visito, x))}`, detalle: null, viene: false, orden: c.visito };
  return ultima ? paso(ultima, "No llegó") : null;
}

/** `visitas`: las de la casa, de la más nueva a la más vieja (`DetalleCasa.visitas`). */
export function filaDeInteresado(c: ClienteDeCasa, x: Hoy, visitas: readonly VisitaDeCasa[]): FilaDeInteresado {
  const telefono = telefonoBonito(c.telefono);
  // Por días del calendario: lo de ayer en la tarde no es «hoy» aunque no hayan pasado 24 horas.
  const quieto = Math.max(0, diasDesde(c.ultimoMovimiento, x));
  return {
    id: c.id,
    nombre: c.nombre,
    telefono: c.telefono,
    bajoElNombre: c.otra ? `Hoy le interesa ${c.otra.titulo}` : c.nombre === telefono ? null : telefono,
    etapa: c.etapa,
    chat: c.chat,
    quieto,
    ultimoContacto: mayuscula(haceDias(quieto)),
    visito: siLaVisito(c, x, visitas),
    oferta: c.oferta ? { monto: montoClaro(c.oferta.monto, c.oferta.moneda), contra: contraLaLista(c.oferta.pctDelPrecio), valor: c.oferta.monto, moneda: c.oferta.moneda } : null,
    sigue: c.paso ? { texto: horaEntera(c.paso.texto), urgente: c.paso.urgente } : null,
    motivo: c.motivo,
  };
}

// ---------- Visitas ----------

export const SITUACION_VISITA = {
  por_venir: { nombre: "Por venir", tono: "morado" },
  sin_anotar: { nombre: "Falta anotar", tono: "ambar" },
  hecha: { nombre: "Hecha", tono: "verde" },
  no_llego: { nombre: "No llegó", tono: "rojo" },
  cancelada: { nombre: "Cancelada", tono: "gris" },
} as const satisfies Record<VisitaDeCasa["situacion"], { nombre: string; tono: string }>;

/** "Hoy, 3:00 p. m." · "Lunes 28 de diciembre, 10:00 a. m.". */
export function cuandoDeVisita(iso: string, x: Hoy): string {
  const { dias, texto } = cuandoEs({ inicio: iso }, x);
  const hora = deUna(texto.slice(texto.lastIndexOf(",") + 2));
  if (dias === -1) return `Ayer, ${hora}`;
  return `${mayuscula(texto.slice(0, texto.lastIndexOf(",")).replace(/^el /, ""))}, ${hora}`;
}

/**
 * Lo que dijo quien la visitó. Lo anotado en los días siguientes, si en esos días vio otras casas, puede hablar de ellas: se dice.
 */
export function loQueDijo(v: Pick<VisitaDeCasa, "dijeron" | "tambienVio">): { textos: { texto: string; clave: string }[]; aviso: string | null } {
  const textos = v.dijeron.map((d) => ({ texto: d.texto, clave: `${d.cuando}${d.texto}` }));
  const dudoso = v.dijeron.some((d) => !d.segura) && v.tambienVio.length > 0;
  return { textos, aviso: dudoso ? `Vio también ${quienes(v.tambienVio)}: puede hablar de otra.` : null };
}

// ---------- Historia ----------

export interface RenglonDeHistoria {
  clave: string;
  que: Movimiento["que"];
  texto: string;
  cuando: string;
  clienteId: string | null;
}

export const historiaDeLaCasa = (movimientos: Movimiento[], x: Hoy): RenglonDeHistoria[] =>
  movimientos.map((m, i) => ({
    clave: `${i}-${m.que}`,
    que: m.que,
    texto: m.texto,
    cuando: mayuscula(m.soloDia ? (m.cuando === x.hoy ? "hoy" : deUna(fechaChica(m.cuando, x.hoy))) : cuandoCorta(m.cuando, x)),
    clienteId: m.clienteId,
  }));

// ---------- Mandársela a un cliente ----------

/** WhatsApp no acepta un pie de documento más largo. */
export const TOPE_PIE = 1024;

/** Lo que acompaña a la ficha en PDF, que ya trae las fotos y los datos. */
export function textoConFicha(cliente: string | null, titulo: string, yo: string, yaHablan: boolean): string {
  const nombre = nombreParaSaludar(cliente);
  const quien = nombreParaSaludar(yo);
  const hola = `Hola${nombre ? ` ${nombre}` : ""}`;
  return `${yaHablan || !quien ? `${hola}, te` : `${hola}, te escribe ${quien}. Te`} paso la ficha de «${titulo.trim()}», con sus fotos y sus datos. ¿Coordinamos una visita?`;
}

/** El mensaje de siempre (`mensajePropuesta`) con la dirección donde se ve la casa, que ya trae las fotos. */
export function mensajeConEnlace(mensaje: string, enlace: string): string {
  const pregunta = mensaje.lastIndexOf("\n\n");
  return `${pregunta === -1 ? mensaje : mensaje.slice(0, pregunta)}\n\nAquí la puedes ver completa: ${enlace}\n\n¿Coordinamos una visita?`;
}
