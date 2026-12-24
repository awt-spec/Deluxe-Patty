import type { Cerebro, Clasificacion, DecisionAgenda, Respuesta } from "./cerebro";
import { causaFallaIA, type CausaFallaIA } from "./falla-ia";
import type { Consumo } from "./costo";
import type { Intencion } from "../datos/tipos";
import { pantallaDe } from "../panel/patty-pantalla";

// La demo (corredor inactivo, datos ficticios) usa la IA de verdad cuando está disponible y dentro de los topes de la
// plataforma. Si la IA falla (llave, saldo, red), la demo no se rompe: Patty y "Probar la asistente"
// contestan con una respuesta de muestra armada por el código, marcada como tal, sin cifras inventadas (solo lo que
// ya está en los datos de la demo) y sin gastar. Lo que falló se avisa igual (`alFallar`), para que soporte lo vea.

export const MARCA_MUESTRA = "(Respuesta de muestra: en la demostración la IA no está disponible ahora mismo.)";

const SIN_CONSUMO: Consumo = { tokensEntrada: 0, tokensSalida: 0, costoUsd: 0 };

/** Pantallas del panel que la muestra sabe señalar, por la palabra que las nombra. */
const PANTALLAS: [RegExp, string][] = [
  [/horario/i, "/panel/agenda/horario"],
  [/apart|bloque|vacacion/i, "/panel/agenda/bloquear"],
  [/agenda|visita|cita/i, "/panel/agenda"],
  [/anuncio|encuentra24/i, "/panel/anuncios"],
  [/due[ñn]o/i, "/panel/duenos"],
  [/client|crm|prospect/i, "/panel/clientes"],
  [/casa|propiedad|ficha/i, "/panel/propiedades"],
  [/revis|pendiente|respuesta|chat|mensaje/i, "/panel/conversaciones"],
  [/gan(é|o|ado|ancia)|resultado|comisi[oó]n/i, "/panel/negocio"],
  [/ajuste|nombre|tono|configur/i, "/panel/ajustes"],
];

/** El título de la parte siguiente del contexto ("Visitas de los próximos 7 días:"): el plan usa *negrita* o viñetas, nunca eso. */
const OTRA_PARTE = /\n\n(?![*•_-])[^\n]*:\n/;

function seccion(contexto: string, titulo: RegExp): string | null {
  const m = titulo.exec(contexto);
  if (!m) return null;
  const resto = contexto.slice(m.index + m[0].length);
  const fin = OTRA_PARTE.exec(resto)?.index ?? resto.length;
  return resto.slice(0, fin).trim() || null;
}

/** El plan se escribe para WhatsApp (*negrita*, _cursiva_); en el chat del panel eso son títulos y negritas. */
const paraElChat = (texto: string) =>
  texto
    .replace(/^\*([^*\n]+)\*$/gm, "### $1")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/gm, "$1**$2**")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/gm, "$1$2")
    // "(hace 6 h)" no se parte en dos renglones.
    .replace(/\(hace (\d+) (h|min|días)\)/g, "(hace\u00a0$1\u00a0$2)");

/** Los párrafos del plan de hoy, sin el saludo ni la pregunta del final (son para WhatsApp). Los que esperan van uno por uno. */
function planDeHoy(contexto: string): string[] {
  const plan = seccion(contexto, /^Plan de hoy:\n/m)?.replace(/^\*Buenos días[^\n]*\n*/, "");
  const partes = (plan ?? "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith("¿Tienes algún compromiso"));
  const esperan = /^Clientes que esperan respuesta ahora \((\d+)[^\n]*:\n((?:- [^\n]+\n?)+)/m.exec(contexto);
  if (!esperan) return partes;
  const [, cuantos, lista] = esperan;
  const enElPlan = partes.find((p) => p.startsWith("*Te esperan*"));
  const dudas = enElPlan?.split("\n").filter((l) => l.includes("no supe contestar")) ?? [];
  const nuevo = [`*Te esperan (${cuantos})*`, ...lista!.trim().split("\n").map((l) => l.replace(/^- /, "• ")), ...dudas].join("\n");
  const otras = partes.filter((p) => p !== enElPlan);
  const negocio = otras.findIndex((p) => p.startsWith("*Tu negocio*"));
  const lugar = negocio < 0 ? otras.length : negocio;
  return [...otras.slice(0, lugar), nuevo, ...otras.slice(lugar)];
}

/** «Hola», «¿por dónde empiezo?», «¿qué tengo mañana?»: para eso basta el plan de hoy. */
const ES_DEL_PLAN = /^[\s¡]*(hola|buen[oa]s?)(?!\p{L})|(?<!\p{L})(hoy|mañana|plan|pendientes?|empiezo|qu[eé] (visitas )?tengo|salgo|salir)(?!\p{L})/iu;

/** Respuesta de Patty sin IA: dónde está algo del panel (con su paso de guía), cómo va el mes, a quién llamar o el plan de hoy. */
export function respuestaPattyDemo(contexto: string, mensaje: string): string {
  const donde = /d[oó]nde|c[oó]mo (cambio|hago|veo|agrego)|ll[eé]vame|ens[eé]ñame/i.test(mensaje);
  const ruta = donde ? PANTALLAS.find(([re]) => re.test(mensaje))?.[1] : undefined;
  if (ruta) return `${MARCA_MUESTRA}\n\nLo encuentras en [${pantallaDe(ruta).nombre}](${ruta}). Te llevo.\n\n<<ir ${ruta}>>`;
  // La fecha sale de la línea «Ahora:» (hoy, armada por el código), no del encabezado del plan.
  const hoy = /^Ahora: (.+?), \d{1,2}:\d{2}/m.exec(contexto)?.[1];
  const deHoy = hoy ? ` (${hoy})` : "";
  const plan = planDeHoy(contexto);
  const cuerpo = (): string => {
    // Sin \b: para él «é» no es letra, y «gané» no calzaría.
    if (/(?<!\p{L})(mes|negocio|gan(é|ó|o|ado|ancias?)|comisi[oó]n(es)?|resultados)(?!\p{L})/iu.test(mensaje)) {
      const cifras = (seccion(contexto, /^Negocio \([^\n]*:\n/m) ?? "")
        .split("\n")
        .filter((l) => l.startsWith("- ") && !l.includes("está en cero"))
        .map((l) => l.replace("Energía de la asistente este mes: le queda", "Mi energía este mes: me queda").replace(/^- ([^:]+):/, "- **$1:**"));
      if (cifras.length) return `Así va tu negocio:\n\n${cifras.join("\n")}\n\nEl detalle está en [Resultados](/panel/negocio).`;
    }
    if (/\bllamar|\bllamo\b|escribirle|qui[eé]n(es)? (me )?(espera|falta)/i.test(mensaje)) {
      const llamadas = plan.filter((p) => /^\*(Para hoy|Te esperan|¿Cómo salieron)/.test(p));
      if (/espera/i.test(mensaje)) llamadas.sort((a, b) => Number(b.startsWith("*Te esperan")) - Number(a.startsWith("*Te esperan")));
      return llamadas.length
        ? `Con quién hablar hoy${deHoy}:\n\n${paraElChat(llamadas.join("\n\n"))}`
        : `Hoy${deHoy} no tienes llamadas pendientes ni clientes esperando.`;
    }
    if (!ES_DEL_PLAN.test(mensaje)) return "Para contestar eso necesito la IA. Sin ella sí te puedo decir qué tienes hoy, a quién llamar y cómo va el mes.";
    return plan.length ? `Esto es lo que tienes hoy${deHoy}:\n\n${paraElChat(plan.join("\n\n"))}` : `Hoy${deHoy} no veo nada pendiente en tu agenda.`;
  };
  return [MARCA_MUESTRA, cuerpo(), "Pregúntame dónde está algo del panel (por ejemplo, «¿dónde cambio mi horario?») y te llevo."].join("\n\n");
}

function intencionDemo(mensaje: string): Intencion {
  if (/descuento|rebaj|negoci|oferta|comisi|queja|reclamo|hablar con/i.test(mensaje)) return "pasar_a_corredor";
  if (/visita|ver (la|el|esa|esta)|conocer|agendar|cita|cu[aá]ndo puedo/i.test(mensaje)) return "agendar_visita";
  if (/casa|apartamento|propiedad|lote|terreno|alquil|venta|compr|precio|habitaci/i.test(mensaje)) return "consulta_propiedad";
  return "otro";
}

/** De qué escribió: sale en el aviso al corredor («escribió sobre el precio, que te toca a ti»). */
const TEMAS_DEMO: [RegExp, string][] = [
  [/queja|reclamo/i, "una queja"],
  [/comisi/i, "la comisión"],
  [/oferta/i, "una oferta"],
  [/descuento|rebaj|negoci/i, "el precio"],
];

/**
 * Envuelve el cerebro de un corredor inactivo (la demo): si la IA falla, contesta con una muestra en vez de romperse.
 * Las demás funciones pasan tal cual.
 */
export function cerebroDemo(real: Cerebro, alFallar: (causa: CausaFallaIA, error: unknown) => void = () => {}): Cerebro {
  const respaldo = async <T,>(llamada: () => Promise<T>, muestra: () => T): Promise<T> => {
    try {
      return await llamada();
    } catch (error) {
      alFallar(causaFallaIA(error), error);
      return muestra();
    }
  };
  return {
    ...real,
    conversarConCorredor: (corredor, contexto, historial, mensaje, adjuntos) =>
      respaldo<Respuesta>(
        () => real.conversarConCorredor(corredor, contexto, historial, mensaje, adjuntos),
        () => ({ texto: respuestaPattyDemo(contexto, mensaje), avisarCorredor: null, consumo: SIN_CONSUMO }),
      ),
    clasificar: (corredor, historial, mensaje, op) =>
      respaldo<Clasificacion>(
        () => real.clasificar(corredor, historial, mensaje, op),
        () => ({ intencion: intencionDemo(mensaje), tema: TEMAS_DEMO.find(([re]) => re.test(mensaje))?.[1] ?? "algo que quiere ver contigo", busca: {}, consumo: SIN_CONSUMO }),
      ),
    responder: (corredor, propiedades, historial, mensaje, correcciones, conocimiento, op) =>
      respaldo<Respuesta>(
        () => real.responder(corredor, propiedades, historial, mensaje, correcciones, conocimiento, op),
        () => {
          // Solo títulos y códigos de las casas cargadas: nada que no esté en la ficha.
          const casas = propiedades.slice(0, 3).map((p) => `• ${p.titulo} (${p.codigo})`);
          return {
            texto: [
              MARCA_MUESTRA,
              casas.length ? `Con gusto. Estas son algunas de las casas disponibles:\n${casas.join("\n")}` : "Con gusto le ayudo.",
              "¿Le gustaría agendar una visita?",
            ].join("\n\n"),
            avisarCorredor: null,
            consumo: SIN_CONSUMO,
          };
        },
      ),
    agendar: (corredor, propiedades, agenda, historial, mensaje, op) =>
      respaldo<DecisionAgenda>(
        () => real.agendar(corredor, propiedades, agenda, historial, mensaje, op),
        // Los horarios los elige y escribe el código (dos opciones libres de la agenda real).
        () => ({ accion: "proponer", horarios: [], citaId: null, propiedadCodigo: null, mensaje: `${MARCA_MUESTRA}\n\nCon gusto, tengo estos espacios:`, avisarCorredor: null, consumo: SIN_CONSUMO }),
      ),
  };
}
