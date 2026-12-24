import { paraBuscar } from "../panel/formato-panel";
import { traeCifra } from "./cifras";
import { armarVersion, type CasaEstratega, type Contacto, type Estrategia, type Pauta, type ResultadoPost, type VersionPostCruda } from "./estratega";
import { datosCortos, etiquetaCasa, precioCasa } from "./texto";
import { textoCorto } from "./video";

// Las respuestas de Redes sociales en la demo (corredor inactivo): las arma el código con la ficha, sin IA ni gasto. Un lote
// o un local no se anuncian como una casa para vivir: cada tipo tiene sus palabras.

type Clase = "vivienda" | "terreno" | "negocio";
const CLASE: Record<string, Clase> = { lote: "terreno", finca: "terreno", local: "negocio", oficina: "negocio" };
const claseDe = (c: CasaEstratega | null): Clase => CLASE[c?.tipo ?? ""] ?? "vivienda";
/** "esta casa", "este lote". */
const ESTA: Record<string, string> = { casa: "esta casa", apartamento: "este apartamento", lote: "este lote", finca: "esta finca", local: "este local", oficina: "esta oficina" };
const estaDe = (c: CasaEstratega | null) => ESTA[c?.tipo ?? "casa"] ?? "esta propiedad";

const lugar = (c: CasaEstratega | null) => c?.zona ?? c?.canton ?? null;
const extras = (c: CasaEstratega | null) => (c?.amenidades ?? []).slice(0, 3);
const enPalabras = (t: string) => ` ${paraBuscar(t).replace(/[^a-z0-9]+/g, " ").trim()} `;
/** «Casa con vista en Escazú». Si el título ya dice la zona, no se repite. */
const conZona = (c: CasaEstratega) => {
  const zona = lugar(c);
  return zona && !enPalabras(c.titulo).includes(enPalabras(zona)) ? `${c.titulo} en ${zona}` : c.titulo;
};

const POR_CLASE = {
  vivienda: {
    gancho: (zona: string | null) => (zona ? `Así se vive en ${zona}.` : "Así se vive aquí."),
    portada: "la sala o la vista",
    intereses: ["Bienes raíces", "Inversión inmobiliaria", "Decoración de interiores", "Viajes"],
    posicion: (titulo: string, zona: string) => `Para quien busca vivir en ${zona} con tranquilidad, «${titulo}» se muestra mejor por cómo se vive ahí que por sus medidas.`,
    comprador: {
      venta:
        "Familias de la zona y compradores extranjeros que buscan clima y tranquilidad. Les preocupa la seguridad, el estado legal y lo que cuesta mantenerla; los convence verla en persona.",
      alquiler: "Familias o profesionales que se mudan a la zona y quieren algo listo, cerca del trabajo y los colegios. Les preocupa la seguridad y el tiempo de traslado.",
    },
    entra: (esta: string, zona: string) => `Entra conmigo a ${esta} en ${zona}`,
    encuesta: ["¿Qué espacio prefieren?", "¿Sala o terraza?"],
    zona: (zona: string) => [`Vivir en ${zona}`, `Lo que me gusta de vivir en ${zona}`],
  },
  terreno: {
    gancho: (zona: string | null) => (zona ? `Imagina lo que puedes hacer en ${zona}.` : "Imagina lo que puedes hacer aquí."),
    portada: "la vista o la entrada",
    intereses: ["Bienes raíces", "Inversión inmobiliaria", "Construcción", "Arquitectura"],
    posicion: (titulo: string, zona: string) => `Para quien quiere tierra en ${zona} y hacerla a su manera, «${titulo}» es el punto de partida.`,
    comprador: {
      venta: "Familias que quieren construir a su gusto y personas que invierten en tierra. Les preocupan el uso de suelo, el agua y el acceso; los convence caminarlo con los papeles en la mano.",
      alquiler: "Personas y empresas que necesitan espacio por un tiempo. Les preocupan el acceso, el agua y lo que se permite hacer; los convence caminarlo.",
    },
    entra: (esta: string, zona: string) => `Camina conmigo ${esta} en ${zona}`,
    encuesta: ["¿Qué harían aquí?", "¿Construir ya o esperar?"],
    zona: (zona: string) => [`Comprar tierra en ${zona}`, "Lo que reviso antes de recomendar un terreno"],
  },
  negocio: {
    gancho: (zona: string | null) => (zona ? `Aquí puede estar tu negocio en ${zona}.` : "Aquí puede estar tu negocio."),
    portada: "la fachada",
    intereses: ["Bienes raíces", "Inversión inmobiliaria", "Pequeñas empresas", "Emprendimiento"],
    posicion: (titulo: string, zona: string) => `Para quien abre o mueve su negocio en ${zona}, «${titulo}» se muestra mejor con lo que pasa alrededor.`,
    comprador: {
      venta: "Dueños de negocio y personas que invierten para alquilar. Les preocupan el paso de gente, el parqueo y los permisos; los convence verlo a la hora de más movimiento.",
      alquiler: "Dueños de negocio que abren o se mueven en la zona. Les preocupan el paso de gente, el parqueo y los permisos; los convence verlo a la hora de más movimiento.",
    },
    entra: (esta: string, zona: string) => `Conoce conmigo ${esta} en ${zona}`,
    encuesta: ["¿Qué negocio pondrían aquí?", "¿Café o tienda?"],
    zona: (zona: string) => [`Tener un negocio en ${zona}`, "Lo que reviso antes de recomendar un lugar para un negocio"],
  },
} as const;

/** `escrito`: lo que pegó el corredor, si `caption` ya trae corregido lo que no cuadraba con la ficha. */
export function postDemo(caption: string, casa: CasaEstratega | null, contacto: Contacto, escrito = caption): ResultadoPost {
  const tieneCta = /whats|wa\.me|escr[ií]b/i.test(caption);
  const precio = casa ? precioCasa(casa) : null;
  const datos = casa ? [precio, ...datosCortos(casa)].filter(Boolean).join(" · ") : "";
  const zona = lugar(casa);
  const palabras = POR_CLASE[claseDe(casa)];
  const venta = claseDe(casa) === "vivienda" ? "CasaEnVenta" : "Venta";
  const versiones: VersionPostCruda[] = [
    {
      nombre: "Que se la imaginen",
      gancho: palabras.gancho(zona),
      cuerpo: [casa?.titulo, extras(casa).length ? `Lo que vas a encontrar: ${extras(casa).join(", ").toLowerCase()}.` : null, datos || null].filter(Boolean).join("\n\n"),
      cta: "Escríbeme por WhatsApp y coordinamos una visita privada.",
      hashtags: ["BienesRaicesCR", zona ?? "CostaRica", casa?.operacion === "alquiler" ? "Alquiler" : venta],
    },
    {
      nombre: "Directa con datos",
      gancho: casa ? `${conZona(casa)}.` : "Una propiedad que vale la pena ver en persona.",
      cuerpo: datos || caption.split("\n").filter(Boolean).slice(0, 3).join("\n"),
      cta: "¿Te la muestro? Escríbeme por WhatsApp.",
      hashtags: ["BienesRaicesCR", "CostaRica", zona ?? "Venta"],
    },
  ];
  return {
    fuerte: [
      caption.length > 40 ? "Ya cuenta de qué propiedad se trata." : "Es corto y directo.",
      ...(casa?.precio && traeCifra(escrito, Number(casa.precio)) ? ["Trae el precio."] : []),
    ],
    mejorar: [
      "Empieza con una frase que dé ganas de seguir leyendo, porque es lo que se ve antes de «más»: cómo es estar ahí, no «hermosa propiedad».",
      tieneCta ? "Pide una sola cosa al final: que te escriban por WhatsApp." : "No dice qué hacer: termina con «Escríbeme por WhatsApp».",
      "Usa de 3 a 6 hashtags de la zona y del tipo de propiedad.",
    ],
    versiones: versiones.map((v) => armarVersion(v, casa, contacto)),
    quitadas: 0,
  };
}

export function pautaDemo(casa: CasaEstratega): Pauta {
  const zona = lugar(casa);
  const palabras = POR_CLASE[claseDe(casa)];
  return {
    objetivo: "mensajes",
    porque: "En bienes raíces lo que vende es la conversación: que te escriban por WhatsApp para coordinar la visita.",
    publico: {
      zonas: [...new Set([zona, "Escazú", "Santa Ana"].filter((z): z is string => !!z))],
      paises: casa.operacion === "alquiler" ? ["Costa Rica"] : ["Costa Rica", "Estados Unidos", "Canadá"],
      intereses: [...palabras.intereses],
      edadMin: casa.operacion === "alquiler" ? 25 : 32,
      edadMax: 65,
      radioKm: 15,
    },
    ubicaciones: ["reels_instagram", "historias_instagram", "feed_instagram", "feed_facebook"],
    creativo: `El reel de recorrido con la mejor foto de portada (${palabras.portada}), y un carrusel con las fotos reales.`,
    titular: textoCorto(casa.titulo, 80),
    textoAnuncio: `${conZona(casa)}. Escríbeme por WhatsApp y coordinamos una visita privada.`,
    consejos: [
      "Impulsa la pieza que ya funcionó gratis, no una nueva.",
      "Contesta cada mensaje en menos de una hora: la pauta paga por la conversación.",
      "No cambies nada los primeros días: Meta está aprendiendo.",
    ],
  };
}

export function estrategiaDemo(casa: CasaEstratega): Estrategia {
  const zona = lugar(casa) ?? "la zona";
  const esta = estaDe(casa);
  const palabras = POR_CLASE[claseDe(casa)];
  const [temaZona, ganchoZona] = palabras.zona(zona);
  return {
    posicionamiento: palabras.posicion(casa.titulo, zona),
    compradorIdeal: palabras.comprador[casa.operacion === "alquiler" ? "alquiler" : "venta"],
    puntosClave: [etiquetaCasa(casa), ...datosCortos(casa), ...extras(casa)],
    calendario: [
      { dia: 1, formato: "reel", tema: "Recorrido completo", gancho: palabras.entra(esta, zona) },
      { dia: 1, formato: "historia", tema: "Adelanto de lo nuevo", gancho: "¿Adivinan en qué zona está?" },
      { dia: 3, formato: "carrusel", tema: "Lo mejor, foto por foto", gancho: `Lo que más me gustó de ${esta}` },
      { dia: 5, formato: "historia", tema: `Encuesta: ${palabras.encuesta[0]}`, gancho: palabras.encuesta[1] },
      { dia: 6, formato: "post", tema: "Datos de la ficha e invitación a verla", gancho: casa.titulo },
      { dia: 8, formato: "reel", tema: temaZona, gancho: ganchoZona },
      { dia: 10, formato: "carrusel", tema: "Lo que siempre preguntan", gancho: "Lo que siempre me preguntan antes de visitar" },
      { dia: 12, formato: "historia", tema: "Caja de preguntas", gancho: `Pregúntame lo que quieras de ${esta}` },
      { dia: 14, formato: "reel", tema: "Detalles que no se ven en fotos", gancho: "Lo que solo vas a notar en persona" },
    ],
    planPagado: ["Impulsa el primer reel cuando tenga sus primeros guardados.", "Con los mensajes de la primera semana, repite con el carrusel."],
    planOrganico: ["Compártela con tu red de corredores.", "Publícala en Encuentra24 y en tu sitio con el mismo código.", "Historias seguidas mientras dure la campaña."],
    siguientesPasos: ["Revisa las fotos en «Analizar fotos» y elige la portada.", "Graba el reel de recorrido de día, con luz natural.", "Deja listo el mensaje de bienvenida de WhatsApp."],
    porConfirmar: ["Si tiene vista, orientación o algo único del vecindario, agrégalo a la ficha para usarlo."],
  };
}
