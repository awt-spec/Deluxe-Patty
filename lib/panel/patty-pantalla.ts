// En qué pantalla está la persona cuando abre a la asistente: cómo se llama (lo mismo que dice la pantalla) y qué conviene
// preguntar ahí. Puro. Lo usan el chat, para ofrecer preguntas, y lib/panel/patty.ts, para decirle a la asistente dónde está.
//
// Con una ficha abierta (un cliente, una casa, una visita, un chat) las preguntas son sobre lo que se está viendo: la
// asistente recibe la dirección y lee esa ficha.

type Tres = [string, string, string];

export type PantallaPatty = {
  /** Lo que dice arriba («Agregar casa») o, en la ficha de alguien o de algo, qué es («Chat con un cliente»); "Panel" si no se conoce. */
  nombre: string;
  /** "Clientes", "este chat": completa «Estás en…». Vacío donde no hace falta decirlo. */
  donde: string;
  /** Es la ficha de algo: se muestra de quién o de qué se habla. */
  ficha: boolean;
  sugerencias: Tres;
};

type Fila = { ruta: RegExp; nombre: string; pedir: Tres; donde?: string; ficha?: true };

/** Lo de hoy ya sale arriba en su línea y el mes está en las herramientas: aquí va lo que hay que pensar. */
const DE_SIEMPRE: Tres = ["¿Por dónde empiezo hoy?", "¿A quién tengo que llamar?", "¿Quién está cerca de cerrar?"];

/** Vale la primera que encaje: lo de adentro va antes que su lista. */
const PANTALLAS: Fila[] = [
  { ruta: /^\/panel$/, nombre: "Inicio", pedir: DE_SIEMPRE },
  {
    ruta: /^\/panel\/conversaciones\/[^/]+/,
    nombre: "Chat con un cliente",
    donde: "este chat",
    ficha: true,
    pedir: ["Resúmeme esta conversación", "¿Qué le contesto?", "¿Qué casas mías le sirven?"],
  },
  { ruta: /^\/panel\/conversaciones/, nombre: "Chats", pedir: ["¿Quién espera respuesta?", "¿Quién dejó de contestarme?", "¿A quién le ofrezco una visita?"] },
  { ruta: /^\/panel\/revisar/, nombre: "Revisar", pedir: ["¿A quién le contesto primero?", "¿Quién quiere hablar conmigo?", "¿Quién dejó de contestarme?"] },
  { ruta: /^\/panel\/clientes\/nuevo/, nombre: "Agregar cliente", pedir: ["¿Qué datos le pido a un cliente nuevo?", "¿Quién busca en Escazú?", "¿A quién tengo que llamar?"] },
  {
    ruta: /^\/panel\/clientes\/llamadas/,
    nombre: "Llamar uno por uno",
    donde: "esta ronda de llamadas",
    pedir: ["¿A quién llamo primero?", "¿Qué le digo al que dejó de contestar?", "¿Qué le escribo si no contesta?"],
  },
  {
    ruta: /^\/panel\/clientes\/[^/]+/,
    nombre: "Ficha de un cliente",
    donde: "este cliente",
    ficha: true,
    pedir: ["Resúmeme a este cliente", "¿Qué casas mías le sirven?", "Escríbeme un mensaje para retomarlo"],
  },
  { ruta: /^\/panel\/clientes/, nombre: "Clientes", pedir: ["¿A quién le doy prioridad?", "¿Quién lleva días sin contestar?", "¿Quién está cerca de cerrar?"] },
  { ruta: /^\/panel\/propiedades\/nueva/, nombre: "Agregar casa", pedir: ["¿Qué datos no pueden faltar?", "¿Qué fotos conviene tomar?", "¿Cómo le pongo precio?"] },
  {
    ruta: /^\/panel\/propiedades\/comparar/,
    nombre: "Comparar casas",
    donde: "esta comparación",
    pedir: ["¿Cuál conviene más y por qué?", "¿Cuál tiene el mejor precio por metro?", "¿Qué tiene una que las otras no?"],
  },
  {
    ruta: /^\/panel\/propiedades\/[^/]+\/redes\/subir/,
    nombre: "Cómo subirlo",
    donde: "esta guía",
    pedir: ["¿Dónde conviene subirlo primero?", "¿A qué hora conviene publicarlo?", "¿Cada cuánto debería publicar?"],
  },
  {
    ruta: /^\/panel\/propiedades\/[^/]+\/redes/,
    nombre: "Para redes",
    donde: "las redes de esta casa",
    ficha: true,
    pedir: ["¿Qué foto pongo de portada?", "Dame tres ideas para un video", "¿Qué hashtags uso?"],
  },
  {
    ruta: /^\/panel\/propiedades\/[^/]+/,
    nombre: "Ficha de una casa",
    donde: "esta casa",
    ficha: true,
    pedir: ["¿Qué clientes buscan algo así?", "¿Qué le falta a esta ficha?", "¿Está bien el precio?"],
  },
  { ruta: /^\/panel\/propiedades/, nombre: "Mis casas", pedir: ["¿Cuál casa tiene más interesados?", "¿Qué les falta a mis casas?", "¿Cuál lleva más tiempo sin venderse?"] },
  {
    ruta: /^\/panel\/agenda\/visita\/[^/]+\/mover/,
    nombre: "Mover la visita",
    donde: "esta visita",
    pedir: ["¿Qué día me queda mejor?", "¿Cómo le aviso al cliente?", "¿Qué busca este cliente?"],
  },
  {
    ruta: /^\/panel\/agenda\/visita\//,
    nombre: "La visita",
    donde: "esta visita",
    ficha: true,
    pedir: ["¿Qué busca este cliente?", "¿Qué le pregunto en la visita?", "¿A qué hora tengo que salir?"],
  },
  { ruta: /^\/panel\/agenda\/nueva/, nombre: "Agendar visita", pedir: ["¿Qué horas libres me quedan esta semana?", "¿Qué clientes no han visto casas?", "¿Qué le pregunto en la visita?"] },
  { ruta: /^\/panel\/agenda\/bloquear/, nombre: "Apartar tiempo", pedir: ["¿Las visitas que ya tengo se cancelan?", "¿Qué horas libres me quedan esta semana?", "¿Cómo quito un rato apartado?"] },
  { ruta: /^\/panel\/agenda\/horario/, nombre: "Mi horario", pedir: ["¿Qué horas libres me quedan esta semana?", "¿Cambiar mi horario mueve las visitas?", "¿Cómo dejo libre solo un día?"] },
  {
    ruta: /^\/panel\/agenda\/calendario/,
    nombre: "En mi calendario",
    donde: "la guía del calendario",
    pedir: ["¿Cada cuánto se actualiza?", "¿Sirve en iPhone y en Android?", "¿Es lo mismo que conectar Google?"],
  },
  { ruta: /^\/panel\/agenda/, nombre: "Agenda", pedir: ["¿Qué horas libres me quedan esta semana?", "¿A qué hora salgo a la primera visita?", "¿Qué visitas faltan por confirmar?"] },
  {
    ruta: /^\/panel\/duenos\/corredores/,
    nombre: "Corredores conocidos",
    pedir: ["¿Para qué sirve esta lista?", "¿Cómo noto que un anuncio es de un corredor?", "¿A qué dueño le escribo primero?"],
  },
  {
    ruta: /^\/panel\/duenos\/extension/,
    nombre: "La extensión de Chrome",
    donde: "la extensión de Chrome",
    pedir: ["¿Para qué sirve la extensión?", "¿Cada cuánto busca dueños sola?", "¿Funciona en el teléfono?"],
  },
  { ruta: /^\/panel\/duenos/, nombre: "Dueños directos", pedir: ["¿A qué dueño le escribo primero?", "¿Cómo convenzo a un dueño de trabajar conmigo?", "¿Qué dueños ya respondieron?"] },
  { ruta: /^\/panel\/redes/, nombre: "Redes sociales", pedir: ["¿Qué publico esta semana?", "Dame tres ideas para un video", "¿Qué casa conviene promocionar?"] },
  {
    ruta: /^\/panel\/anuncios\/[^/]+\/publicar/,
    nombre: "Publicar en Encuentra24",
    donde: "la guía para publicar",
    pedir: ["¿Cuánto dura un anuncio?", "¿Cómo se llena el formulario solo?", "¿Qué foto va de primera?"],
  },
  {
    ruta: /^\/panel\/anuncios\/[^/]+/,
    nombre: "Anuncio",
    donde: "este anuncio",
    ficha: true,
    pedir: ["¿Cómo mejoro este anuncio?", "¿Está trayendo buenos clientes?", "¿Qué le falta a la descripción?"],
  },
  { ruta: /^\/panel\/anuncios/, nombre: "Anuncios", pedir: ["¿Qué anuncio trae más clientes?", "¿Cuáles vencen pronto?", "¿Cómo mejoro el que menos trae?"] },
  { ruta: /^\/panel\/negocio/, nombre: "Resultados", pedir: ["¿Por qué estoy perdiendo clientes?", "¿De dónde vienen los que cierran?", "¿Qué hago para cerrar más este mes?"] },
  { ruta: /^\/panel\/cerebro/, nombre: "Cerebro de IA", pedir: ["¿Qué te falta saber?", "¿Cómo te enseño algo?", "¿Qué haces si no sabes algo?"] },
  { ruta: /^\/panel\/probar/, nombre: "Probarla", pedir: ["¿Cómo te pruebo?", "¿Qué hago si no me gusta una respuesta?", "¿Cuándo contestas sola?"] },
  { ruta: /^\/panel\/empezar\/sola/, nombre: "Contestar sola", pedir: ["¿Qué cambia si contestas sola?", "¿Qué me vas a pasar a mí?", "¿Cómo lo apago después?"] },
  { ruta: /^\/panel\/empezar/, nombre: "Puesta en marcha", pedir: ["¿Qué me falta para empezar?", "¿Para qué sirve conectar Google?", "¿Cuándo contestas sola?"] },
  { ruta: /^\/panel\/ajustes/, nombre: "Ajustes", pedir: ["¿Cómo conecto Google?", "¿Cómo cambio la hora del plan del día?", "¿Cuándo contestas sola?"] },
  { ruta: /^\/panel\/mas/, nombre: "Todo", donde: "", pedir: DE_SIEMPRE },
  { ruta: /^\/panel\/patty/, nombre: "Tu chat, en grande", donde: "", pedir: DE_SIEMPRE },
];

/** Lo que se sabe de una pantalla por su dirección. */
export function pantallaDe(direccion: string): PantallaPatty {
  const r = direccion.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
  const p = PANTALLAS.find(({ ruta }) => ruta.test(r));
  return p
    ? { nombre: p.nombre, donde: p.donde ?? p.nombre, ficha: p.ficha === true, sugerencias: p.pedir }
    : { nombre: "Panel", donde: "", ficha: false, sugerencias: DE_SIEMPRE };
}
