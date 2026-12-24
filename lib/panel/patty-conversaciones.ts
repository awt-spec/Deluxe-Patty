import type { FichaParcial } from "../datos/tipos";
import { inicioSinPartir } from "../whatsapp/formato";
import { casaGuardada, esObjeto, esTexto, turnoValido, type CasaGuardada, type TurnoGuardado } from "./almacen";
import type { Herramienta } from "./herramientas-patty";

// Las conversaciones con la asistente que recuerda este navegador, por corredor: la lista de las últimas, los mensajes de
// cada una y la casa a medias. Reglas puras sobre un almacén (localStorage o uno en memoria), para probarlas sin navegador.
//
// Cada cambio lee lo guardado, lo modifica y lo escribe: con dos pestañas abiertas, la última que escribe no borra lo de la
// otra. Lo que hay en memoria solo completa lo que no se pudo guardar.

export const MAX_CONVERSACIONES = 10;
export const MAX_TURNOS = 40;

/** Las herramientas que se abren dentro del chat: las de una casa y las propias de la conversación. */
export type TipoTarjeta = Herramienta | "al-sitio" | "que-hago" | "otra-casa";
const TIPOS_TARJETA: readonly string[] = [
  "fotos",
  "post",
  "historia",
  "ficha",
  "video",
  "mejorar",
  "revisar",
  "duenos",
  "al-sitio",
  "que-hago",
  "otra-casa",
] satisfies TipoTarjeta[];

export type TarjetaTurno = {
  tipo: TipoTarjeta;
  /** Lo que se escribió para abrirla ("hazme un post de Escazú"): de ahí sale la casa. */
  texto: string;
  /** La abrió el código al leer un mensaje: se ofrece «No era eso». */
  porPalabras?: boolean;
  cerrada?: boolean;
};

/** `deshacer`: los ratos que apartó esa respuesta en la agenda y que todavía se pueden quitar con un toque. */
export type TurnoPatty = TurnoGuardado & { id: string; tarjeta?: TarjetaTurno; deshacer?: string[] };
export type Conversacion = { id: string; titulo: string; cuando: string };
/**
 * La casa que se está cargando. `conversacion`: dónde; en otra conversación (o en pausa) lo que se escribe es para la
 * asistente. `fotos`: cuántas se mandaron (los archivos viven solo en la memoria de la página: si hay menos, se perdieron al
 * recargar o están en otra pestaña). `resumen`: cómo quedó, para volver a mostrarla.
 */
export type CasaEnCurso = CasaGuardada<FichaParcial> & { conversacion?: string | null; pausada?: boolean; fotos?: number; resumen?: string[] };

export type AlmacenPatty = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const claves = (corredor: string) => {
  const base = `chat-patty:${corredor}`;
  return {
    lista: `${base}:lista`,
    turnos: (id: string) => `${base}:c:${id}`,
    casa: `${base}:casa`,
    /** Donde vivía la única conversación antes de tener lista. */
    vieja: base,
    /** Lo de esta pestaña (sessionStorage): cuál está a la vista y lo que se está escribiendo. */
    actual: `${base}:actual`,
    texto: `${base}:texto`,
  };
};

/** Un nombre para distinguir mensajes y conversaciones en este navegador; no es un secreto. */
export const nuevoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function leerJson(almacen: AlmacenPatty, clave: string): unknown {
  try {
    return JSON.parse(almacen.getItem(clave) ?? "null");
  } catch {
    // Guardado a medias, editado a mano o sin permiso para leer: se sigue como si no hubiera nada.
    return null;
  }
}

function escribir(almacen: AlmacenPatty, clave: string, valor: unknown): boolean {
  try {
    almacen.setItem(clave, JSON.stringify(valor));
    return true;
  } catch {
    // Sin lugar o sin permiso: quien llama decide qué soltar.
    return false;
  }
}

function quitar(almacen: AlmacenPatty, clave: string) {
  try {
    almacen.removeItem(clave);
  } catch {
    // Si no se puede borrar, la próxima lectura lo vuelve a revisar: no rompe nada.
  }
}

// ---- Leer ----

function tarjetaValida(v: unknown): TarjetaTurno | null {
  if (!esObjeto(v) || !TIPOS_TARJETA.includes(v.tipo as string) || !esTexto(v.texto)) return null;
  return { tipo: v.tipo as TipoTarjeta, texto: v.texto.slice(0, 2000), ...(v.porPalabras === true ? { porPalabras: true } : {}), ...(v.cerrada === true ? { cerrada: true } : {}) };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function turnosValidos(v: unknown): TurnoPatty[] {
  if (!Array.isArray(v)) return [];
  return v
    .flatMap((x) => {
      const t = turnoValido(x);
      if (!t) return [];
      const { tarjeta: cruda, deshacer: ids } = x as { tarjeta?: unknown; deshacer?: unknown };
      const tarjeta = tarjetaValida(cruda);
      const deshacer = Array.isArray(ids) ? ids.filter((i): i is string => esTexto(i) && UUID.test(i)) : [];
      return [{ ...t, id: t.id ?? nuevoId(), ...(tarjeta ? { tarjeta } : {}), ...(deshacer.length ? { deshacer } : {}) }];
    })
    .slice(-MAX_TURNOS);
}

export const leerTurnos = (almacen: AlmacenPatty, corredor: string, id: string): TurnoPatty[] => turnosValidos(leerJson(almacen, claves(corredor).turnos(id)));

/** Lo guardado (quizá por otra pestaña) más lo que solo está en la memoria de esta. */
export const releerTurnos = (almacen: AlmacenPatty, corredor: string, id: string, enMemoria: TurnoPatty[]): TurnoPatty[] =>
  unir(leerTurnos(almacen, corredor, id), enMemoria).slice(-MAX_TURNOS);

export function leerLista(almacen: AlmacenPatty, corredor: string): Conversacion[] {
  const v = leerJson(almacen, claves(corredor).lista);
  if (!Array.isArray(v)) return [];
  return v.flatMap((c) =>
    esObjeto(c) && esTexto(c.id) && esTexto(c.titulo)
      ? [{ id: c.id, titulo: c.titulo.slice(0, 80), cuando: esTexto(c.cuando) && !Number.isNaN(Date.parse(c.cuando)) ? c.cuando : new Date(0).toISOString() }]
      : [],
  );
}

// ---- Título ----

const LARGO_TITULO = 48;
/** «Hola», «Buenos días Patty»: no dicen de qué se habló. */
const esSaludo = (t: string) => /^[\s¡]*(hola|holi|hey|buen[oa]s?(\s+(d[ií]as|tardes|noches))?)([\s,]+\p{L}+)?[\s!.]*$/iu.test(t);

const enUnaLinea = (texto: string) => texto.replace(/\s+/g, " ").trim();

/** Hasta `largo` letras, sin partir una palabra. */
function recortar(linea: string, largo: number): string {
  if (linea.length <= largo) return linea;
  const corte = inicioSinPartir(linea, largo);
  return `${corte.slice(0, Math.max(corte.lastIndexOf(" "), 20)).trimEnd()}…`;
}

function deUnTurno(t: TurnoPatty): string {
  const linea = enUnaLinea(t.texto);
  if (linea) return recortar(linea, LARGO_TITULO);
  const adjuntos = t.adjuntos ?? [];
  if (!adjuntos.length) return "";
  if (adjuntos.every((a) => a.tipo === "imagen")) return adjuntos.length === 1 ? "Una foto" : `${adjuntos.length} fotos`;
  return adjuntos[0]!.nombre.slice(0, LARGO_TITULO);
}

/** Cómo se llama una conversación en la lista: lo primero que se pidió. */
export function tituloDe(turnos: TurnoPatty[]): string {
  const pedidos = turnos.filter((t) => t.autor === "corredor").map(deUnTurno).filter(Boolean);
  return pedidos.find((t) => !esSaludo(t)) ?? pedidos[0] ?? "Conversación";
}

/** Cómo se llama el PDF o la imagen de una respuesta: su título o, si no trae, lo que se preguntó. */
export function tituloDelDocumento(turnos: TurnoPatty[], id: string): string {
  const i = turnos.findIndex((t) => t.id === id);
  const texto = turnos[i]?.texto ?? "";
  // Un «#» es el título de todo; un «##» o «###» solo si va de primero: más adentro es el de una parte.
  const suyo = /^#\s+(.+)/m.exec(texto) ?? /^\s*#{2,3}\s+(.+)/.exec(texto);
  const pregunta = turnos
    .slice(0, Math.max(i, 0))
    .filter((t) => t.autor === "corredor")
    .map((t) => enUnaLinea(t.texto))
    // «Sí, dale» no dice de qué trata: lo de antes sí.
    .findLast((t) => t.split(" ").length > 2 && !esSaludo(t));
  const titulo = suyo ? enUnaLinea(suyo[1]!.replace(/[*_`]/g, "")) : pregunta?.replace(/^¿([^¿?]+)\?$/, "$1");
  return titulo ? recortar(titulo, 70) : "Documento";
}

// ---- Escribir ----

const sinMiniaturas = (turnos: TurnoPatty[]): TurnoPatty[] =>
  turnos.map((t) => (t.adjuntos?.some((a) => a.miniatura) ? { ...t, adjuntos: t.adjuntos.map(({ tipo, nombre }) => ({ tipo, nombre })) } : t));

/**
 * Guarda los mensajes de una conversación. Si no caben, suelta lo que menos se extraña: las miniaturas de las otras
 * conversaciones, las de esta (menos la recién mandada), y al final las conversaciones más viejas.
 */
function guardarTurnos(almacen: AlmacenPatty, corredor: string, id: string, turnos: TurnoPatty[]): boolean {
  const k = claves(corredor);
  const intentar = (t: TurnoPatty[]) => escribir(almacen, k.turnos(id), t);
  if (intentar(turnos)) return true;
  const otras = leerLista(almacen, corredor).filter((c) => c.id !== id).reverse();
  for (const c of otras) {
    escribir(almacen, k.turnos(c.id), sinMiniaturas(leerTurnos(almacen, corredor, c.id)));
    if (intentar(turnos)) return true;
  }
  if (intentar([...sinMiniaturas(turnos.slice(0, -1)), ...turnos.slice(-1)]) || intentar(sinMiniaturas(turnos))) return true;
  for (const c of otras) {
    borrarConversacion(almacen, corredor, c.id);
    if (intentar(turnos) || intentar(sinMiniaturas(turnos))) return true;
  }
  return false;
}

function guardarLista(almacen: AlmacenPatty, corredor: string, lista: Conversacion[]) {
  const k = claves(corredor);
  for (const c of lista.slice(MAX_CONVERSACIONES)) quitar(almacen, k.turnos(c.id));
  escribir(almacen, k.lista, lista.slice(0, MAX_CONVERSACIONES));
}

/** Lo guardado más lo que solo está en memoria (no se pudo guardar, u otra pestaña lo borró), cada uno detrás del que seguía. */
function unir(guardados: TurnoPatty[], enMemoria: TurnoPatty[]): TurnoPatty[] {
  const r = [...guardados];
  let donde = 0;
  for (const t of enMemoria) {
    const esta = r.findIndex((x) => x.id === t.id);
    if (esta >= 0) donde = esta + 1;
    else r.splice(donde++, 0, t);
  }
  return r;
}

/** Suma un mensaje a una conversación (o empieza una, con `id` null) y la pone de primera en la lista. */
export function agregarTurno(almacen: AlmacenPatty, corredor: string, id: string | null, turno: TurnoPatty, enMemoria: TurnoPatty[] = []): { id: string; turnos: TurnoPatty[] } {
  const cual = id ?? nuevoId();
  const turnos = [...unir(leerTurnos(almacen, corredor, cual), enMemoria), turno].slice(-MAX_TURNOS);
  // Sin lugar para los mensajes no se anota en la lista: abriría una conversación vacía.
  if (guardarTurnos(almacen, corredor, cual, turnos)) {
    const lista = leerLista(almacen, corredor);
    const antes = lista.find((c) => c.id === cual);
    const titulo = antes && !esSaludo(antes.titulo) ? antes.titulo : tituloDe(turnos);
    guardarLista(almacen, corredor, [{ id: cual, titulo, cuando: turno.hora ?? new Date().toISOString() }, ...lista.filter((c) => c.id !== cual)]);
  }
  return { id: cual, turnos };
}

/** Cambia un mensaje ya guardado (una tarjeta que se cerró) sin tocar los demás. */
export function cambiarTurno(almacen: AlmacenPatty, corredor: string, id: string, turnoId: string, cambio: Partial<Omit<TurnoPatty, "id">>, enMemoria: TurnoPatty[] = []): TurnoPatty[] {
  const turnos = unir(leerTurnos(almacen, corredor, id), enMemoria).map((t) => (t.id === turnoId ? { ...t, ...cambio } : t));
  guardarTurnos(almacen, corredor, id, turnos);
  return turnos;
}

export type ConversacionBorrada = { conversacion: Conversacion; turnos: TurnoPatty[] };

/** La quita de la lista y devuelve lo que hace falta para deshacerlo; null si ya no estaba. */
export function borrarConversacion(almacen: AlmacenPatty, corredor: string, id: string): ConversacionBorrada | null {
  const lista = leerLista(almacen, corredor);
  const conversacion = lista.find((c) => c.id === id);
  if (!conversacion) return null;
  const turnos = leerTurnos(almacen, corredor, id);
  quitar(almacen, claves(corredor).turnos(id));
  guardarLista(almacen, corredor, lista.filter((c) => c.id !== id));
  return { conversacion, turnos };
}

export function restaurarConversacion(almacen: AlmacenPatty, corredor: string, borrada: ConversacionBorrada) {
  if (!guardarTurnos(almacen, corredor, borrada.conversacion.id, borrada.turnos)) return;
  const lista = [borrada.conversacion, ...leerLista(almacen, corredor).filter((c) => c.id !== borrada.conversacion.id)];
  guardarLista(almacen, corredor, lista.sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando)));
}

/** La única conversación que se guardaba antes pasa a ser la primera de la lista. */
export function pasarLoViejo(almacen: AlmacenPatty, corredor: string) {
  const k = claves(corredor);
  let habia = false;
  try {
    habia = almacen.getItem(k.vieja) !== null;
  } catch {
    // Sin permiso para leer: no hay nada que pasar.
  }
  if (!habia) return;
  const turnos = turnosValidos(leerJson(almacen, k.vieja));
  // Primero se quita la vieja: las dos a la vez podrían no caber.
  quitar(almacen, k.vieja);
  const id = nuevoId();
  if (!turnos.length || !guardarTurnos(almacen, corredor, id, turnos)) return;
  const cuando = turnos.findLast((t) => t.hora)?.hora ?? new Date().toISOString();
  guardarLista(almacen, corredor, [...leerLista(almacen, corredor), { id, titulo: tituloDe(turnos), cuando }]);
}

// ---- Con cuál abre ----

/** Pasado este rato sin escribir, abrir a la asistente empieza en la bienvenida: ahí está lo de hoy. */
export const FRESCA_MS = 8 * 60 * 60 * 1000;

/**
 * La conversación que se ve al abrir: la de esta pestaña o, en una pestaña nueva, la última que se usó; si ya pasó un buen
 * rato, ninguna (la bienvenida ofrece seguirla). `deEstaPestana`: su id, "" si se tocó «Nueva» o null si no hay nada.
 */
export function conCualAbre(lista: Conversacion[], deEstaPestana: string | null, ahora: number): string | null {
  if (deEstaPestana === "") return null;
  const cual = lista.find((c) => c.id === deEstaPestana) ?? lista[0];
  return cual && ahora - Date.parse(cual.cuando) <= FRESCA_MS ? cual.id : null;
}

// ---- Cuándo fue, en la hora de este aparato ----

const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Cuántas medianoches han pasado (redondeado: un día puede tener 23 o 25 horas). */
const diasDesde = (d: Date, ahora: Date) => Math.round((inicioDelDia(ahora) - inicioDelDia(d)) / 86_400_000);

export const horaDe = (iso: string) => new Date(iso).toLocaleTimeString("es-CR", { hour: "numeric", minute: "2-digit" });

/** En la lista de conversaciones: la hora si es de hoy, «ayer», «lunes» esta semana y «12 nov» después. */
export function cuandoFue(iso: string, ahora: Date): string {
  const d = new Date(iso);
  const dias = diasDesde(d, ahora);
  if (dias <= 0) return horaDe(iso);
  if (dias === 1) return "ayer";
  if (dias < 7) return d.toLocaleDateString("es-CR", { weekday: "long" });
  return d.toLocaleDateString("es-CR", { day: "numeric", month: "short", ...(d.getFullYear() === ahora.getFullYear() ? {} : { year: "numeric" }) });
}

/** El separador entre los mensajes de un día y los del siguiente: «Hoy», «Ayer» o «lunes 14 de diciembre». */
export function diaDeMensaje(iso: string, ahora: Date): string {
  const d = new Date(iso);
  const dias = diasDesde(d, ahora);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";
  return d.toLocaleDateString("es-CR", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
}

// ---- La casa a medias ----

export function leerCasa(almacen: AlmacenPatty, corredor: string): CasaEnCurso | null {
  const v = leerJson(almacen, claves(corredor).casa);
  const casa = casaGuardada<FichaParcial>(v);
  if (!casa) return null;
  const { conversacion, pausada, fotos, resumen } = v as Record<string, unknown>;
  return {
    ...casa,
    conversacion: esTexto(conversacion) ? conversacion : null,
    // Sin saber en qué conversación se estaba cargando (versión de antes), espera a que se toque «Seguir».
    pausada: pausada === true || !esTexto(conversacion),
    ...(typeof fotos === "number" && fotos > 0 ? { fotos: Math.min(99, Math.floor(fotos)) } : {}),
    ...(Array.isArray(resumen) ? { resumen: resumen.filter(esTexto).slice(0, 20) } : {}),
  };
}

export function guardarCasa(almacen: AlmacenPatty, corredor: string, casa: CasaEnCurso | null) {
  if (casa) escribir(almacen, claves(corredor).casa, casa);
  else quitar(almacen, claves(corredor).casa);
}

/** Un almacén que solo dura esta visita, para cuando el navegador no deja guardar (modo privado, permisos). */
export function almacenDeRepuesto(): AlmacenPatty {
  const datos = new Map<string, string>();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}
