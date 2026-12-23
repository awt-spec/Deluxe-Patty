import type { TipoActividad } from "../../crm/actividades";
import { montoContable } from "../../crm/contable";
import type { Busca, Etapa, MOTIVOS_PERDIDA } from "../../crm/perfil";
import { textoHistoria } from "../../crm/propuestas";
import { cierresDemo, cuandoEs, visitasDemo, type VisitaDemo } from "./agenda";
import { casaDemo, codigoCasa } from "./casas";
import { ID_DEMO, idAnuncio, idCasa, idCliente, type Reloj } from "./tiempo";

// Los 26 clientes de la demo y su Historia. Nombres inventados; los teléfonos son del rango +506 8800 00NN, que no
// existe, y los correos terminan en example.com.

type Moneda = "USD" | "CRC";
/** Días desde hoy (negativo), hora, qué fue, texto y quién lo anotó (si no se dice, la corredora). */
type Suceso = [dias: number, hora: number, tipo: TipoActividad, texto: string, autor?: "asistente"];

export interface ClienteDemo {
  nombre: string | null;
  email?: string;
  origen: "anuncio" | "referido" | "busqueda" | "whatsapp" | "otro" | "correo";
  anuncio?: number;
  etapa: Etapa;
  creado: Date;
  etapaDesde: Date;
  busca: Busca;
  notas?: string;
  /** Días desde hoy y qué hay que hacer. */
  seguimiento?: [dias: number, nota: string];
  motivo?: (typeof MOTIVOS_PERDIDA)[number];
  interes?: number;
  oferta?: [monto: number, moneda: Moneda];
  cierre?: { casa: number; precio: number; comision: number; moneda: Moneda; cuando: Date };
  historia: Suceso[];
}

export const telefonoCliente = (n: number) => `+506880000${String(n).padStart(2, "0")}`;
const titulo = (casa: number) => casaDemo(casa).titulo;
const oferta = (monto: number, moneda: Moneda, casa: number) => `Oferta de ${montoContable(monto, moneda)} por ${titulo(casa)}`;
const propuesta = (casa: number) => textoHistoria({ titulo: titulo(casa), codigo: codigoCasa(casa) });
const cerro = (casa: number, precio: number, comision: number, moneda: Moneda) =>
  casaDemo(casa).operacion === "alquiler"
    ? `Alquiló ${titulo(casa)} en ${montoContable(precio, moneda)} al mes · comisión ${montoContable(comision, moneda)}`
    : `Cerró ${titulo(casa)} en ${montoContable(precio, moneda)} · comisión ${montoContable(comision, moneda)}`;

/** Los clientes en orden de número (1 = +506 8800 0001). */
export function clientesDemo(r: Reloj): ClienteDemo[] {
  const k = cierresDemo(r);
  const cierre = (casa: number, precio: number, comision: number, moneda: Moneda, dias: number) => ({ casa, precio, comision, moneda, cuando: r.a(dias, 11, 30) });
  return [
    // 1–6: los de siempre y los que acaban de escribir.
    {
      nombre: "Laura Méndez", email: "laura.mendez@example.com", origen: "anuncio", anuncio: 1, etapa: "interesado", creado: r.a(-9, 9, 10), etapaDesde: r.a(-9, 9, 18),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Escazú", "Santa Ana"], presupuesto_max: 1300000, moneda: "USD", habitaciones: 4 },
      notas: "Viene de Estados Unidos con dos hijos; busca colegio bilingüe cerca.", interes: 1,
      historia: [
        [-8, 17.1, "llamada", "La llamé: le encantó la vista y quiere ir con su esposo"],
        [-4, 10.3, "nota", "Quieren decidir antes de que los niños empiecen clases."],
      ],
    },
    {
      nombre: "Robert Miller", email: "robert.miller@example.com", origen: "anuncio", anuncio: 1, etapa: "negociando", creado: r.a(-34, 14, 5), etapaDesde: r.a(-2, 15, 42),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Escazú"], presupuesto_max: 1150000, moneda: "USD", habitaciones: 3 },
      notas: "Habla solo inglés. Compra de contado; se jubila y se muda con la esposa.", interes: 1, oferta: [1100000, "USD"],
      seguimiento: [0, "Llamarlo por la oferta de $1.1M"],
      historia: [
        [-9, 12.2, "llamada", "Lo llamé: a la esposa le encantó la terraza; están sacando cuentas"],
        [-2, 15.6, "oferta", oferta(1100000, "USD", 1)],
        [-2, 15.7, "etapa", "Pasó a Negociando"],
      ],
    },
    {
      nombre: "Ana Solís", origen: "anuncio", anuncio: 2, etapa: "visita", creado: r.a(-21, 18, 20), etapaDesde: r.a(-10, 11, 25),
      busca: { operacion: "alquiler", tipo: "apartamento", zonas: ["Santa Ana"], presupuesto_max: 3000, moneda: "USD", habitaciones: 2 },
      notas: "Tiene un perro pequeño.", interes: 2,
      historia: [[-7, 9.5, "mensaje", "Le mandé las fotos de la cocina y el reglamento de mascotas"]],
    },
    { nombre: null, origen: "whatsapp", etapa: "nuevo", creado: r.hace(47), etapaDesde: r.hace(47), busca: { operacion: "venta", zonas: ["Belén"] }, historia: [] },
    { nombre: null, origen: "whatsapp", etapa: "nuevo", creado: r.hace(135), etapaDesde: r.hace(135), busca: { operacion: "venta", tipo: "casa", zonas: ["Lindora"] }, historia: [] },
    {
      nombre: "Karla Jiménez Ureña", origen: "whatsapp", etapa: "nuevo", creado: r.hace(214), etapaDesde: r.hace(214), interes: 8,
      busca: { operacion: "venta", tipo: "casa", zonas: ["Curridabat"], presupuesto_max: 190000000, moneda: "CRC" }, historia: [],
    },
    // 7–8: anotados a mano o por correo, sin chat.
    {
      nombre: "Steven Porras", origen: "otro", etapa: "nuevo", creado: r.a(-4, 14, 15), etapaDesde: r.a(-4, 14, 15), interes: 10,
      busca: { operacion: "alquiler", tipo: "local", zonas: ["Escazú"], presupuesto_max: 1400000, moneda: "CRC" },
      notas: "Panadería: necesita salida de humos y permiso de salud. Abre a las 5 a. m.", seguimiento: [1, "Enseñarle el local de Escazú"],
      historia: [
        [-4, 14.3, "nota", "Lo conocí en la feria de emprendedores. Busca local para una panadería."],
        [-1, 11, "llamada", "Lo llamé: quiere ver el local de Escazú esta semana"],
      ],
    },
    {
      nombre: "Natalia Quesada", email: "natalia.quesada@example.com", origen: "correo", etapa: "nuevo", creado: r.a(-3, 8, 15), etapaDesde: r.a(-3, 8, 15),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Santa Ana"] },
      historia: [[-3, 8.4, "correo", "Escribió por correo: busca casa en Santa Ana con jardín para los perros", "asistente"]],
    },
    // 9–14: interesados.
    {
      nombre: "Diego Araya Campos", email: "diego.araya@example.com", origen: "referido", etapa: "interesado", creado: r.a(-45, 10, 30), etapaDesde: r.a(-30, 16),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Santa Ana", "Lindora"], presupuesto_max: 1500000, moneda: "USD", habitaciones: 3 },
      notas: "Lo recomendó Carlos Umaña. Trabaja en Lindora; la esposa trabaja desde la casa.", interes: 7,
      historia: [
        [-30, 16, "etapa", "Pasó a Interesado"],
        [-30, 16.1, "nota", "La de Escazú les quedó grande. Quieren algo más cerca de la oficina de él."],
        [-14, 10.5, "llamada", "Lo llamé: siguen buscando, sin apuro"],
      ],
    },
    {
      nombre: "Sofía Brenes", origen: "anuncio", anuncio: 2, etapa: "interesado", creado: r.a(-26, 19, 40), etapaDesde: r.a(-16, 17),
      busca: { operacion: "alquiler", tipo: "apartamento", zonas: ["Santa Ana", "Escazú"], presupuesto_max: 3000, moneda: "USD", habitaciones: 2 },
      interes: 2, seguimiento: [-2, "Llamarla: no llegó a la visita y no ha contestado"],
      historia: [
        [-16, 17, "etapa", "Pasó a Interesado"],
        [-11, 9.2, "llamada", "La llamé: pidió disculpas, está cambiando de trabajo"],
      ],
    },
    {
      nombre: "Jorge Luis Céspedes", email: "jorge.cespedes@example.com", origen: "whatsapp", etapa: "interesado", creado: r.a(-19, 12, 10), etapaDesde: r.a(-19, 12, 20),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Curridabat", "San Pedro", "Tres Ríos"], presupuesto_max: 200000000, moneda: "CRC", habitaciones: 3 },
      notas: "Crédito aprobado con banco público. Primera casa.",
      historia: [[-10, 13.5, "correo", "Mandó por correo la carta de precalificación del banco", "asistente"]],
    },
    {
      nombre: "María de los Ángeles Fernández-Echeverría Montealegre viuda de Salvatierra", email: "maria.angeles.fernandez.echeverria@example.com",
      origen: "referido", etapa: "interesado", creado: r.a(-29, 15, 30), etapaDesde: r.a(-28, 9),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Escazú", "Santa Ana"], presupuesto_max: 1600000, moneda: "USD", habitaciones: 4 },
      notas: "Prefiere que la llamen en la mañana. Vende su casa de Los Yoses para comprar la nueva.", seguimiento: [6, "Llamarla: para esa fecha ya firmó la venta de su casa"],
      historia: [
        [-22, 10, "llamada", "La llamé: quiere un cuarto en la primera planta para la mamá"],
        [-1, 15.5, "nota", "No quiso ver la villa de Lindora: prefiere un condominio con menos casas."],
      ],
    },
    {
      nombre: "Emily Carter", email: "emily.carter@example.com", origen: "whatsapp", etapa: "interesado", creado: r.a(-40, 11, 15), etapaDesde: r.a(-40, 11, 30),
      busca: { operacion: "venta", tipo: "apartamento", zonas: ["Jacó", "Playa Hermosa"], presupuesto_max: 450000, moneda: "USD", habitaciones: 2 },
      notas: "Vive en Texas, habla poco español. Quiere alquilarlo por temporadas.", seguimiento: [3, "Mandarle lo nuevo que salga en Jacó"],
      historia: [[-20, 9.7, "correo", "Le mandé por correo la guía de gastos de compra para extranjeros"]],
    },
    {
      nombre: "Mauricio Vindas", origen: "busqueda", etapa: "interesado", creado: r.a(-62, 16, 45), etapaDesde: r.a(-34, 10),
      busca: { operacion: "venta", tipo: "lote", zonas: ["Ciudad Colón", "Piedades"], presupuesto_max: 350000, moneda: "USD" },
      interes: 3, seguimiento: [-4, "Mandarle el plano catastrado del lote"],
      historia: [
        [-34, 10, "etapa", "Pasó a Interesado"],
        [-34, 10.1, "nota", "Primero quiere vender el apartamento donde vive."],
      ],
    },
    // 15–17: con visita.
    {
      nombre: "Natalia Quesada", email: "natalia.quesada@example.com", origen: "whatsapp", etapa: "visita", creado: r.a(-16, 13, 5), etapaDesde: r.a(-13, 11, 24),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Santa Ana", "Río Oro", "Lindora"], presupuesto_max: 1100000, moneda: "USD", habitaciones: 3 },
      notas: "Dos perros grandes: el jardín es lo primero.", interes: 5,
      historia: [
        [-7, 10.4, "mensaje", propuesta(5)],
        [-5, 17.4, "llamada", "La llamé: quiere ver la de Río Oro con el esposo"],
      ],
    },
    {
      nombre: "Gustavo Rojas Mora", origen: "anuncio", anuncio: 1, etapa: "visita", creado: r.a(-27, 20, 10), etapaDesde: r.a(-22, 11, 22),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Escazú", "Guachipelín"], presupuesto_max: 1300000, moneda: "USD", habitaciones: 3 },
      notas: "Tiene un despacho: necesita oficina en la casa.", interes: 1,
      historia: [[-6, 12.1, "llamada", "Lo llamé: pidió disculpas y otra fecha para ver la casa"]],
    },
    {
      nombre: "Daniela Cordero", email: "daniela.cordero@example.com", origen: "whatsapp", etapa: "visita", creado: r.a(-3, 16, 2), etapaDesde: r.a(-3, 16, 30),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Curridabat"], presupuesto_max: 190000000, moneda: "CRC", habitaciones: 3 }, interes: 8,
      historia: [[-3, 16.6, "otro", "Pidió la visita desde el sitio web. Comentario: ¿Se puede financiar con banco público?", "asistente"]],
    },
    // 18–19: hablando de precio (con Robert, tres).
    {
      nombre: "Andrea Salazar", email: "andrea.salazar@example.com", origen: "referido", etapa: "negociando", creado: r.a(-8, 9, 40), etapaDesde: r.a(-3, 11, 10),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Curridabat", "Tres Ríos"], presupuesto_max: 180000000, moneda: "CRC", habitaciones: 3 },
      notas: "Compra con los papás. Crédito preaprobado por ₡120 millones; el resto lo tiene ahorrado.", interes: 8, oferta: [172000000, "CRC"],
      seguimiento: [0, "Llamarla con la respuesta del dueño"],
      historia: [
        [-4, 9.5, "llamada", "La llamé: ya lo conversó con los papás y quiere hacer una oferta"],
        [-3, 11, "oferta", oferta(172000000, "CRC", 8)],
        [-3, 11.1, "etapa", "Pasó a Negociando"],
        [-1, 17.5, "nota", "El dueño bajó a ₡180 millones. Falta darle la respuesta."],
      ],
    },
    {
      nombre: "Marco Vinicio Arce", email: "marco.arce@example.com", origen: "anuncio", anuncio: 3, etapa: "negociando", creado: r.a(-37, 8, 50), etapaDesde: r.a(-13, 10, 10),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Belén", "La Ribera", "Heredia"], presupuesto_max: 700000, moneda: "USD", habitaciones: 3 },
      notas: "Ya firmó la reserva. Falta la revisión del ingeniero.", interes: 4, oferta: [665000, "USD"],
      historia: [
        [-13, 10, "oferta", oferta(665000, "USD", 4)],
        [-13, 10.2, "etapa", "Pasó a Negociando"],
        [-12, 9.3, "nota", "El dueño aceptó. Reserva firmada, con la señal en fideicomiso."],
      ],
    },
    // 20–23: cerrados, cada uno en un mes distinto.
    {
      nombre: "Carlos Umaña", email: "carlos.umana@example.com", origen: "referido", etapa: "cerrado", creado: r.a(k.jaco - 34, 10, 25), etapaDesde: r.a(k.jaco, 11, 30),
      busca: { operacion: "venta", tipo: "apartamento", zonas: ["Jacó"], presupuesto_max: 400000, moneda: "USD", habitaciones: 2 },
      notas: "Compró a medias con el hermano. Recomienda mucho.", interes: 12, cierre: cierre(12, 372000, 18600, "USD", k.jaco),
      historia: [
        [k.jaco - 8, 15, "oferta", oferta(372000, "USD", 12)],
        [k.jaco - 8, 15.1, "etapa", "Pasó a Negociando"],
        [k.jaco, 11.5, "cierre", cerro(12, 372000, 18600, "USD")],
        [k.jaco + 30, 9.8, "llamada", "Lo llamé: todo bien con el apartamento. Me recomendó con un compañero."],
      ],
    },
    {
      nombre: "Paola Murillo", origen: "whatsapp", etapa: "cerrado", creado: r.a(k.barva - 38, 17, 10), etapaDesde: r.a(k.barva, 11, 30),
      busca: { operacion: "venta", tipo: "casa", zonas: ["Barva", "Heredia"], presupuesto_max: 100000000, moneda: "CRC", habitaciones: 3 },
      notas: "Primera casa, con bono y crédito.", interes: 9, cierre: cierre(9, 96000000, 4800000, "CRC", k.barva),
      historia: [
        [k.barva - 6, 14, "oferta", oferta(96000000, "CRC", 9)],
        [k.barva - 6, 14.1, "etapa", "Pasó a Negociando"],
        [k.barva, 11.5, "cierre", cerro(9, 96000000, 4800000, "CRC")],
      ],
    },
    {
      nombre: "Esteban Carranza", email: "esteban.carranza@example.com", origen: "referido", etapa: "cerrado", creado: r.a(k.apartamento - 32, 9, 5), etapaDesde: r.a(k.apartamento, 11, 30),
      busca: { operacion: "venta", tipo: "apartamento", zonas: ["Rohrmoser", "Sabana"], presupuesto_max: 260000, moneda: "USD", habitaciones: 2 },
      interes: 6, cierre: cierre(6, 248000, 12400, "USD", k.apartamento),
      historia: [
        [k.apartamento - 6, 16, "oferta", oferta(248000, "USD", 6)],
        [k.apartamento - 6, 16.1, "etapa", "Pasó a Negociando"],
        [k.apartamento, 11.5, "cierre", cerro(6, 248000, 12400, "USD")],
      ],
    },
    {
      nombre: "Valeria Montero", email: "valeria.montero@example.com", origen: "anuncio", anuncio: 6, etapa: "cerrado", creado: r.a(k.alquiler - 16, 12, 35), etapaDesde: r.a(k.alquiler, 11, 30),
      busca: { operacion: "alquiler", tipo: "casa", zonas: ["Escazú", "Guachipelín"], presupuesto_max: 3600, moneda: "USD", habitaciones: 3 },
      notas: "Contrato por tres años. La empresa paga el alquiler.", interes: 14, cierre: cierre(14, 3400, 3400, "USD", k.alquiler),
      historia: [
        [k.alquiler - 3, 10.5, "nota", "Entregó las referencias y la constancia de salario."],
        [k.alquiler, 11.5, "cierre", cerro(14, 3400, 3400, "USD")],
      ],
    },
    // 24–26: los que se perdieron.
    {
      nombre: "Randall Picado", origen: "whatsapp", etapa: "perdido", creado: r.a(-108, 10), etapaDesde: r.a(-70, 9, 30), motivo: "Compró con otro corredor",
      busca: { operacion: "venta", tipo: "casa", zonas: ["Escazú", "Belén"], presupuesto_max: 1200000, moneda: "USD" },
      historia: [[-70, 9.5, "etapa", "Pasó a Perdido: Compró con otro corredor"]],
    },
    {
      nombre: null, origen: "whatsapp", etapa: "perdido", creado: r.a(-57, 21, 5), etapaDesde: r.a(-38, 8, 40), motivo: "Ya no contesta",
      busca: { operacion: "alquiler", tipo: "apartamento", zonas: ["Santa Ana"] },
      historia: [[-38, 8.7, "etapa", "Pasó a Perdido: Ya no contesta"]],
    },
    {
      nombre: "Silvia Barquero", email: "silvia.barquero@example.com", origen: "busqueda", etapa: "perdido", creado: r.a(-87, 14, 20), etapaDesde: r.a(-60, 16), motivo: "No le alcanzó el dinero",
      busca: { operacion: "venta", tipo: "casa", zonas: ["Belén", "Heredia"], presupuesto_max: 520000, moneda: "USD", habitaciones: 3 },
      notas: "El banco le presta hasta $520.000. Avisarle si sale algo en ese precio.",
      historia: [[-60, 16, "etapa", "Pasó a Perdido: No le alcanzó el dinero"]],
    },
  ];
}

/** Filas de `contactos`. `movido`: último movimiento de cada uno (chat, Historia o creación). */
export function contactosDemo(r: Reloj, movido: (n: number) => Date) {
  return clientesDemo(r).map((c, i) => ({
    id: idCliente(i + 1),
    corredor_id: ID_DEMO,
    telefono: telefonoCliente(i + 1),
    nombre: c.nombre,
    email: c.email ?? null,
    origen: c.origen,
    anuncio_id: c.anuncio ? idAnuncio(c.anuncio) : null,
    notas: c.notas ?? null,
    etapa: c.etapa,
    etapa_at: c.etapaDesde.toISOString(),
    busca: c.busca,
    seguimiento_fecha: c.seguimiento ? r.fecha(c.seguimiento[0]) : null,
    seguimiento_nota: c.seguimiento?.[1] ?? null,
    motivo_perdida: c.motivo ?? null,
    propiedad_interes_id: c.interes ? idCasa(c.interes) : null,
    oferta_monto: c.oferta?.[0] ?? null,
    oferta_moneda: c.oferta?.[1] ?? "USD",
    cierre_propiedad_id: c.cierre ? idCasa(c.cierre.casa) : null,
    cierre_precio: c.cierre?.precio ?? null,
    cierre_comision: c.cierre?.comision ?? null,
    cierre_moneda: c.cierre?.moneda ?? "USD",
    cierre_at: c.cierre?.cuando.toISOString() ?? null,
    created_at: c.creado.toISOString(),
    updated_at: movido(i + 1).toISOString(),
  }));
}

/** Lo que deja una visita en la Historia, con las mismas palabras que usa el panel. */
function deVisita(v: VisitaDemo): { texto: string; cuando: Date } | null {
  const casa = titulo(v.casa);
  const despues = new Date(v.fin.getTime() + 25 * 60_000);
  if (v.estado === "realizada") return { texto: `Fue a ver la casa ${casa}`, cuando: despues };
  if (v.estado === "no_asistio") return { texto: `No llegó a la visita a ${casa}`, cuando: despues };
  if (v.estado === "cancelada") return { texto: `Visita a ${casa} del ${cuandoEs(v.inicio)} cancelada`, cuando: new Date(v.inicio.getTime() - 3 * 3_600_000) };
  return { texto: `Visita agendada a ${casa} para el ${cuandoEs(v.inicio)}`, cuando: new Date(v.creada.getTime() + 60_000) };
}

/** Filas de `actividades`, por cliente y de la más vieja a la más nueva (la base anota con cada una el último movimiento). */
export function actividadesDemo(r: Reloj) {
  const visitas = visitasDemo(r).filter((v) => v.n <= 34);
  return clientesDemo(r).map((c, i) => {
    const propias = c.historia.map(([dias, hora, tipo, texto, autor]) => ({ tipo, texto, autor: autor ?? ("corredor" as const), cuando: r.a(dias, Math.floor(hora), Math.round((hora % 1) * 60)) }));
    const deAgenda = visitas.filter((v) => v.cliente === i + 1).flatMap((v) => {
      const d = deVisita(v);
      return d ? [{ tipo: "visita" as const, texto: d.texto, autor: "corredor" as const, cuando: d.cuando }] : [];
    });
    return [...propias, ...deAgenda]
      .sort((x, y) => x.cuando.getTime() - y.cuando.getTime())
      .map((a) => ({ corredor_id: ID_DEMO, contacto_id: idCliente(i + 1), tipo: a.tipo, texto: a.texto, autor: a.autor, created_at: a.cuando.toISOString() }));
  });
}
