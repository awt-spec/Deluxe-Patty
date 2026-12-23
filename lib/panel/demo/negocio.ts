import { clavePropuesta } from "../../crm/propuestas";
import { temaUbicacion } from "../../sitio/ubicacion";
import { cierresDemo, cuandoEs, visitasDemo } from "./agenda";
import { casaDemo, codigoCasa } from "./casas";
import { clientesDemo } from "./clientes";
import { ID_DEMO, idAnuncio, idCasa, idChat, idCliente, idConocimiento, idDueno, type Reloj } from "./tiempo";

// Lo demás de la cuenta de demo: anuncios, dueños directos, lo que sabe la asistente, correos, uso de IA y plan del día.

/** Ningún anuncio de la demo apunta a un anuncio real: todos llevan a la portada de Encuentra24. */
const E24 = "https://www.encuentra24.com/costa-rica-es";

// --- Anuncios ---------------------------------------------------------------------------------------------

type EstadoAnuncio = "borrador" | "activo" | "vencido" | "pausado";
interface AnuncioDemo {
  casa: number;
  referencia: string;
  estado: EstadoAnuncio;
  /** Días desde hoy; null si todavía no se publica. */
  publicado: number | null;
  vence: number | null;
  es: { titulo: string; descripcion: string };
  en: { titulo: string; descripcion: string };
  fotos: string[];
  sugerencias: string[];
}

function anuncios(r: Reloj): AnuncioDemo[] {
  const k = cierresDemo(r);
  return [
    {
      casa: 1, referencia: "ESC7K2", estado: "activo", publicado: -40, vence: 20,
      es: { titulo: "Casa contemporánea en Escazú con piscina y vista al valle", descripcion: "Casa de 520 m² en condominio cerrado, con 4 habitaciones, 4 baños y medio, piscina y una vista abierta al Valle Central. La sala y el comedor se abren por completo a la terraza. Cochera para cuatro carros y cuarto de servicio con entrada aparte." },
      en: { titulo: "Contemporary house in Escazú with pool and valley view", descripcion: "520 m² house in a gated community, with 4 bedrooms, 4.5 bathrooms, a pool and an open view of the Central Valley. The living and dining rooms open fully onto the terrace. Four-car garage and service room with its own entrance." },
      fotos: ["La fachada con la piscina", "La sala con la vista", "La sala de doble altura", "La cocina", "La habitación principal", "El baño principal"], sugerencias: ["Una foto de noche de la terraza ayudaría mucho."],
    },
    {
      casa: 2, referencia: "SAN4M8", estado: "activo", publicado: -28, vence: 2,
      es: { titulo: "Alquiler: apartamento amueblado en Santa Ana, 2 habitaciones", descripcion: "Apartamento amueblado de 145 m² con balcón, 2 habitaciones, 2 baños y 2 parqueos. Torre con piscina y gimnasio, a pocos minutos de la ruta 27. El precio incluye el mantenimiento. Se aceptan perros pequeños." },
      en: { titulo: "For rent: furnished 2-bedroom apartment in Santa Ana", descripcion: "Furnished 145 m² apartment with balcony, 2 bedrooms, 2 bathrooms and 2 parking spaces. Building with pool and gym, minutes from Route 27. Maintenance fee included. Small dogs welcome." },
      fotos: ["La sala", "La cocina", "La habitación principal", "El baño", "La piscina de la torre"], sugerencias: [],
    },
    {
      casa: 4, referencia: "BEL3T6", estado: "vencido", publicado: -45, vence: -15,
      es: { titulo: "Casa de una planta en Belén con jardín amplio", descripcion: "Casa familiar de 310 m² en una sola planta, con 3 habitaciones, 3 baños, oficina, sala de tele y terraza techada con parrilla. Jardín de buen tamaño y calle sin salida, cerca de colegios bilingües." },
      en: { titulo: "Single-story house in Belén with a large garden", descripcion: "310 m² family house, all on one floor, with 3 bedrooms, 3 bathrooms, office, TV room and covered terrace with grill. Good-sized garden on a quiet dead-end street, close to bilingual schools." },
      fotos: ["La casa y el jardín", "La sala", "El comedor", "La cocina"], sugerencias: ["Falta una foto de la terraza."],
    },
    {
      casa: 5, referencia: "RIO9P5", estado: "borrador", publicado: null, vence: null,
      es: { titulo: "Casa nueva en Río Oro, Santa Ana: 4 habitaciones, a estrenar", descripcion: "Casa a estrenar de 430 m², de diseño moderno, con sala que se abre a la terraza, cocina con isla y comedor para diez personas. Las 4 habitaciones están en la segunda planta y cada una tiene su baño. Paneles solares y cochera para cuatro carros, a ocho minutos de la ruta 27." },
      en: { titulo: "Brand-new 4-bedroom house in Río Oro, Santa Ana", descripcion: "Brand-new 430 m² house with a modern design: living room that opens to the terrace, kitchen with island and dining room for ten. All 4 bedrooms are upstairs, each with its own bathroom. Solar panels and four-car garage, eight minutes from Route 27." },
      fotos: ["La fachada al atardecer", "La fachada de día", "La sala abierta a la terraza", "La cocina con isla", "El comedor", "La terraza", "La habitación principal", "El baño doble"], sugerencias: ["Pon la foto de la cocina entre las tres primeras.", "Agrega una foto de los paneles solares."],
    },
    {
      casa: 3, referencia: "COL2W9", estado: "activo", publicado: -18, vence: 12,
      es: { titulo: "Lote plano de 2.400 m² en condominio, Ciudad Colón", descripcion: "Lote plano y listo para construir, en condominio con acceso controlado, calles de concreto y cableado subterráneo. Agua y luz en el lindero. El reglamento permite casa de dos plantas y hasta 60 % de cobertura." },
      en: { titulo: "Flat 2,400 m² lot in a gated community, Ciudad Colón", descripcion: "Flat lot, ready to build, in a gated community with concrete streets and underground wiring. Water and power at the property line. Two-story houses and up to 60% coverage allowed." },
      fotos: ["El lote al atardecer"], sugerencias: ["Con una sola foto llegan pocos mensajes: agrega la entrada, la calle y la vista."],
    },
    {
      casa: 14, referencia: "GUA8R4", estado: "pausado", publicado: k.alquiler - 24, vence: k.alquiler + 6,
      es: { titulo: "Alquiler: casa con piscina y jardín en Guachipelín", descripcion: "Casa de 340 m² con piscina, sala abierta al jardín, 3 habitaciones, 3 baños y medio y cuarto de servicio. Incluye línea blanca, jardinero y mantenimiento de la piscina." },
      en: { titulo: "For rent: house with pool and garden in Guachipelín", descripcion: "340 m² house with pool, living room open to the garden, 3 bedrooms, 3.5 bathrooms and service room. Includes appliances, gardener and pool maintenance." },
      fotos: ["La fachada", "La sala", "La sala hacia la piscina", "La habitación principal", "La piscina"], sugerencias: [],
    },
  ];
}

export function anunciosDemo(r: Reloj) {
  return anuncios(r).map((x, i) => ({
    id: idAnuncio(i + 1),
    corredor_id: ID_DEMO,
    propiedad_id: idCasa(x.casa),
    e24_id: x.estado === "borrador" ? null : `demo-a${i + 1}`,
    url: x.estado === "borrador" ? null : E24,
    titulo: x.es.titulo,
    referencia: x.referencia,
    estado: x.estado,
    publicado_en: x.publicado === null ? null : r.fecha(x.publicado),
    vence_en: x.vence === null ? null : r.fecha(x.vence),
    aviso_vencimiento_enviado_at: x.estado === "vencido" ? r.a((x.vence ?? 0) - 3, 9).toISOString() : null,
    texto_preparado: { es: x.es, en: x.en, orden_fotos: x.fotos.map((muestra, n) => ({ foto: n + 1, muestra })), sugerencias: x.sugerencias },
    created_at: (x.publicado === null ? r.a(-1, 10, 40) : r.a(x.publicado, 8, 50)).toISOString(),
  }));
}

// --- Dueños directos ----------------------------------------------------------------------------------------

type EstadoDueno = "nuevo" | "contactado" | "respondio" | "visitada" | "captado" | "publicada" | "descartado";
interface DuenoDemo {
  titulo: string;
  zona: string;
  precio: number;
  moneda?: "CRC";
  anunciante: string | null;
  telefono?: number;
  esDueno?: false;
  puntaje: number;
  favor: string[];
  contra: string[];
  estado: EstadoDueno;
  /** Hace cuántos días salió en una búsqueda y desde cuándo está en esa etapa. */
  visto: number;
  desde: number;
  descripcion: string | null;
  m2: number | null;
  cuartos: number | null;
  casa?: number;
  notas?: string;
}

const DUENOS: DuenoDemo[] = [
  { titulo: "Vendo casa en Escazú, trato directo", zona: "Escazú", precio: 780000, anunciante: "Rebeca", telefono: 40, puntaje: 92, favor: ["Dice «trato directo con la dueña»", "Es su único anuncio", "Cuenta por qué se muda"], contra: [], estado: "nuevo", visto: 1, desde: 1, descripcion: "Vendo mi casa porque nos vamos a vivir a España. La cuidamos como un tesoro: techo nuevo y pintura de este año. Trato directo con la dueña, no corredores por favor.", m2: 265, cuartos: 3 },
  { titulo: "Casa en Santa Ana con piscina, dueño vende", zona: "Santa Ana", precio: 540000, anunciante: "Hernán M.", telefono: 41, puntaje: 84, favor: ["Escribe en primera persona", "El teléfono sale en un solo anuncio"], contra: ["Las fotos parecen de un fotógrafo"], estado: "nuevo", visto: 1, desde: 1, descripcion: "Construí esta casa hace nueve años y la vendo con todo y muebles de terraza. Piscina con cascada, tres cuartos y cochera para dos.", m2: 240, cuartos: 3 },
  { titulo: "Se vende casa esquinera en Lindora", zona: "Lindora", precio: 615000, anunciante: "Familia S.", puntaje: 71, favor: ["Es su único anuncio"], contra: ["No dice quién vende", "La descripción es corta"], estado: "nuevo", visto: 1, desde: 1, descripcion: "Casa esquinera en condominio, 3 cuartos, 2 baños y medio. Lista para habitar.", m2: 210, cuartos: 3 },
  { titulo: "Lote en Piedades, urge vender", zona: "Piedades", precio: 98000000, moneda: "CRC", anunciante: null, telefono: 42, puntaje: 55, favor: ["Dice que urge vender"], contra: ["El mismo teléfono sale en otro anuncio", "No dice quién vende"], estado: "nuevo", visto: 8, desde: 8, descripcion: "Lote de 900 metros con vista. Urge vender, escucho ofertas.", m2: null, cuartos: null },
  { titulo: "Casa en San Rafael de Escazú, sin intermediarios", zona: "San Rafael de Escazú", precio: 895000, anunciante: "Adrián", telefono: 43, puntaje: 88, favor: ["Dice «sin intermediarios»", "Cuenta la historia de la casa"], contra: [], estado: "contactado", visto: 8, desde: 3, descripcion: "La casa donde crecieron mis hijos. Cuatro cuartos, estudio y un patio con árbol de mango. Sin intermediarios.", m2: 330, cuartos: 4, notas: "Le escribí el lunes por WhatsApp. Ya lo leyó." },
  { titulo: "Apartamento en Santa Ana, vendo por viaje", zona: "Santa Ana", precio: 238000, anunciante: "Melissa", telefono: 44, puntaje: 81, favor: ["Explica por qué vende", "Es su único anuncio"], contra: ["Publicó hace más de tres meses"], estado: "contactado", visto: 15, desde: 9, descripcion: "Vendo mi apartamento por viaje. Dos cuartos, línea blanca nueva y bodega.", m2: 98, cuartos: 2 },
  { titulo: "Casa en Pozos con apartamento aparte", zona: "Pozos", precio: 465000, anunciante: "Óscar V.", puntaje: 66, favor: ["Escribe en primera persona"], contra: ["Tiene otro anuncio parecido"], estado: "contactado", visto: 22, desde: 20, descripcion: "Casa de tres cuartos y un apartamento atrás que hoy tengo alquilado. Doy facilidades.", m2: 280, cuartos: 4 },
  { titulo: "Vendo mi casa en Guachipelín, de un solo dueño", zona: "Guachipelín", precio: 720000, anunciante: "Lucía", telefono: 45, puntaje: 90, favor: ["Dice «un solo dueño»", "Es su único anuncio", "Escribe en primera persona"], contra: [], estado: "respondio", visto: 22, desde: 5, descripcion: "Un solo dueño desde que se construyó. Tres cuartos, terraza y jardín con riego.", m2: 295, cuartos: 3, notas: "Contestó que lo conversa con el esposo. Llamarla el viernes en la tarde." },
  { titulo: "Casa en Ciudad Colón con frutales", zona: "Ciudad Colón", precio: 178000000, moneda: "CRC", anunciante: "Don Rafael", telefono: 46, puntaje: 79, favor: ["Cuenta por qué vende", "El teléfono sale en un solo anuncio"], contra: ["Las fotos son viejas"], estado: "respondio", visto: 29, desde: 12, descripcion: "Vendo por salud. Casa de cemento con patio grande, limones, aguacates y un jocote.", m2: 190, cuartos: 3, notas: "Prefiere llamadas, no usa mucho WhatsApp." },
  { titulo: "Casa en Bello Horizonte con vista", zona: "Bello Horizonte", precio: 830000, anunciante: "Marcela", telefono: 47, puntaje: 86, favor: ["Dice que es la dueña", "Es su único anuncio"], contra: [], estado: "visitada", visto: 36, desde: 7, descripcion: "Soy la dueña. Casa con vista a la ciudad, cuatro cuartos y piso de madera.", m2: 360, cuartos: 4, notas: "La visité el jueves. Pide mucho: comparé con tres casas parecidas y anda en $760.000. Le mando el estudio." },
  { titulo: "Casa en Rohrmoser, para oficina o vivienda", zona: "Rohrmoser", precio: 420000, anunciante: "Tatiana R.", telefono: 48, puntaje: 83, favor: ["Escribe en primera persona", "Explica por qué vende"], contra: [], estado: "captado", visto: 50, desde: 4, descripcion: "La heredamos entre tres hermanos y queremos venderla. Sirve para oficina o vivienda.", m2: 270, cuartos: 4, notas: "Firmó por seis meses, sin exclusividad. Falta la foto del plano y las llaves." },
  { titulo: "Casa esquinera en Moravia con local", zona: "Moravia", precio: 215000, anunciante: "Doña Cecilia", telefono: 49, puntaje: 87, favor: ["Dice «la vendo yo misma»", "Es su único anuncio"], contra: [], estado: "publicada", visto: 43, desde: 15, descripcion: "La vendo yo misma. Dos plantas, local al frente y cochera techada.", m2: 190, cuartos: 3, casa: 13, notas: "Ya está en Mis casas. Falta el día de las fotos." },
  { titulo: "Casa en Escazú, excelente ubicación", zona: "Escazú", precio: 650000, anunciante: "Asesora de ventas", telefono: 50, esDueno: false, puntaje: 18, favor: [], contra: ["Tiene nueve anuncios activos", "Habla de comisión compartida"], estado: "descartado", visto: 15, desde: 15, descripcion: "Excelente ubicación. Comisión compartida con colegas.", m2: 230, cuartos: 3 },
  { titulo: "Apartamento en Sabana, segundo piso", zona: "Sabana", precio: 165000, anunciante: "Iván", telefono: 51, puntaje: 74, favor: ["Es su único anuncio"], contra: ["Dice que ya tiene un corredor"], estado: "descartado", visto: 36, desde: 30, descripcion: "Apartamento de dos cuartos frente a La Sabana. Ya lo lleva un corredor.", m2: 84, cuartos: 2, notas: "Ya firmó con otra persona." },
];

const telefonoDemo = (n: number) => `+506880000${n}`;
/** Lunes de la semana en que se vio el anuncio. */
const lunesDe = (r: Reloj, dias: number) => r.fecha(-dias - ((r.semana(-dias) + 6) % 7));

export function duenosDemo(r: Reloj) {
  return DUENOS.map((d, i) => ({
    id: idDueno(i + 1),
    corredor_id: ID_DEMO,
    e24_id: `demo-${i + 1}`,
    url: E24,
    titulo: d.titulo,
    zona: d.zona,
    precio: d.precio,
    moneda: d.moneda ?? "USD",
    nombre_anunciante: d.anunciante,
    telefono: d.telefono ? telefonoDemo(d.telefono) : null,
    es_dueno: d.esDueno ?? true,
    puntaje: d.puntaje,
    senales: [...d.favor.map((texto) => ({ tipo: "pro", texto })), ...d.contra.map((texto) => ({ tipo: "contra", texto }))],
    estado_contacto: d.estado,
    semana: lunesDe(r, d.visto),
    created_at: r.a(-d.visto, 7, 30 + i).toISOString(),
    estado_at: r.a(-d.desde, d.desde === d.visto ? 8 : 16, 30 + i).toISOString(),
    descripcion: d.descripcion,
    m2_construccion: d.m2,
    habitaciones: d.cuartos,
    propiedad_id: d.casa ? idCasa(d.casa) : null,
    notas: d.notas ?? null,
  }));
}

/** Corredores conocidos: no se captan como dueños. */
export const conocidosDemo = () => [
  { corredor_id: ID_DEMO, nombre: "Gerardo (Casas del Oeste)", empresa: "Casas del Oeste", telefono: telefonoDemo(60) },
  { corredor_id: ID_DEMO, nombre: "Ileana P.", empresa: null, telefono: telefonoDemo(61) },
  { corredor_id: ID_DEMO, nombre: null, empresa: "Grupo Tres Puertas", telefono: telefonoDemo(62) },
];

// --- Lo que sabe la asistente ---------------------------------------------------------------------------------

/** Tema, respuesta, hace cuántos días, cuántas veces se usó y, si salió de un chat, de cuál. */
const ENSENADO: [tema: string, respuesta: string, dias: number, veces: number, chat?: number][] = [
  ["¿Aceptan mascotas en los alquileres?", "Sí, perros pequeños, con un depósito extra de un mes. En casas con jardín también perros grandes, si el dueño los conoce antes.", 160, 9],
  ["Gastos de traspaso", "En Costa Rica rondan entre 3,5 % y 4 % del valor: impuesto de traspaso, timbres y honorarios del notario. Los pagan comprador y vendedor según acuerden.", 158, 12],
  ["¿Con qué bancos trabajan para financiar?", "Con cualquier banco público o privado. Le recomiendo a un ejecutivo de confianza, y la precalificación tarda unos cinco días.", 140, 7],
  ["Mantenimiento de la casa de Escazú (DEMO-01)", "$380 al mes. Incluye seguridad, jardines y áreas comunes.", 9, 3, 1],
  ["¿Cuánto cobran de comisión?", "Eso lo conversa Patricia directamente. El comprador no paga comisión.", 150, 5],
  ["¿En qué horario enseñan las casas?", "De lunes a sábado, de 8 a. m. a 12 m. y de 1 a 5 p. m. Los domingos solo en la mañana, con cita.", 145, 11],
  ["¿Qué se necesita para alquilar?", "Cédula o pasaporte, constancia de salario, dos referencias y un mes de depósito más el primer mes.", 120, 8],
  ["Mantenimiento del apartamento de Santa Ana (DEMO-02)", "Va incluido en los $2.800. No se paga aparte.", 100, 6],
  ["¿Un extranjero puede comprar?", "Sí, con los mismos derechos que un costarricense y sin ser residente. La excepción son los terrenos en zona marítimo terrestre.", 92, 4],
  ["Agua de la finca de Atenas (DEMO-11)", "Tiene una naciente inscrita y además entra la asada. El dueño muestra los papeles en la visita.", 70, 2],
  ["¿Aceptan otra propiedad como parte de pago?", "Casi nunca. Si el cliente insiste, se anota y Patricia lo consulta con el dueño.", 41, 2],
  ["Uso de suelo del local de Escazú (DEMO-10)", "Comercial. Permite cafetería y panadería; la salida de humos la instala el inquilino.", 20, 1],
];

const DUDAS: [tema: string, dias: number, veces: number, chat: number][] = [
  ["¿La casa de Curridabat acepta perros grandes según el reglamento?", 3, 4, 17],
  ["¿El dueño de la villa de Lindora recibe un apartamento como parte de pago?", 0, 1, 5],
  ["¿Qué colegios bilingües quedan cerca de la casa de Escazú?", 4, 2, 1],
  ["¿El apartamento de Santa Ana se puede alquilar sin muebles?", 12, 3, 10],
];

export function conocimientoDemo(r: Reloj) {
  const finca = casaDemo(11);
  const lote = casaDemo(3);
  const fila = (n: number, tema: string, respuesta: string | null, estado: "activo" | "pendiente", origen: "manual" | "duda", chat: number | undefined, veces: number, creada: Date) => ({
    id: idConocimiento(n),
    corredor_id: ID_DEMO,
    tema,
    respuesta,
    estado,
    origen,
    conversacion_id: chat ? idChat(chat) : null,
    veces,
    created_at: creada.toISOString(),
    updated_at: creada.toISOString(),
  });
  return [
    ...ENSENADO.map(([tema, respuesta, dias, veces, chat], i) => fila(i + 1, tema, respuesta, "activo", chat ? "duda" : "manual", chat, veces, r.a(-dias, 18, 5 + i))),
    ...DUDAS.map(([tema, dias, veces, chat], i) => fila(i + 13, tema, null, "pendiente", "duda", chat, veces, dias === 0 ? r.hace(125) : r.a(-dias, 19, 20 + i))),
    // Dónde queda una casa: una por confirmar y una que Patricia ya contestó.
    fila(17, temaUbicacion(codigoCasa(11), finca.titulo, "Atenas, cerca de Grecia", ["Atenas", "Grecia"]), null, "pendiente", "duda", undefined, 1, r.a(-9, 8, 15)),
    fila(18, temaUbicacion(codigoCasa(3), lote.titulo, "Ciudad Colón, Santa Ana", ["Ciudad Colón", "Piedades"]), "Ciudad Colón", "activo", "duda", undefined, 1, r.a(-150, 8, 15)),
  ];
}

// --- Correos y plan del día -----------------------------------------------------------------------------------

export function correosDemo(r: Reloj) {
  const correo = (n: number, cliente: number | null, remitente: string, asunto: string, resumen: string, borrador: boolean, cuando: Date) => ({
    corredor_id: ID_DEMO,
    gmail_id: `demo-correo-${n}`,
    hilo_id: `demo-hilo-${n}`,
    tipo: cliente ? "cliente" : "otro",
    contacto_id: cliente ? idCliente(cliente) : null,
    remitente,
    asunto,
    resumen,
    borrador,
    created_at: cuando.toISOString(),
  });
  return [
    correo(1, 19, "marco.arce@example.com", "Informe del ingeniero", "Manda el nombre del ingeniero que va a revisar la casa de Belén.", true, r.hace(260)),
    correo(2, 12, "maria.angeles.fernandez.echeverria@example.com", "Re: Ficha de la casa de Río Oro", "Le gustó la ficha y pregunta si la primera planta tiene baño completo.", true, r.hace(390)),
    correo(3, 8, "natalia.quesada@example.com", "Casa en Santa Ana", "Busca casa en Santa Ana con jardín para dos perros.", true, r.a(-3, 8, 15)),
    correo(4, null, "avisos@example.com", "Estado de cuenta", "No es de un cliente.", false, r.a(-2, 7, 5)),
  ];
}

/** El plan de hoy, con las mismas secciones que arma la asistente cada mañana. */
export function planDemo(r: Reloj) {
  const clientes = clientesDemo(r);
  const hoy = visitasDemo(r).filter((v) => v.n >= 30 && v.n <= 32);
  const hora = (d: Date) => cuandoEs(d).split(", ").pop() ?? "";
  const llamadas = clientes.flatMap((x) => (x.seguimiento && x.seguimiento[0] <= 0 ? [`• ${x.nombre ?? "Cliente sin nombre"}: ${x.seguimiento[1]}`] : []));
  const contenido = [
    "*Tu plan de hoy*",
    "",
    "*Visitas*",
    ...hoy.map((v) => `• ${hora(v.inicio)} · ${clientes[v.cliente - 1].nombre} · ${casaDemo(v.casa).titulo} (${casaDemo(v.casa).zona})`),
    "",
    "*A quién llamar*",
    ...llamadas,
    "",
    "*Esperan tu respuesta*",
    "• 3 respuestas por aprobar y 2 clientes que piden hablar contigo.",
  ].join("\n");
  return { corredor_id: ID_DEMO, fecha: r.fecha(0), contenido, enviado_at: null };
}

/** Casas que ya se le propusieron (o no) a cada cliente: la tarjeta "Casas para tus clientes" no las repite. */
export function marcasDemo(r: Reloj) {
  const enviadas: [cliente: number, casa: number][] = [[9, 7], [15, 5], [17, 8], [18, 8], [6, 8]];
  const cuando = r.a(-2, 11, 45).toISOString();
  return [
    ...enviadas.map(([cliente, casa]) => ({ clave: clavePropuesta("enviada", ID_DEMO, idCliente(cliente), idCasa(casa)), enviada_at: cuando })),
    { clave: clavePropuesta("no", ID_DEMO, idCliente(12), idCasa(7)), enviada_at: cuando },
  ];
}

// --- Uso de la asistente ----------------------------------------------------------------------------------------

/** Tope propio de la demo: con él, la Energía del mes queda siempre entre 55 % y 75 % sin pasar del tope del día. */
export const TOPE_IA_MES_DEMO = 20;
export const DIAS_DE_USO = 45;
const MESES_DE_USO = 6;
const POR_DIA_DE_LA_SEMANA = [5, 19, 22, 17, 21, 24, 11];
const VARIACION = [0, 3, -2, 5, 1, -4, 2, 6, -1, 4, -3];
/** Cómo fue creciendo la cuenta: este mes, el pasado… hace cinco meses. */
const CRECIMIENTO = [1, 0.94, 0.86, 0.7, 0.52, 0.34];
const dinero = (n: number) => Math.round(n * 10_000) / 10_000;

/** Un día de uso. Depende solo de la fecha: el de ayer sale igual mañana. */
function usoDe(dia: Date, crecimiento: number, avance: number) {
  const n = Math.floor(dia.getTime() / 86_400_000);
  const mensajes = Math.max(2, Math.round((POR_DIA_DE_LA_SEMANA[dia.getUTCDay()] + VARIACION[n % VARIACION.length]) * crecimiento * avance));
  const llamadas = Math.round(mensajes * 1.7);
  const imagenes = n % 9 === 0 ? 6 : n % 9 === 4 ? 3 : 0;
  const audio = n % 3 === 0 ? 24 + (n % 5) * 13 : 0;
  return {
    entrantes: Math.round(mensajes * 0.47),
    mensajes,
    llamadas_claude: llamadas,
    costo_claude_usd: llamadas * 0.0092,
    imagenes,
    costo_imagenes_usd: imagenes * 0.045,
    segundos_audio: audio,
    costo_audio_usd: (audio / 60) * 0.006,
  };
}

/** `uso_diario` de los últimos 45 días y `uso_mensual` de seis meses: cada mes es la suma de sus días. */
export function usoDemo(r: Reloj) {
  const hoy = new Date(`${r.fecha(0)}T00:00:00Z`);
  // Parte del día que ya pasó: a las 3 a. m. hoy casi no hay mensajes.
  const avance = Math.min(1, Math.max(0.15, (r.ahora - r.a(0, 7).getTime()) / (14 * 3_600_000)));
  const meses = Array.from({ length: MESES_DE_USO }, (_, atras) => {
    const primero = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - atras, 1));
    const ultimo = atras === 0 ? hoy : new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - atras + 1, 0));
    const dias = Array.from({ length: ultimo.getUTCDate() }, (__, i) => {
      const dia = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth(), i + 1));
      return { dia: dia.toISOString().slice(0, 10), ...usoDe(dia, CRECIMIENTO[atras], dia.getTime() === hoy.getTime() ? avance : 1) };
    });
    if (atras === 0) {
      // Gasto del mes: del 26 % del tope (día 1) al 43 % (día 31). Se reparte entre los días según lo que trabajó cada uno.
      const gasto = dias.reduce((s, d) => s + d.costo_claude_usd + d.costo_imagenes_usd + d.costo_audio_usd, 0);
      const meta = TOPE_IA_MES_DEMO * (0.26 + (0.17 * (hoy.getUTCDate() - 1)) / 30);
      const ajuste = meta / gasto;
      for (const d of dias) {
        d.costo_claude_usd *= ajuste;
        d.costo_imagenes_usd *= ajuste;
        d.costo_audio_usd *= ajuste;
      }
    }
    return { mes: primero.toISOString().slice(0, 10), dias };
  });
  const desde = r.fecha(1 - DIAS_DE_USO);
  const diario = meses
    .flatMap((m) => m.dias)
    .filter((d) => d.dia >= desde)
    .sort((x, y) => x.dia.localeCompare(y.dia))
    .map((d) => ({
      corredor_id: ID_DEMO,
      dia: d.dia,
      mensajes: d.mensajes,
      llamadas_claude: d.llamadas_claude,
      costo_claude_usd: dinero(d.costo_claude_usd),
      imagenes: d.imagenes,
      costo_imagenes_usd: dinero(d.costo_imagenes_usd),
      segundos_audio: d.segundos_audio,
      costo_audio_usd: dinero(d.costo_audio_usd),
    }));
  const mensual = meses.map((m) => {
    const suma = (de: (d: (typeof m.dias)[number]) => number) => m.dias.reduce((s, d) => s + de(d), 0);
    const llamadas = suma((d) => d.llamadas_claude);
    const entrantes = suma((d) => d.entrantes);
    const salientes = suma((d) => d.mensajes) - entrantes;
    return {
      corredor_id: ID_DEMO,
      mes: m.mes,
      mensajes_entrantes: entrantes,
      mensajes_salientes: salientes,
      llamadas_claude: llamadas,
      tokens_entrada: llamadas * 2850,
      tokens_salida: llamadas * 210,
      costo_claude_usd: dinero(suma((d) => dinero(d.costo_claude_usd))),
      costo_whatsapp_usd: dinero(salientes * 0.0049),
      fotos_mejoradas: Math.round(suma((d) => d.imagenes) * 0.75),
      imagenes: suma((d) => d.imagenes),
      costo_imagenes_usd: dinero(suma((d) => dinero(d.costo_imagenes_usd))),
      segundos_audio: suma((d) => d.segundos_audio),
      costo_audio_usd: dinero(suma((d) => dinero(d.costo_audio_usd))),
    };
  });
  return { diario, mensual };
}
