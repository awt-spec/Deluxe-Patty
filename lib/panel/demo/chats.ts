import { conPunto } from "../../agenda/formato";
import type { AccionPendiente, NuevoMensaje } from "../../datos/tipos";
import { cierresDemo, cuandoEs, horaPropuesta, visitasDemo } from "./agenda";
import { casaDemo, casasDemo } from "./casas";
import { ID_DEMO, idCasa, idChat, idCliente, idMensaje, type Reloj } from "./tiempo";

// Los chats de la demo: 21 conversaciones de 2 a 25 mensajes, con respuestas por aprobar, aprobadas, corregidas y
// descartadas, notas de voz, una foto del cliente, un mensaje que no se entregó, dos que piden hablar con Patricia y
// uno que lleva ella. Nada de esto salió por WhatsApp.

type Intencion = "consulta_propiedad" | "agendar_visita" | "otro" | "pasar_a_corredor";
interface Linea {
  cuando: Date;
  autor: "cliente" | "asistente" | "corredor" | "sistema";
  contenido: string;
  tipo: NonNullable<NuevoMensaje["tipo"]>;
  intencion: Intencion | null;
  borrador: "pendiente" | "aprobado" | "corregido" | "descartado" | null;
  entrega: "enviado" | "entregado" | "leido" | "fallido" | null;
  accion: AccionPendiente | null;
  /** Lo que había escrito la asistente antes de que Patricia lo corrigiera. */
  original?: string;
}
type Extra = Partial<Omit<Linea, "cuando" | "autor" | "contenido">>;

const linea = (autor: Linea["autor"], cuando: Date, contenido: string, extra: Extra): Linea => ({
  cuando, autor, contenido, tipo: "texto", intencion: null, borrador: null, entrega: null, accion: null, ...extra,
});
/** Cliente. */
const c = (cuando: Date, contenido: string, intencion: Intencion = "otro", extra: Extra = {}) => linea("cliente", cuando, contenido, { intencion, ...extra });
/** Asistente: aprobado por Patricia y leído, si no se dice otra cosa. */
const a = (cuando: Date, contenido: string, extra: Extra = {}) => linea("asistente", cuando, contenido, { borrador: "aprobado", entrega: "leido", ...extra });
/** Lo que Patricia corrigió antes de enviar: primero lo que salió y luego lo que había propuesto la asistente. */
const corregida = (cuando: Date, contenido: string, original: string) => a(cuando, contenido, { borrador: "corregido", original });
const descartada = (cuando: Date, contenido: string) => a(cuando, contenido, { borrador: "descartado", entrega: null });
const porAprobar = (cuando: Date, contenido: string, accion: AccionPendiente | null = null) => a(cuando, contenido, { borrador: "pendiente", entrega: null, accion });
/** Patricia. */
const p = (cuando: Date, contenido: string, extra: Extra = {}) => linea("corredor", cuando, contenido, { entrega: "leido", ...extra });
const recordatorio = (cuando: Date, visita: Date, casa: number) =>
  linea("sistema", cuando, conPunto(`Recordatorio de visita con Patricia el ${cuandoEs(visita)} para ver ${casaDemo(casa).titulo}`), { tipo: "plantilla", entrega: "leido" });

export interface ChatDemo {
  /** Número del cliente (y del chat). */
  cliente: number;
  estado?: "escalada" | "cerrada";
  control?: "corredor";
  resumen?: string;
  lineas: Linea[];
}

export function chatsDemo(r: Reloj): ChatDemo[] {
  const t = r.a;
  const h = r.hace;
  const k = cierresDemo(r);
  const visita = (n: number) => visitasDemo(r)[n - 1].inicio;
  const fotoDe = (casa: number, i: number) => casasDemo(r)[casa - 1].fotos[i].url;
  const libre = horaPropuesta(r);

  return [
    {
      cliente: 1,
      resumen: "Busca casa en Escazú para vivir con su esposo y dos hijos. Quiere ver la casa con vista al valle.",
      lineas: [
        c(t(-9, 9, 12), "Hola, me interesa la propiedad del anuncio ref. ESC7K2", "consulta_propiedad"),
        a(t(-9, 9, 18), "Buenos días. Le escribe Patty, la asistente de Patricia. Es una casa contemporánea en Escazú con vista al valle: 4 habitaciones, 4 baños y medio, 520 m² de construcción y piscina, en $1.250.000. ¿La busca para vivir o como inversión?"),
        c(t(-9, 9, 31), "Para vivir. Somos mi esposo, dos hijos y yo. Me llamo Laura Méndez", "consulta_propiedad"),
        a(t(-9, 9, 40), "Mucho gusto, Laura. La casa está en un condominio cerrado con seguridad todo el día. ¿Le gustaría que le mande más fotos o prefiere conocerla?"),
        c(t(-9, 9, 44), "Más fotos porfa. Y cuánto pagan de mantenimiento?", "consulta_propiedad"),
        corregida(
          t(-9, 10, 25),
          "Con gusto, ya se las mando. El mantenimiento son $380 al mes: incluye seguridad, jardines y áreas comunes.",
          "Con gusto, ya se las mando. La cuota de mantenimiento la confirmo con Patricia y le aviso.",
        ),
        p(t(-9, 10, 27), `${fotoDe(1, 0)}\nLa entrada y la piscina`, { tipo: "imagen" }),
        p(t(-9, 10, 27), fotoDe(1, 1), { tipo: "imagen" }),
        c(t(-9, 10, 50), "Qué belleza la vista!! Lo hablo con mi esposo y le aviso", "otro"),
        a(t(-9, 11, 2), "Claro que sí, Laura. Aquí quedo pendiente para cualquier consulta."),
        c(t(-4, 19, 15), "Buenas noches, una consulta: hay algún colegio bilingüe cerca?", "consulta_propiedad"),
        a(t(-4, 19, 30), "Buenas noches, Laura. Eso se lo confirma Patricia con más detalle, porque conoce bien la zona. Le paso su consulta."),
        p(t(-3, 8, 10), "Buenos días Laura, soy Patricia. Hay tres a menos de quince minutos de la casa. Cuando venga le enseño por dónde se llega a cada uno."),
        c(h(58), "Buenas! Ya lo hablé con mi esposo y queremos ir a verla", "agendar_visita"),
        c(h(56), "Se puede en la mañana? Él entra a trabajar a la una", "agendar_visita"),
        porAprobar(h(54), `Qué gusto, Laura. En la mañana Patricia tiene libre el ${cuandoEs(t(r.habil(3), 8))} o el ${cuandoEs(t(r.habil(5), 9))} ¿Cuál le sirve más a usted y a su esposo?`),
      ],
    },
    {
      cliente: 2,
      estado: "escalada",
      resumen: "Ofrece $1.100.000 de contado por la casa de Escazú. Pide hablar con Patricia sobre la respuesta del dueño.",
      lineas: [
        c(t(-34, 14, 7), "Hi, I'm interested in the property from the ad ref. ESC7K2. Is it still available?", "consulta_propiedad"),
        a(t(-34, 14, 20), "Hello, this is Patty, Patricia's assistant. Yes, the contemporary house in Escazú is available: 4 bedrooms, 4.5 bathrooms, 520 m² of construction on a 1,100 m² lot, with a pool and an open view of the valley. The asking price is $1,250,000. Would you like to see more photos?"),
        c(t(-34, 14, 31), "Yes please. My wife and I are retiring there next year. My name is Robert Miller", "consulta_propiedad"),
        a(t(-34, 14, 45), "Nice to meet you, Robert. I'll send you the photos right away. Are you planning a trip to Costa Rica soon?"),
        c(t(-33, 9, 5), "We land in about a week. Could we visit then?", "agendar_visita"),
        a(t(-33, 9, 30), "Of course. Patricia can show you the house in the morning or in the afternoon. Which works better for you?"),
        c(t(-33, 9, 41), "Morning is perfect", "agendar_visita"),
        p(t(-33, 12, 15), "Hi Robert, Patricia here. I'll call you when you land and we set the time. Welcome to Costa Rica!"),
        c(t(-23, 11, 20), "Hi Patricia, thank you for the tour. Beautiful house. How old is the roof? And the pool pump?", "consulta_propiedad"),
        corregida(
          t(-23, 13, 5),
          "Hi Robert. The roof was redone four years ago and the pool pump is from last year. I can send you both invoices.",
          "Hi Robert. I don't have that information yet. Patricia will confirm it with the owner.",
        ),
        c(t(-23, 13, 12), "Yes please, that helps a lot", "otro"),
        p(t(-22, 10, 0), "Hi Robert, both invoices are in your email. The owner also left the maintenance log of the pool."),
        c(t(-9, 16, 40), "My wife loved it. We are running the numbers this week", "otro"),
        a(t(-9, 17, 2), "That's great to hear, Robert. Let us know if you need anything else."),
        c(t(-2, 15, 20), "Hello Patricia. We'd like to offer $1,100,000 cash and close in 30 days. Would the owner accept that?", "pasar_a_corredor"),
        a(t(-2, 15, 32), "Thank you, Robert. I'll pass your offer to Patricia: she handles all price conversations and she will reply to you personally."),
        c(h(19), "Hi, any news from the owner about our offer? We can also be flexible with the closing date", "pasar_a_corredor"),
      ],
    },
    {
      cliente: 3,
      resumen: "Alquila apartamento en Santa Ana. Tiene un perro pequeño. Visita confirmada.",
      lineas: [
        c(t(-21, 18, 22), "Hola, me interesa la propiedad del anuncio ref. SAN4M8", "consulta_propiedad"),
        a(t(-21, 18, 40), "Buenas tardes. Le escribe Patty, la asistente de Patricia. Es un apartamento amueblado de 2 habitaciones y 2 baños en Santa Ana, en $2.800 al mes con el mantenimiento incluido. ¿Para cuándo lo necesita?"),
        c(t(-21, 18, 52), "Para el mes que viene. ¿Acepta mascotas? Tengo un perro pequeño", "consulta_propiedad"),
        a(t(-21, 19, 5), "Lo confirmo con Patricia y le aviso en cuanto tenga la respuesta. ¿Me regala su nombre?"),
        c(t(-21, 19, 8), "Ana Solís", "otro"),
        p(t(-20, 9, 15), "Hola Ana, soy Patricia. Sí aceptan perros pequeños, con un depósito extra de un mes."),
        c(t(-20, 9, 40), "Buenísimo! Me gustaría verlo", "agendar_visita"),
        a(t(-10, 11, 26), `Listo, Ana. Le queda agendada la visita al apartamento de Santa Ana para el ${cuandoEs(visita(25))} Le escribo un día antes para confirmar.`),
        c(t(-8, 7, 10), "Buenos días, qué pena, me salió cita con el veterinario. Se puede pasar?", "agendar_visita"),
        a(t(-8, 7, 25), "No se preocupe, Ana. ¿Qué día le sirve más de la otra semana?"),
        c(t(-6, 12, 3), "Cualquier mañana me sirve, antes de las 11", "agendar_visita"),
        a(t(-5, 16, 34), `Perfecto. Le confirmo su visita al apartamento de Santa Ana para el ${cuandoEs(visita(33))} Patricia le estará esperando en la recepción de la torre.`),
        c(h(262), "Perfecto, ahí estaré. Puedo llevar a la perrita?", "otro"),
        a(h(255), "Claro que sí. Así la conoce el administrador, que es quien firma el permiso.", { entrega: "entregado" }),
      ],
    },
    {
      cliente: 4,
      lineas: [
        c(h(47), "Buenas, la casa de Belén todavía está disponible?", "consulta_propiedad"),
        porAprobar(h(45), "Buenas. Gracias por escribir. La casa familiar de Belén está reservada en este momento. Si quiere, le aviso apenas cambie algo y mientras tanto le muestro opciones parecidas. ¿Busca de 3 habitaciones? ¿Hasta qué precio?"),
      ],
    },
    {
      cliente: 5,
      lineas: [
        c(h(134), "Hola buenas", "otro"),
        c(h(132), "Nota de voz: Buenas, le hablo porque ayer pasé por Lindora y me dijeron que ustedes tienen una casa con piscina en un condominio pequeño. Quería saber el precio y si aceptan que uno dé otra propiedad como parte del pago. Gracias.", "consulta_propiedad", { tipo: "audio" }),
      ],
    },
    {
      cliente: 6,
      lineas: [
        c(h(214), "Buenas! Vi una casa en Curridabat, la que está cerca de Plaza del Sol. Cuál es el precio en colones?", "consulta_propiedad"),
        a(h(208), "Buenas. Le escribe Patty, la asistente de Patricia. La casa moderna de Curridabat está en ₡185.000.000: 3 habitaciones, 2 baños y medio y 228 m² de construcción, en residencial con aguja. ¿La compra de contado o con banco?"),
        c(h(190), "Con banco. Yo soy Karla Jiménez Ureña", "consulta_propiedad"),
        a(h(183), "Mucho gusto, Karla. Esa casa se puede financiar con banco público. ¿Ya tiene una precalificación? Si no, Patricia le puede recomendar por dónde empezar.", { entrega: "entregado" }),
      ],
    },
    {
      cliente: 9,
      resumen: "Busca casa en Santa Ana o Lindora, hasta $1.500.000. Le interesa la villa nueva de Lindora.",
      lineas: [
        c(t(-45, 10, 32), "Buenos días, me dio su número Carlos Umaña. Busco casa por Santa Ana o Lindora", "consulta_propiedad"),
        a(t(-45, 10, 50), "Buenos días, qué gusto. Le escribe Patty, la asistente de Patricia. ¿Cuántas habitaciones necesita y hasta qué precio está buscando?"),
        c(t(-45, 11, 4), "Tres mínimo, hasta millón y medio. Somos mi esposa y yo", "consulta_propiedad"),
        a(t(-45, 11, 15), "Entendido. En este momento tenemos una casa contemporánea en Escazú, en $1.250.000, con vista al valle. No es Santa Ana, pero queda a unos veinte minutos. ¿Le gustaría verla?"),
        c(t(-36, 9, 20), "Dele, vamos a verla", "agendar_visita"),
        a(t(-35, 11, 30), `Listo. Le queda agendada la visita para el ${cuandoEs(visita(26))}`),
        c(t(-31, 18, 2), "Muy linda pero nos queda grande. Seguimos buscando", "otro"),
        a(t(-31, 18, 20), "Gracias por contarnos, Diego. Apenas entre algo por Lindora o Santa Ana, le aviso."),
        p(t(-2, 11, 40), "Diego, acaba de entrar una en Lindora que creo que es la de ustedes. Doce casas en el condominio y a cinco minutos de su oficina."),
        p(t(-2, 11, 41), `${fotoDe(7, 0)}\nVilla blanca con piscina en Lindora, $1.490.000`, { tipo: "imagen" }),
        c(h(112), "Uy qué linda. A mi esposa le gustó mucho", "consulta_propiedad"),
        c(h(110), "Este sofá nos cabe en la sala? Mide 3 metros [El cliente mandó una foto. Lo que se ve: un sofá gris en L de tela, de unos tres metros, junto a una ventana grande.]", "consulta_propiedad", { tipo: "imagen" }),
        a(h(98), "Qué bonito. La sala es de doble altura y muy amplia; las medidas exactas se las confirma Patricia el día de la visita. ¿Cuándo les gustaría conocerla?"),
        c(h(36), `Podría ser el ${cuandoEs(libre.inicio)}?`, "agendar_visita"),
        porAprobar(h(34), `Perfecto, Diego. Le confirmo la visita a la Villa blanca con piscina en Lindora para el ${cuandoEs(libre.inicio)} Patricia les estará esperando en la entrada del condominio.`, {
          tipo: "crear_cita", inicio: libre.inicio.toISOString(), fin: libre.fin.toISOString(), propiedad_id: idCasa(7), reemplaza_cita_id: null,
        }),
      ],
    },
    {
      cliente: 10,
      lineas: [
        c(t(-26, 19, 42), "Hola, me interesa la propiedad del anuncio ref. SAN4M8", "consulta_propiedad"),
        a(t(-26, 20, 0), "Buenas noches. Es un apartamento amueblado de 2 habitaciones en Santa Ana, en $2.800 al mes. ¿Le gustaría visitarlo?"),
        c(t(-25, 7, 50), "Sí! puede ser en la tarde? Salgo a las 2", "agendar_visita"),
        a(t(-19, 11, 27), `Claro. Le queda agendada para el ${cuandoEs(visita(27))}`),
        recordatorio(t(r.atras(17) - 1, 15, 30), visita(27), 2),
        p(t(r.atras(17), 14, 55), "Hola Sofía, ya estoy en la torre. ¿Viene en camino?", { entrega: "entregado" }),
        p(t(-11, 9, 25), "Sofía, gracias por contarme. Cuando esté más tranquila con lo del trabajo, me escribe y la buscamos otra vez."),
        c(t(-10, 20, 11), "Mil gracias por la paciencia", "otro"),
        a(t(-5, 10, 5), "Hola, Sofía. El apartamento de Santa Ana sigue disponible. ¿Le gustaría que busquemos otra fecha?", { entrega: "entregado" }),
      ],
    },
    {
      cliente: 11,
      resumen: "Primera casa, crédito aprobado con banco público. Busca en Curridabat, San Pedro o Tres Ríos.",
      lineas: [
        c(t(-19, 12, 12), "Buenas tardes. Tienen casas en Curridabat o San Pedro?", "consulta_propiedad"),
        a(t(-19, 12, 25), "Buenas tardes. En este momento no tenemos en esas zonas, pero entran casas todas las semanas. ¿Cuántas habitaciones necesita y hasta qué monto?"),
        c(t(-19, 12, 31), "3 cuartos, el banco me presta y llego hasta 200 millones de colones", "consulta_propiedad"),
        corregida(
          t(-19, 13, 40),
          "Perfecto. Con ese presupuesto hay buenas opciones por el este. Mándeme la carta del banco cuando la tenga y así vamos a la segura.",
          "Perfecto, tomo nota de su presupuesto. ¿Tiene alguna otra preferencia en cuanto a las características de la propiedad?",
        ),
        c(t(-10, 13, 20), "Ya le mandé la carta al correo. Soy Jorge Luis Céspedes", "otro"),
        a(t(-10, 13, 45), "Recibida, Jorge Luis. Muchas gracias. Patricia la revisa hoy mismo."),
        c(t(-2, 20, 35), "Buenas noches, un compañero me dijo que tienen una nueva en Curridabat. Es cierto?", "consulta_propiedad"),
        descartada(t(-2, 20, 40), "Buenas noches, Jorge Luis. Tenemos una casa en Curridabat en ₡185.000.000. ¿Le interesa?"),
      ],
    },
    {
      cliente: 12,
      lineas: [
        c(t(-29, 15, 32), "Buenas tardes, doña Patricia. Me recomendó con usted una amiga. Deseo comprar una casa en Escazú o Santa Ana, con un cuarto en la primera planta para mi mamá.", "consulta_propiedad"),
        descartada(t(-29, 15, 45), "Buenas tardes. ¿Cuál es su presupuesto máximo y cuántas habitaciones necesita?"),
        p(t(-29, 17, 10), "Doña María de los Ángeles, qué gusto saludarla. Con mucho gusto le ayudo. Mañana la llamo en la mañana y lo conversamos con calma."),
        c(t(-29, 17, 25), "Se lo agradezco mucho. En la mañana me queda perfecto.", "otro"),
        a(t(-6, 9, 30), "Buenos días, doña María de los Ángeles. Entró una casa nueva de dos plantas en Río Oro, en $985.000. ¿Le gustaría que le mande la ficha?"),
        c(t(-6, 10, 48), "Sí, por favor, mándemela al correo. Cuando firme la venta de la mía, la vamos a ver.", "consulta_propiedad"),
        a(t(-6, 11, 0), "Con gusto. Ya va para su correo la ficha con todas las fotos."),
      ],
    },
    {
      cliente: 13,
      resumen: "Quiere un apartamento en Jacó para alquilar por temporadas, hasta $450.000.",
      lineas: [
        c(t(-40, 11, 16), "Hi! Do you have beach condos in Jacó? Budget is around 450k", "consulta_propiedad"),
        a(t(-40, 11, 30), "Hello, this is Patty, Patricia's assistant. Right now we don't have one available in Jacó, but we can look for you. How many bedrooms do you need?"),
        c(t(-40, 11, 38), "2 bedrooms. I want to rent it short term when I'm not there. I'm Emily", "consulta_propiedad"),
        a(t(-40, 11, 52), "Thank you, Emily. I'll let you know as soon as something comes up. Would you consider Playa Hermosa too?"),
        c(t(-40, 12, 5), "Yes, Hermosa works", "otro"),
        c(t(-21, 17, 30), "Quick question: what are the closing costs for a foreign buyer?", "consulta_propiedad"),
        corregida(
          t(-20, 9, 35),
          "Hi Emily. As a rule of thumb, plan for 3.5% to 4% of the price: transfer tax, registration and the notary. Patricia just sent you a guide by email.",
          "Hi Emily. Closing costs are usually paid by the buyer. Would you like to schedule a call?",
        ),
        c(t(-20, 10, 2), "Super clear, thanks!", "otro"),
        a(t(-6, 14, 10), "Hello, Emily. We are visiting two owners in Jacó this month. If one of the condos fits you, you'll be the first to know.", { entrega: "entregado" }),
      ],
    },
    {
      cliente: 14,
      lineas: [
        c(t(-62, 16, 50), "Buenas, me interesan lotes por Ciudad Colón", "consulta_propiedad"),
        a(t(-62, 17, 5), "Buenas tardes. Tenemos un lote plano de 2.400 m² en condominio, en Ciudad Colón, en $340.000, con agua y luz. ¿Es para construir su casa?"),
        c(t(-62, 17, 20), "Sí, para construir. Soy Mauricio", "consulta_propiedad"),
        a(t(-52, 11, 28), `Mauricio, le queda agendada la visita al lote para el ${cuandoEs(visita(28))}`),
        c(t(-34, 9, 30), "Me gusta mucho pero primero tengo que vender el apartamento", "otro"),
        p(t(-34, 10, 15), "Lo entiendo, Mauricio. Si quiere, le ayudo a venderlo también y así calzan las dos cosas."),
        c(t(-9, 15, 45), "Le tomo la palabra. Me puede mandar el plano catastrado del lote?", "consulta_propiedad"),
        p(t(-9, 16, 10), "Claro. Lo pido hoy y se lo paso."),
        p(t(-3, 17, 20), "Mauricio, ya tengo el plano. ¿Se lo mando por aquí o al correo?", { entrega: "fallido" }),
      ],
    },
    {
      cliente: 15,
      resumen: "Busca casa con jardín para dos perros. Va a ver la de Río Oro con el esposo.",
      lineas: [
        c(t(-16, 13, 6), "Hola, busco casa en Santa Ana con jardín. Tengo dos perros grandes", "consulta_propiedad"),
        a(t(-16, 13, 20), "Hola. Con gusto le ayudo. ¿Hasta qué precio busca y cuántas habitaciones necesita?"),
        c(t(-16, 13, 26), "Hasta 1 millón cien. 3 cuartos. Natalia Quesada", "consulta_propiedad"),
        a(t(-13, 11, 24), `Natalia, le queda agendada la visita a la casa de Escazú para el ${cuandoEs(visita(24))} Es la que más se acerca por ahora.`),
        c(t(-10, 18, 30), "Muy bonita pero se nos va del presupuesto. Hay algo más nuevo?", "consulta_propiedad"),
        corregida(
          t(-10, 18, 42),
          "Gracias por contarnos, Natalia. Esta semana Patricia visita dos casas por Santa Ana: apenas entre una con buen jardín, le aviso.",
          "Lamento que no se ajuste a su presupuesto. Le informaremos cuando tengamos otra propiedad disponible.",
        ),
        p(t(-7, 10, 24), `${fotoDe(5, 0)}\nNatalia, mire esta: casa nueva en Río Oro, $985.000, con jardín atrás para los perros`, { tipo: "imagen" }),
        c(t(-7, 12, 1), "ESA SÍ. Cuándo la podemos ver?", "agendar_visita"),
        a(t(-4, 16, 33), `Le confirmo la visita a la casa de Río Oro para el ${cuandoEs(visita(31))} Patricia le estará esperando.`),
        recordatorio(t(-1, 15, 0), visita(31), 5),
        c(t(-1, 17, 12), "Confirmado, ahí estaremos los dos", "otro"),
        a(t(-1, 17, 20), "Perfecto, Natalia. Le mando la ubicación un rato antes."),
      ],
    },
    {
      cliente: 16,
      lineas: [
        c(t(-27, 20, 12), "Hola, me interesa la propiedad del anuncio ref. ESC7K2", "consulta_propiedad"),
        a(t(-27, 20, 30), "Buenas noches. Es una casa contemporánea en Escazú, en $1.250.000: 4 habitaciones, 4 baños y medio y piscina. ¿Qué es lo más importante para usted en la casa?"),
        c(t(-27, 20, 41), "Que tenga oficina, tengo un despacho y trabajo desde la casa. Gustavo Rojas", "consulta_propiedad"),
        a(t(-26, 8, 5), "Gracias, Gustavo. En la primera planta hay un cuarto que hoy usan como oficina, con entrada aparte. ¿Quiere verla?"),
        c(t(-26, 8, 30), "Sí", "agendar_visita"),
        a(t(-22, 11, 24), `Listo, Gustavo. Le queda agendada para el ${cuandoEs(visita(22))}`),
        c(t(r.atras(20), 13, 40), "Qué vergüenza, se me complicó el trabajo y no llegué. Se puede otro día?", "agendar_visita"),
        p(t(r.atras(20), 14, 5), "No se preocupe, Gustavo. Lo llamo la otra semana y la ponemos de nuevo."),
        a(t(-3, 11, 25), `Gustavo, le confirmo la visita para el ${cuandoEs(visita(23))}`),
        c(t(-3, 11, 50), "Ahora sí. Voy con mi esposa", "otro"),
        p(t(r.atras(1), 8, 20), "Nota de voz enviada (0:12)", { tipo: "audio" }),
      ],
    },
    {
      cliente: 17,
      lineas: [
        c(t(-3, 16, 38), "Hola! Acabo de pedir una visita en el sitio web, para la casa de Curridabat. Soy Daniela", "agendar_visita"),
        a(t(-3, 16, 45), `Hola, Daniela. Sí, ya la recibimos. Le confirmo la visita a la casa de Curridabat para el ${cuandoEs(visita(30))} ¿Quiere que Patricia le lleve la lista de requisitos del banco?`),
        c(t(-3, 17, 2), "Sí por favor! Trabajo por ahí cerca así que llego puntual", "otro"),
        a(t(-3, 17, 10), "Con gusto. Ahí la espera Patricia."),
        c(h(300), "Una consulta, tengo que llevar algún documento?", "otro"),
        a(h(292), "Solo su cédula, para el registro de la aguja del residencial.", { entrega: "leido" }),
      ],
    },
    {
      cliente: 18,
      control: "corredor",
      resumen: "Ofreció ₡172 millones por la casa de Curridabat. Patricia lleva la negociación.",
      lineas: [
        c(t(-8, 9, 42), "Hola! Soy Andrea Salazar, me pasó su contacto Paola. Busco casa por Curridabat", "consulta_propiedad"),
        a(t(-8, 9, 55), "Hola, Andrea. Qué gusto. Justo acaba de entrar una casa moderna cerca de Plaza del Sol, en ₡185.000.000: 3 habitaciones, 2 baños y medio y patio de luz. ¿Le mando las fotos?"),
        c(t(-8, 9, 58), "Siii", "consulta_propiedad"),
        p(t(-8, 10, 5), `${fotoDe(8, 0)}\nEsta es la fachada`, { tipo: "imagen" }),
        p(t(-8, 10, 5), `${fotoDe(8, 1)}\nLa sala`, { tipo: "imagen" }),
        c(t(-8, 10, 20), "Me encanta. Cuánto miden los cuartos?", "consulta_propiedad"),
        descartada(t(-8, 10, 25), "La casa tiene 228 m² de construcción en total."),
        p(t(-8, 10, 52), "La principal mide 4 por 4,5 y las otras dos 3 por 3,5. Las tres tienen clóset."),
        c(t(-8, 11, 0), "Perfecto. La puedo ver con mis papás? Ellos me ayudan con la prima", "agendar_visita"),
        a(t(-8, 11, 20), `Claro que sí. Les queda agendada para el ${cuandoEs(visita(19))}`),
        c(t(r.atras(6), 17, 45), "Gracias por hoy! A mi mamá le fascinó la cocina", "otro"),
        a(t(r.atras(6), 18, 0), "Qué alegría, Andrea. Cualquier duda, aquí estoy."),
        c(t(-4, 9, 10), "Una pregunta: el precio es negociable?", "pasar_a_corredor"),
        p(t(-4, 9, 25), "Hola Andrea, soy Patricia. La llamo ahora y lo vemos."),
        c(t(-3, 10, 30), "Hablamos con el banco y con mis papás. Queremos ofrecer 172 millones", "pasar_a_corredor"),
        p(t(-3, 11, 5), "Excelente. Hoy mismo se la presento al dueño. ¿En cuánto tiempo le desembolsa el banco?"),
        c(t(-3, 11, 12), "Dicen que en 45 días hábiles si el avalúo sale bien", "otro"),
        p(t(-3, 11, 20), "Muy bien. Le voy pidiendo la fecha al perito."),
        c(t(-3, 11, 21), "Graciasss", "otro"),
        p(t(-2, 16, 40), `Andrea, el perito del banco va el ${cuandoEs(visita(35))} Yo le abro la casa.`),
        c(t(-2, 17, 5), "Buenísimo. Y el dueño qué dijo?", "pasar_a_corredor"),
        p(t(-2, 17, 30), "Lo está pensando con la esposa. Mañana le tengo respuesta."),
        c(h(171), "Hola Patricia, me quedé pensando: si el dueño deja la refri y la lavadora podemos subir un poquito", "pasar_a_corredor"),
        p(h(150), "Buena idea. Se lo planteo hoy y la llamo."),
        c(h(149), "Dele, quedo atenta", "otro"),
      ],
    },
    {
      cliente: 19,
      estado: "escalada",
      resumen: "Ya reservó la casa de Belén. Pregunta quién paga los gastos de traspaso.",
      lineas: [
        c(t(-37, 8, 52), "Hola, me interesa la propiedad del anuncio ref. BEL3T6", "consulta_propiedad"),
        a(t(-37, 9, 5), "Buenos días. Es una casa familiar de una planta en Belén, en $690.000: 3 habitaciones, 3 baños, oficina y jardín amplio. ¿Le gustaría visitarla?"),
        c(t(-37, 9, 30), "Sí. Marco Arce para servirle", "agendar_visita"),
        a(t(-32, 11, 22), `Mucho gusto, Marco. Le queda agendada para el ${cuandoEs(visita(20))}`),
        c(t(r.atras(30), 12, 15), "Nos gustó bastante. Podemos volver a medir la terraza?", "agendar_visita"),
        a(t(-20, 11, 23), `Claro. Los esperamos el ${cuandoEs(visita(21))}`),
        c(t(-13, 9, 40), "Buenos días. Ofrecemos 665 mil, mitad de contado y mitad con el banco", "pasar_a_corredor"),
        p(t(-13, 10, 15), "Buenos días, Marco. Muchas gracias. Se la presento al dueño y lo llamo en la tarde."),
        p(t(-12, 9, 20), "¡Aceptó! Le mando el contrato de reserva para que lo lea con calma."),
        c(t(-12, 9, 31), "Qué emoción. Gracias Patricia", "otro"),
        a(t(-2, 16, 36), `Marco, le confirmo la revisión con el ingeniero para el ${cuandoEs(visita(34))}`),
        c(h(96), "Gracias. Una duda del contrato: los gastos de traspaso quién los paga, nosotros o el dueño? Y la comisión?", "pasar_a_corredor"),
      ],
    },
    {
      cliente: 20,
      estado: "cerrada",
      lineas: [
        c(t(k.jaco - 34, 10, 26), "Buenas Patricia, me pasó su contacto un amigo. Ando buscando apartamento en Jacó", "consulta_propiedad"),
        a(t(k.jaco - 34, 10, 40), "Buenas. Le escribe Patty, la asistente de Patricia. Tenemos uno frente al mar, de 2 habitaciones y amueblado, en $385.000. ¿Es para usarlo o para alquilarlo?"),
        c(t(k.jaco - 34, 10, 55), "Las dos. Lo compro a medias con mi hermano", "consulta_propiedad"),
        a(t(k.jaco - 28, 11, 5), `Carlos, le queda agendada la visita para el ${cuandoEs(visita(1))}`),
        c(t(k.jaco - 10, 19, 0), "Mi hermano quedó enamorado. Qué sigue?", "pasar_a_corredor"),
        p(t(k.jaco - 9, 8, 30), "Buenos días, Carlos. Sigue la oferta por escrito. Hoy se la mando para que la llenen los dos."),
        p(t(k.jaco, 12, 10), "Felicidades a los dos. Ya son dueños de un pedacito de playa."),
        c(t(k.jaco, 12, 30), "Gracias por todo Patricia!! Le debemos una cena en Jacó", "otro"),
      ],
    },
    {
      cliente: 22,
      estado: "cerrada",
      lineas: [
        c(t(k.apartamento - 32, 9, 8), "Hola, busco apartamento en Rohrmoser o Sabana, máximo 260 mil", "consulta_propiedad"),
        a(t(k.apartamento - 32, 9, 20), "Buenos días. Tenemos uno remodelado en Rohrmoser, frente al parque: 2 habitaciones, 2 baños y balcón, en $255.000. ¿Le gustaría verlo?"),
        c(t(k.apartamento - 32, 9, 34), "Claro. Esteban Carranza", "agendar_visita"),
        a(t(k.apartamento - 26, 11, 10), `Listo, Esteban. Le queda agendada para el ${cuandoEs(visita(6))}`),
        c(t(k.apartamento - 7, 18, 15), "Ya lo decidí, ofrezco 248", "pasar_a_corredor"),
        p(t(k.apartamento - 6, 9, 0), "Buenos días, Esteban. Perfecto, hoy le tengo respuesta."),
        p(t(k.apartamento, 13, 0), "Firmado y entregado. Que lo disfrute mucho."),
        c(t(k.apartamento, 13, 22), "Muchísimas gracias", "otro"),
      ],
    },
    {
      cliente: 23,
      lineas: [
        c(t(k.alquiler - 16, 12, 37), "Hola, me interesa la propiedad del anuncio ref. GUA8R4", "consulta_propiedad"),
        a(t(k.alquiler - 16, 12, 50), "Buenas tardes. Es una casa con piscina y jardín en Guachipelín, en $3.500 al mes con línea blanca, jardinero y mantenimiento de la piscina. ¿Para cuándo la necesita?"),
        c(t(k.alquiler - 16, 13, 4), "Para el otro mes. La paga la empresa. Soy Valeria Montero", "consulta_propiedad"),
        a(t(k.alquiler - 12, 11, 12), `Valeria, le queda agendada la visita para el ${cuandoEs(visita(8))}`),
        c(t(k.alquiler - 4, 8, 45), "La empresa aprueba 3.400 por tres años. Lo aceptarán?", "pasar_a_corredor"),
        p(t(k.alquiler - 4, 9, 10), "Con contrato de tres años, sí. Mándeme las referencias y la constancia de salario."),
        c(t(k.alquiler - 3, 10, 20), "Listo, enviado", "otro"),
        p(t(k.alquiler, 12, 5), "Contrato firmado. ¡Bienvenida a su casa!"),
        c(t(k.alquiler, 12, 40), "Gracias!! Cuándo me dan las llaves?", "agendar_visita"),
        a(h(330), `Valeria, la entrega de llaves queda para el ${cuandoEs(visita(37))} Patricia lleva el inventario para firmarlo.`, { entrega: "leido" }),
      ],
    },
    {
      cliente: 25,
      lineas: [
        c(t(-57, 21, 6), "alquilan apartamentos en santa ana", "consulta_propiedad"),
        a(t(-56, 7, 30), "Buenos días. Sí, tenemos uno amueblado de 2 habitaciones en $2.800 al mes. ¿Le gustaría verlo?"),
        c(t(-56, 7, 58), "ok", "agendar_visita"),
        a(t(-54, 11, 20), `Le queda agendada la visita para el ${cuandoEs(visita(13))}`),
        a(t(-45, 9, 0), "Buenos días. ¿Le gustaría buscar otra fecha para ver el apartamento de Santa Ana?", { entrega: "entregado" }),
      ],
    },
  ];
}

/** Filas de `conversaciones`: las fechas salen de los mensajes. */
export function conversacionesDemo(chats: ChatDemo[]) {
  return chats.map((chat) => {
    const deCliente = chat.lineas.filter((l) => l.autor === "cliente");
    return {
      id: idChat(chat.cliente),
      corredor_id: ID_DEMO,
      contacto_id: idCliente(chat.cliente),
      estado: chat.estado ?? "abierta",
      control: chat.control ?? "asistente",
      ultimo_mensaje_cliente_at: deCliente[deCliente.length - 1]?.cuando.toISOString() ?? null,
      resumen: chat.resumen ?? null,
      created_at: chat.lineas[0].cuando.toISOString(),
      updated_at: chat.lineas[chat.lineas.length - 1].cuando.toISOString(),
    };
  });
}

/** Filas de `mensajes` y las `correcciones` atadas a los que Patricia corrigió. */
export function mensajesDemo(chats: ChatDemo[]) {
  const mensajes = [];
  const correcciones = [];
  for (const chat of chats) {
    for (const l of chat.lineas) {
      const id = idMensaje(mensajes.length + 1);
      const cuando = l.cuando.toISOString();
      mensajes.push({
        id,
        corredor_id: ID_DEMO,
        conversacion_id: idChat(chat.cliente),
        direccion: l.autor === "cliente" ? "entrante" : "saliente",
        autor: l.autor,
        tipo: l.tipo,
        contenido: l.contenido,
        intencion: l.intencion,
        estado_borrador: l.borrador,
        estado_entrega: l.entrega,
        accion: l.accion,
        created_at: cuando,
      });
      if (l.original) correcciones.push({ corredor_id: ID_DEMO, mensaje_id: id, original: l.original, corregido: l.contenido, created_at: cuando });
    }
  }
  return { mensajes, correcciones };
}
