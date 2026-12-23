import { conPunto, diaLargo, horaConArticulo } from "../agenda/formato";
import { fechaIso, fechaLocal } from "../agenda/tiempo";
import { montoPorMetro, tusOtras, type Casa } from "../crm/casas";
import { visitasQueVienen, type DetalleCasa } from "../crm/casas-detalle";
import { fechaConAnio } from "../crm/casas-historia";
import { nombreParaSaludar } from "../crm/como-saludar";
import { fechaCorta } from "../formato";
import { enLista } from "../panel/ajustes-reglas";
import { MIN_FOTOS_BUENAS } from "../panel/herramientas-patty";
import { cuantosEn, enTramo, nombreMes, type Tramo } from "../panel/periodos";
import { limpiarComentario, sinNombres } from "./informe-comentarios";

// Lo que se le puede contar al dueño de cómo va su casa: cifras, lo que dijeron quienes la vieron, lo que se hizo y lo que sigue.
// Nunca quién es un comprador, cómo encontrarlo ni cuánto ofreció. Lo que el código no puede asegurar (una nota que habla de dinero,
// un nombre que no conoce) no va si ella no lo elige, y nada sale solo: es un texto para WhatsApp que ella edita y manda, o un PDF
// (informe-dueno.tsx). Puro: sirve igual en el servidor y en el navegador.

export interface CifraInforme {
  id: "dias" | "visitas" | "vienen" | "interesados" | "contactos" | "ofertas";
  valor: string;
  /** "Visitas hechas": va debajo de la cifra o detrás ("2 visitas hechas"). */
  etiqueta: string;
  /** "3 desde septiembre", si antes de este periodo hubo más. */
  detalle: string | null;
}

export interface ComentarioInforme {
  id: string;
  texto: string;
  /** Por qué conviene leerlo antes de contarlo; null si se puede contar así. */
  revisar: string | null;
}

export interface InformeDueno {
  casa: { id: string; codigo: string; titulo: string; zona: string | null };
  /** "Del 24 de noviembre al 23 de diciembre de 2026". */
  periodo: string;
  cifras: CifraInforme[];
  comentarios: ComentarioInforme[];
  hecho: string[];
  /** Cómo está de precio por metro contra las otras que se llevan; null si no hay con qué comparar. */
  comparacion: string | null;
  sigue: string[];
  /** Para la corredora, no para el dueño: lo que conviene completar antes de mandarlo. */
  antes: string[];
}

/** Lo que ella deja en el informe, ya con sus cambios. Las cifras no se editan. */
export interface ElegidoInforme {
  comentarios: string[];
  hecho: string[];
  sigue: string[];
  comparacion: boolean;
}

/** Lo que cabe en dos páginas y alguien lee. `letras`: de un comentario; `letrasLinea`: de lo que se hizo y lo que sigue. */
export const TOPES_INFORME = { comentarios: 6, letras: 300, lineas: 6, letrasLinea: 200 };

const DIAS_FRIA = 30;
const DIAS_SIN_OFERTA = 60;
const MIN_VISITAS = 5;
/** Con más visitas por venir se dice solo la próxima. */
const VISITAS_POR_NOMBRAR = 3;

const minuscula = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const cerrada = (c: Casa) => c.estado === "vendida" || c.estado === "alquilada";
const publicadaHoy = (c: Casa) => c.anuncio.situacion === "publicado" || c.anuncio.situacion === "por_vencer";

function recortar(texto: string, letras = TOPES_INFORME.letras): string {
  if (texto.length <= letras) return texto;
  return `${texto.slice(0, letras - 1).replace(/\s+\S*$/u, "").replace(/[\s,;:.]+$/u, "")}…`;
}

function textoPeriodo(t: Tramo, zona: string): string {
  const a = fechaLocal(t.desde, zona);
  const b = fechaLocal(new Date(t.hasta.getTime() - 1), zona);
  const fin = `${b.dia} de ${nombreMes(b.mes)} de ${b.anio}`;
  if (a.anio !== b.anio) return `Del ${a.dia} de ${nombreMes(a.mes)} de ${a.anio} al ${fin}`;
  if (a.mes !== b.mes) return `Del ${a.dia} de ${nombreMes(a.mes)} al ${fin}`;
  return a.dia === b.dia ? fin : `Del ${a.dia} al ${fin}`;
}

interface Contexto {
  casa: Casa;
  /** Lo que cuenta como "en estos días". */
  tramo: Tramo;
  zona: string;
  /** El año de hoy: una fecha de otro año lo dice. */
  anio: number;
  hechas: DetalleCasa["visitas"];
  vienen: DetalleCasa["visitas"];
}
const elDia = (dia: string, x: Contexto) => (dia.startsWith(`${x.anio}-`) ? fechaCorta(dia) : fechaConAnio(dia));

function cifrasDe(d: DetalleCasa, x: Contexto): CifraInforme[] {
  const { casa } = x;
  const fin = cerrada(casa);
  const cifra = (id: CifraInforme["id"], n: number, una: string, varias: string, total = n, desde = casa.enPanel.desde): CifraInforme => {
    const [anio, mes] = desde.split("-").map(Number) as [number, number];
    // Se dice desde cuándo y no "en total": de antes de que la casa entrara al panel no se sabe nada.
    return { id, valor: String(n), etiqueta: n === 1 ? una : varias, detalle: total > n ? `${total} desde ${nombreMes(mes)}${anio === x.anio ? "" : ` de ${anio}`}` : null };
  };
  const lista: CifraInforme[] = [];
  // Cuánto lleva solo se sabe por la fecha del anuncio: la de entrada al panel no es la de cuando el dueño se la dio.
  if (casa.publicada.fuente === "encuentra24" && (fin || publicadaHoy(casa))) {
    const cola = !fin ? "publicada" : casa.estado === "alquilada" ? "hasta alquilarse" : "hasta la venta";
    lista.push(cifra("dias", casa.publicada.dias, `Día ${cola}`, `Días ${cola}`));
  }
  lista.push(cifra("visitas", cuantosEn(x.hechas, x.tramo, (v) => v.inicio), "Visita hecha", "Visitas hechas", x.hechas.length));
  if (!fin) lista.push(cifra("vienen", x.vienen.length, "Visita por venir", "Visitas por venir"), cifra("interesados", casa.interesados.length, "Persona interesada hoy", "Personas interesadas hoy"));
  if (casa.contactos.texto) lista.push(cifra("contactos", cuantosEn(d.llegaron, x.tramo, (l) => l.cuando), "Contacto desde el anuncio", "Contactos desde el anuncio", d.llegaron.length, casa.publicada.desde));
  // En número y nunca en monto: con una o dos, el monto ya dice quién fue.
  if (!fin && (casa.operacion === "venta" || casa.ofertas.length > 0)) lista.push(cifra("ofertas", casa.ofertas.length, "Oferta en conversación", "Ofertas en conversación"));
  // En pausa o ya vendida, un cero no le dice nada.
  return lista.filter((c) => casa.enOferta || c.valor !== "0" || c.id === "visitas");
}

function comentariosDe(x: Contexto, compradores: string[]): ComentarioInforme[] {
  return x.hechas
    .filter((v) => enTramo(v.inicio, x.tramo))
    .flatMap((v) =>
      v.dijeron.flatMap((dicho, n) => {
        const { texto, revisar } = limpiarComentario(dicho.texto, { deQuien: v.cliente, otros: compradores });
        if (!texto) return [];
        // Lo que no escribió al contar esta visita puede ser de otra casa o una nota para ella misma.
        const suelto = dicho.segura
          ? null
          : v.tambienVio.length
            ? `En esos días también vio ${enLista(v.tambienVio)}: puede hablar de ${v.tambienVio.length === 1 ? "esa" : "esas"}.`
            : "Lo anotaste después, no al contar la visita.";
        return [{ id: `${v.id ?? `${v.clienteId}:${v.inicio}`}:${n}`, texto: recortar(texto), revisar: [suelto, revisar].filter(Boolean).join(" ") || null }];
      }),
    );
}

function loQueSeHizo(d: DetalleCasa, x: Contexto): string[] {
  const { casa } = x;
  const lineas: string[] = [];
  if (cerrada(casa)) {
    const seCerro = casa.estado === "alquilada" ? "se alquiló" : "se vendió";
    lineas.push(casa.cierre ? `S${seCerro.slice(1)} el ${elDia(fechaIso(fechaLocal(new Date(casa.cierre.fecha), x.zona)), x)}.` : `Ya ${seCerro}.`);
  }
  if (casa.enOferta) {
    if (publicadaHoy(casa) && casa.publicada.fuente === "encuentra24") lineas.push(`Está publicada en Encuentra24 desde el ${elDia(casa.publicada.desde, x)}.`);
    else if (publicadaHoy(casa) || casa.anuncio.situacion === "solo_enlace") lineas.push("Está publicada en Encuentra24.");
    if (casa.delSitio && casa.estado === "activa") lineas.push("Está en nuestro sitio web.");
    if (casa.fotos >= MIN_FOTOS_BUENAS) lineas.push(`Se muestra con ${casa.fotos} fotos.`);
  }
  // Por el día en que se le mandó: la marca de la propuesta se mueve si después se anota que no le interesó.
  const ofrecidas = new Set(d.movimientos.filter((m) => m.que === "propuesta" && enTramo(m.cuando, x.tramo)).map((m) => m.clienteId)).size;
  if (ofrecidas > 0) lineas.push(`Se la ofrecimos a ${ofrecidas === 1 ? "una persona que busca" : `${ofrecidas} personas que buscan`} algo así.`);
  return lineas;
}

function laComparacion({ casa }: Contexto): string | null {
  const c = casa.porM2.comparacion;
  if (!c || c.raro || !casa.porM2.texto) return null;
  const otras = tusOtras(casa.tipo, c.cuantas);
  const las = otras.startsWith("tus otros") ? "los" : "las";
  const cuales = `${otras.replace("tus", las)} en ${casa.operacion} que tenemos${c.donde ? ` en ${c.donde}` : ""}`;
  const contra = c.pct === 0 ? `, igual que ${cuales}` : `: un ${Math.abs(c.pct)} % ${c.pct > 0 ? "más" : "menos"} que ${cuales}, que andan por ${montoPorMetro(c.mediana, casa.moneda)}`;
  return `Sale a ${casa.porM2.texto}${contra}. Es solo contra ${las} que llevamos nosotros, no un avalúo.`;
}

/** Lo que conviene conversar con el dueño, una sola cosa. Nunca propone una cifra. */
function paraConversar(d: DetalleCasa, x: Contexto): string | null {
  const { casa } = x;
  if (casa.ofertas.length > 0) return null;
  const huboOferta = d.movimientos.some((m) => m.que === "oferta");
  const sinSuerte = casa.operacion === "alquiler" ? "nadie se ha decidido" : "todavía no hay ofertas";
  if (x.hechas.length >= MIN_VISITAS)
    return `${huboOferta ? "Hubo una oferta que no llegó a cerrarse" : `La han visto ${x.hechas.length} veces y ${sinSuerte}`}: le propongo que revisemos juntos el precio.`;
  if (casa.ritmo === "fria") return `En los últimos ${DIAS_FRIA} días nadie la ha visitado: le propongo que revisemos juntos la foto principal, el título y el precio.`;
  const dias = Math.max(casa.publicada.dias, casa.enPanel.dias);
  // "Más de": pudo tenerla desde antes de anotarla en el panel.
  return dias >= DIAS_SIN_OFERTA && !huboOferta ? `Llevamos más de ${Math.floor(dias / 30)} meses ofreciéndola y ${sinSuerte}: le propongo que conversemos del precio.` : null;
}

function loQueSigue(d: DetalleCasa, x: Contexto): string[] {
  const { casa, vienen } = x;
  if (cerrada(casa)) return [];
  const lineas: string[] = [];
  const cuando = vienen.map(({ inicio }) => `${diaLargo(new Date(inicio), x.zona)} a ${horaConArticulo(new Date(inicio), x.zona)}`);
  if (cuando.length > VISITAS_POR_NOMBRAR) lineas.push(conPunto(`Vienen ${cuando.length} visitas; la próxima, ${cuando[0]}`));
  else if (cuando.length > 0) lineas.push(conPunto(`${cuando.length === 1 ? "Viene una visita" : `Vienen ${cuando.length} visitas`}: ${enLista(cuando)}`));
  if (casa.estado === "reservada") {
    const hasta = casa.reserva?.vencida ? null : casa.reserva?.hasta;
    return [...lineas, `Está reservada${hasta ? ` hasta el ${elDia(hasta, x)}` : ""}: falta firmar.`];
  }
  if (!casa.enOferta) return [...lineas, "Por ahora está en pausa: no se la estamos ofreciendo a nadie."];
  const ofertas = casa.ofertas.length;
  if (ofertas > 0) lineas.push(`Estamos conversando ${ofertas === 1 ? "una oferta" : `${ofertas} ofertas`}: le cuento los detalles en persona.`);
  const laVieron = d.interesados.filter((i) => i.visito).length;
  if (laVieron > 0) lineas.push(`Seguimos hablando con ${laVieron === 1 ? "una persona que ya la vio" : `${laVieron} personas que ya la vieron`}.`);
  const conversar = paraConversar(d, x);
  if (conversar) lineas.push(conversar);
  return lineas.length ? lineas : ["Seguimos ofreciéndola y le aviso apenas haya novedades."];
}

function antesDeMandarlo(x: Contexto): string[] {
  const { casa } = x;
  const lineas: string[] = [];
  const sinAnotar = casa.visitas.sinAnotar;
  if (sinAnotar > 0) lineas.push(sinAnotar === 1 ? "Hay una visita sin anotar cómo salió: no se cuenta." : `Hay ${sinAnotar} visitas sin anotar cómo salieron: no se cuentan.`);
  const calladas = x.hechas.filter((v) => enTramo(v.inicio, x.tramo) && v.dijeron.length === 0).length;
  if (calladas > 0) lineas.push(`De ${calladas === 1 ? "una visita" : `${calladas} visitas`} no anotaste qué dijeron.`);
  if (casa.estado === "activa" && casa.anuncio.situacion === "vencido") lineas.push("El anuncio está vencido: renuévalo antes de contarle cómo va.");
  else if (casa.estado === "activa" && !publicadaHoy(casa) && casa.anuncio.situacion !== "solo_enlace") lineas.push("Hoy no tiene anuncio publicado en Encuentra24.");
  if (casa.reserva?.vencida && casa.reserva.hasta) lineas.push(`La reserva venció el ${elDia(casa.reserva.hasta, x)}: ponle la fecha nueva.`);
  if (casa.porM2.comparacion?.raro) lineas.push("El precio o los metros parecen mal escritos: por eso no va la comparación.");
  if (casa.enOferta && casa.falta.length > 0) lineas.push(`Revisa la ficha: ${enLista(casa.falta.map(minuscula))}.`);
  return lineas;
}

/** Los nombres que no pueden salir: todo cliente que tenga que ver con la casa. */
export function compradoresDe(d: DetalleCasa): string[] {
  const nombres = [...[...d.interesados, ...d.tambien, ...d.perdidos, ...d.sirve, ...d.llegaron].map((c) => c.nombre), ...[...d.visitas, ...d.propuestas].map((v) => v.cliente), d.casa.cierre?.cliente, d.casa.reserva?.cliente];
  return [...new Set(nombres.filter((n): n is string => !!n))];
}

/** `periodo`: el tramo de `rangoDe` (lib/panel/periodos.ts). Si la casa entró después, se cuenta desde que entró. */
export function informeDueno(d: DetalleCasa, periodo: Tramo, e: { ahora: Date; zona: string }): InformeDueno {
  const { casa } = d;
  const entro = new Date(casa.created_at);
  const tramo = periodo.hasta <= entro ? { desde: new Date(0), hasta: e.ahora } : { desde: periodo.desde, hasta: periodo.hasta };
  const x: Contexto = {
    casa,
    tramo,
    zona: e.zona,
    anio: fechaLocal(e.ahora, e.zona).anio,
    hechas: d.visitas.filter((v) => v.situacion === "hecha"),
    vienen: visitasQueVienen(d.visitas, e.ahora),
  };
  return {
    casa: { id: casa.id, codigo: casa.codigo, titulo: casa.titulo, zona: casa.zona },
    periodo: textoPeriodo({ desde: entro > tramo.desde ? entro : tramo.desde, hasta: tramo.hasta }, e.zona),
    cifras: cifrasDe(d, x),
    comentarios: comentariosDe(x, compradoresDe(d)),
    hecho: loQueSeHizo(d, x),
    comparacion: laComparacion(x),
    sigue: loQueSigue(d, x),
    antes: antesDeMandarlo(x),
  };
}

/** Lo que va si ella no cambia nada: todo menos los comentarios que conviene leer antes. */
export const elegidoDe = (i: InformeDueno): ElegidoInforme => ({
  comentarios: i.comentarios.filter((c) => !c.revisar).slice(0, TOPES_INFORME.comentarios).map((c) => c.texto),
  hecho: i.hecho,
  sigue: i.sigue,
  comparacion: i.comparacion !== null,
});

const soloLetras = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Lo que llega del navegador para el PDF, otra vez sin compradores: pudo escribir un nombre al corregir. De los comentarios también se
 * van teléfonos y montos; en lo que ella le propone al dueño, el precio del que habla es el de la casa. `quite`: hubo algo que quitar.
 */
export function revisarElegido(v: unknown, compradores: string[]): { elegido: ElegidoInforme; quite: boolean } {
  const e = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  let quite = false;
  const revisar = (lista: unknown, cuantas: number, letras: number, limpiar: (texto: string) => string) =>
    (Array.isArray(lista) ? lista : [])
      .filter((t): t is string => typeof t === "string" && t.trim() !== "")
      .slice(0, cuantas)
      .flatMap((t) => {
        const original = t.slice(0, 4 * letras);
        const limpio = limpiar(original);
        if (soloLetras(limpio) !== soloLetras(original)) quite = true;
        return limpio ? [recortar(limpio, letras)] : [];
      });
  const { comentarios, letras, lineas, letrasLinea } = TOPES_INFORME;
  const suyo = (lista: unknown) => revisar(lista, lineas, letrasLinea, (t) => sinNombres(t, compradores));
  const elegido: ElegidoInforme = {
    comentarios: revisar(e.comentarios, comentarios, letras, (t) => limpiarComentario(t, { deQuien: null, otros: compradores }).texto),
    hecho: suyo(e.hecho),
    sigue: suyo(e.sigue),
    comparacion: e.comparacion === true,
  };
  return { elegido, quite };
}

/** El mensaje para el WhatsApp del dueño. Es un punto de partida: ella lo lee, lo cambia y lo manda. */
export function textoInforme(i: InformeDueno, elegido: ElegidoInforme, dueno: string | null): string {
  const nombre = nombreParaSaludar(dueno);
  const lista = (titulo: string, lineas: string[]) => {
    const conTexto = lineas.map((l) => l.trim()).filter(Boolean);
    return conTexto.length ? [`*${titulo}*\n${conTexto.map((l) => `• ${l}`).join("\n")}`] : [];
  };
  return [
    `${nombre ? `Hola, ${nombre}.` : "Hola."} Le cuento cómo va *${i.casa.titulo.trim()}*.\n${i.periodo}`,
    i.cifras.map((c) => `• ${c.valor} ${minuscula(c.etiqueta)}${c.detalle ? ` (${c.detalle})` : ""}`).join("\n"),
    ...lista("Qué dijeron quienes la vieron", elegido.comentarios),
    ...lista("Lo que hicimos", elegido.hecho),
    ...(elegido.comparacion && i.comparacion ? [`*El precio*\n${i.comparacion}`] : []),
    ...lista("Lo que sigue", elegido.sigue),
    "Cualquier duda, me dice.",
  ].join("\n\n");
}
