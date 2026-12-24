import { coincide, paraBuscar } from "./formato-panel";

// Buscador general del panel (Ctrl/⌘+K, la lupa del teléfono): clientes, casas, visitas, dueños, pantallas y acciones en un
// solo lugar. Puro: el servidor arma la lista una vez al abrirlo (app/panel/buscador-acciones.ts, con la sesión del
// corredor) y aquí se busca en el navegador, sin un pedido por letra.

export type TipoHallazgo = "accion" | "cliente" | "casa" | "visita" | "dueno" | "pantalla";

export interface Entrada {
  tipo: TipoHallazgo;
  id: string;
  titulo: string;
  detalle?: string;
  href: string;
  /** Todo por lo que se puede encontrar, ya sin tildes ni mayúsculas (`paraBuscar`). */
  texto: string;
}

export interface GrupoHallazgos {
  tipo: TipoHallazgo;
  nombre: string;
  entradas: Entrada[];
  /** Cuántas coinciden en total, si no se muestran todas. */
  total: number;
}

const NOMBRE_TIPO: Record<TipoHallazgo, string> = {
  accion: "Hacer",
  cliente: "Clientes",
  casa: "Mis casas",
  visita: "Visitas",
  dueno: "Dueños directos",
  pantalla: "Ir a",
};

/** A igual coincidencia, qué se muestra primero. */
const ORDEN_TIPO: TipoHallazgo[] = ["cliente", "casa", "visita", "accion", "pantalla", "dueno"];

const entrada = (tipo: TipoHallazgo, titulo: string, href: string, detalle: string, otras = ""): Entrada => ({
  tipo,
  id: href,
  titulo,
  detalle,
  href,
  texto: paraBuscar(`${titulo} ${detalle} ${otras}`),
});

/** Lo que se crea o se hace desde cualquier pantalla ("+ Nuevo" usa la misma lista). */
export const ACCIONES: Entrada[] = [
  entrada("accion", "Agregar un cliente", "/panel/clientes/nuevo", "Alguien que no llegó por WhatsApp", "nuevo crear contacto comprador"),
  entrada("accion", "Agregar una casa", "/panel/propiedades/nueva", "Contándosela a la asistente o llenando la ficha", "nueva crear propiedad subir apartamento lote"),
  entrada("accion", "Agendar una visita", "/panel/agenda/nueva", "Con un cliente y una casa", "nueva cita crear mostrar"),
  entrada("accion", "Apartar tiempo", "/panel/agenda/bloquear", "Para que no te agenden visitas encima", "bloquear vacaciones compromiso no puedo libre"),
];

/**
 * Las pantallas, con el nombre que llevan al abrirlas y las otras palabras con que la gente las busca (también cómo se llamaban antes).
 * Primero las del menú y después las que viven dentro de otra: así salen al abrir el buscador, antes de escribir.
 */
export function pantallas(asistente: string): Entrada[] {
  return [
    entrada("pantalla", "Inicio", "/panel", "Cómo va tu día", "resumen hoy tablero principal"),
    entrada("pantalla", "Chats", "/panel/conversaciones", "Tus conversaciones de WhatsApp", "mensajes conversaciones whatsapp escribir"),
    entrada("pantalla", "Revisar", "/panel/revisar", "Respuestas por aprobar y clientes que quieren hablar contigo", "lo que te espera pendientes borradores aprobar"),
    entrada("pantalla", "Agenda", "/panel/agenda", "Tus visitas por día, semana o mes", "calendario citas"),
    entrada("pantalla", "Clientes", "/panel/clientes", "Todos tus clientes y en qué van", "contactos crm embudo compradores"),
    entrada("pantalla", "Mis casas", "/panel/propiedades", "Tus propiedades", "inventario propiedades apartamentos lotes"),
    entrada("pantalla", "Dueños directos", "/panel/duenos", "Casas que venden sus dueños", "captacion captar encuentra24 leads"),
    entrada("pantalla", "Anuncios", "/panel/anuncios", "Tus anuncios de Encuentra24", "publicar publicacion vencimiento renovar"),
    entrada("pantalla", "Redes sociales", "/panel/redes", "Posts, pautas y estrategia", "instagram facebook post reel pauta publicidad marketing"),
    entrada("pantalla", "Resultados", "/panel/negocio", "Lo ganado, de dónde vienen y por qué se pierden", "como va el negocio reportes comisiones ventas cifras estadisticas trimestre"),
    entrada("pantalla", `Chat con ${asistente}`, "/panel/patty", "Pregúntale lo que sea", "asistente ia ayuda patty"),
    entrada("pantalla", "Cerebro de IA", "/panel/cerebro", `Lo que sabe ${asistente}: enséñale y contesta sus preguntas`, "conocimiento dudas ensenar aprender"),
    entrada("pantalla", "Probarla", "/panel/probar", `Escríbele a ${asistente} como si fueras un cliente`, "probar la asistente prueba simulador ensayo"),
    entrada("pantalla", "Ajustes", "/panel/ajustes", "Cómo contesta, tu plan del día y Google", "configuracion tono gmail correo cuenta comision"),
    entrada("pantalla", "Llamar uno por uno", "/panel/clientes/llamadas", "Tus llamadas de hoy, una tras otra", "llamadas telefono recordatorios pendientes"),
    entrada("pantalla", "Casas para tus clientes", "/panel/revisar?ver=casas", "Casas nuevas que le sirven a alguien", "proponer propuestas match sugerencias"),
    entrada("pantalla", "Mi horario", "/panel/agenda/horario", "Qué días y a qué horas recibes visitas", "horario de visitas disponibilidad manana tarde"),
    entrada("pantalla", "Mi calendario", "/panel/agenda/calendario", "Tus visitas en el calendario de tu teléfono", "en mi calendario ver la agenda en tu telefono ics iphone android google calendar conectar"),
    entrada("pantalla", "Corredores conocidos", "/panel/duenos/corredores", "Los que no son dueños", "bloqueados colegas"),
    entrada("pantalla", "La extensión de Chrome", "/panel/duenos/extension", "Instalarla o actualizarla", "buscador navegador instalar"),
    entrada("pantalla", "Contestar sola", "/panel/empezar/sola", `Si ${asistente} contesta sin que tú apruebes`, "automatica automatico respuestas piloto aprobar"),
    entrada("pantalla", "Puesta en marcha", "/panel/empezar", "Lo que falta para dejarla lista", "configurar empezar pasos"),
  ];
}

// ---- Lo último que se abrió: sale al abrir el buscador, antes de escribir. En el navegador se guardan las direcciones, nunca los nombres.

const FICHA = /^\/panel\/(clientes|propiedades|agenda\/visita)\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_FICHAS = 8;
export const FICHAS_A_LA_VISTA = 4;

export const fichasGuardadas = (v: unknown): string[] | null => (Array.isArray(v) && v.length <= MAX_FICHAS && v.every((x) => typeof x === "string" && FICHA.test(x)) ? v : null);
/** Con la que se acaba de abrir de primera. Las listas y los formularios no cuentan. */
export const sumarFicha = (antes: string[], ruta: string): string[] => (FICHA.test(ruta) ? [ruta, ...antes.filter((r) => r !== ruta)].slice(0, MAX_FICHAS) : antes);
/** Como salen en el buscador, sin la que se está viendo ni las que ya no están. */
export function ultimasFichas(fichas: string[], indice: Entrada[], aqui: string): Entrada[] {
  const de = new Map(indice.map((e) => [e.href, e]));
  return fichas.flatMap((r) => (r === aqui ? [] : (de.get(r) ?? []))).slice(0, FICHAS_A_LA_VISTA);
}

/** Qué tan bien coincide: 0 empieza igual, 1 empieza una palabra, 2 está en el título, 3 está en lo demás. */
function cercania(e: Entrada, q: string): number {
  const t = paraBuscar(e.titulo);
  if (t.startsWith(q)) return 0;
  if (t.split(/[\s·,.()-]+/).some((p) => p.startsWith(q))) return 1;
  return t.includes(q) ? 2 : 3;
}

/**
 * Busca y agrupa por tipo. El grupo con la mejor coincidencia va primero; dentro de cada uno, la más cercana y luego el
 * orden en que venían (lo más reciente arriba). Los dueños directos casi siempre llevan la zona en el título ("Vendo casa en
 * Escazú"): que coincida ahí no los pone antes que los clientes y las casas propias de esa zona.
 */
export function buscarEnPanel(entradas: Entrada[], busqueda: string, porGrupo = 6): GrupoHallazgos[] {
  const q = paraBuscar(busqueda);
  if (!q) return [];
  const grupos = new Map<TipoHallazgo, { e: Entrada; c: number; i: number }[]>();
  entradas.forEach((e, i) => {
    if (!coincide(e.texto, q)) return;
    const lista = grupos.get(e.tipo) ?? [];
    lista.push({ e, c: cercania(e, q), i });
    grupos.set(e.tipo, lista);
  });
  return [...grupos]
    .map(([tipo, lista]) => {
      lista.sort((a, b) => a.c - b.c || a.i - b.i);
      return { tipo, mejor: tipo === "dueno" ? 3 : lista[0]!.c, lista };
    })
    .sort((a, b) => a.mejor - b.mejor || ORDEN_TIPO.indexOf(a.tipo) - ORDEN_TIPO.indexOf(b.tipo))
    .map(({ tipo, lista }) => ({ tipo, nombre: NOMBRE_TIPO[tipo], total: lista.length, entradas: lista.slice(0, porGrupo).map((x) => x.e) }));
}
