import { etiquetaHorario } from "../../agenda/formato";
import { ID_DEMO, ZONA_DEMO, idCasa, idChat, idCliente, idVisita, type Reloj } from "./tiempo";

// Agenda de la demo: horario, dos bloqueos y 40 visitas (29 ya pasaron, 3 son de hoy, 2 de mañana y 6 de las próximas
// dos semanas). Nunca se enciman y todas caen dentro del horario, sea cual sea el día en que se rehace la demo.

export type EstadoVisita = "agendada" | "confirmada" | "cancelada" | "realizada" | "no_asistio";

export interface VisitaDemo {
  n: number;
  cliente: number;
  casa: number;
  inicio: Date;
  fin: Date;
  estado: EstadoVisita;
  creada: Date;
  notas: string | null;
}

/** Lunes a sábado, mañana y tarde; el domingo, solo en la mañana. */
export const HORARIO: { dia: number; de: string; a: string }[] = [
  ...[1, 2, 3, 4, 5, 6].flatMap((dia) => [
    { dia, de: "08:00", a: "12:00" },
    { dia, de: "13:00", a: "17:00" },
  ]),
  { dia: 0, de: "08:00", a: "13:00" },
];

/**
 * Fechas de los cuatro cierres, en días desde hoy (negativos): cada uno en un mes distinto de los últimos seis. En los
 * primeros dos días del mes se corren un mes hacia atrás, para que ninguno quede en el futuro.
 */
export function cierresDemo(r: Reloj) {
  const base = r.hoy >= 3 ? 0 : 1;
  return {
    alquiler: r.delMes(base, base === 0 ? Math.min(9, r.hoy - 1) : 9),
    apartamento: r.delMes(1 + base, 11),
    barva: r.delMes(2 + base, 18),
    jaco: r.delMes(4, 14),
  };
}

type Pasada = [n: number, cliente: number, casa: number, dias: number, hora: number, estado: EstadoVisita, notas?: string];

/** Todas las visitas, en orden de número. */
export function visitasDemo(r: Reloj): VisitaDemo[] {
  const k = cierresDemo(r);
  const pasadas: Pasada[] = [
    // De quienes ya cerraron: en relación con el día del cierre.
    [1, 20, 12, 26 - k.jaco, 16, "realizada", "Le gustó la salida a la playa. Pidió ver los números del alquiler."],
    [2, 20, 12, 12 - k.jaco, 16, "realizada", "Segunda visita con el hermano, que pone la mitad."],
    [3, 21, 9, 30 - k.barva, 16, "cancelada", "Llovió muy fuerte y pidió pasarla."],
    [4, 21, 9, 26 - k.barva, 16, "realizada"],
    [5, 21, 9, 11 - k.barva, 16, "realizada", "Fue con el perito del banco."],
    [6, 22, 6, 24 - k.apartamento, 16, "realizada", "Le encantó el piso de madera."],
    [7, 22, 6, 9 - k.apartamento, 16, "realizada"],
    [8, 23, 14, 10 - k.alquiler, 16, "realizada"],
    [9, 23, 14, 5 - k.alquiler, 16, "realizada", "Midió la sala para sus muebles."],
    // De quienes se perdieron.
    [10, 24, 1, 101, 9, "cancelada"],
    [11, 24, 1, 96, 9, "realizada", "Le pareció lejos del trabajo."],
    [12, 24, 4, 84, 14.5, "realizada"],
    [13, 25, 2, 52, 10.5, "no_asistio", "Esperé veinte minutos en la entrada."],
    [14, 25, 2, 47, 10.5, "cancelada"],
    [15, 26, 4, 82, 13, "no_asistio"],
    [16, 26, 4, 75, 13, "realizada", "Le gustó mucho, pero el banco le presta menos de lo que pensaba."],
    // De quienes siguen buscando.
    [17, 2, 1, 24, 9, "realizada", "Preguntó por la antigüedad del techo y la bomba de la piscina."],
    [18, 2, 1, 10, 9, "realizada", "Volvió con la esposa. Muy interesados."],
    [19, 18, 8, 6, 14.5, "realizada", "Llevó a los papás. Les gustó la cocina."],
    [20, 19, 4, 30, 10.5, "realizada"],
    [21, 19, 4, 18, 10.5, "realizada", "Tomó medidas de la terraza."],
    [22, 16, 1, 20, 13, "no_asistio", "Avisó tarde que se le complicó el trabajo."],
    [23, 16, 1, 1, 10.5, "confirmada", "Viene con la esposa. Interesa la oficina de abajo."],
    [24, 15, 1, 11, 14.5, "realizada", "Bonita, pero buscan algo más nuevo y más barato."],
    [25, 3, 2, 8, 9, "cancelada", "Tenía cita con el veterinario. Pidió otra fecha."],
    [26, 9, 1, 33, 13, "realizada", "Muy grande para ellos dos."],
    [27, 10, 2, 17, 14.5, "no_asistio"],
    [28, 14, 3, 50, 9, "realizada", "Pidió el plano catastrado."],
    [29, 14, 3, 36, 9, "realizada", "Fue con el arquitecto."],
  ];
  // Las de hoy: en domingo solo hay horario en la mañana.
  const [h1, h2, h3] = r.semana(0) === 0 ? [8, 10, 11.5] : [8, 14, 16];
  const siguientes: [n: number, cliente: number, casa: number, dias: number, hora: number, estado: EstadoVisita, creadaHace: number, notas?: string][] = [
    [30, 17, 8, 0, h1, "confirmada", 3, "Pidió la visita desde el sitio web. Trabaja cerca de Plaza del Sol."],
    [31, 15, 5, 0, h2, "confirmada", 4, "Va con el esposo. Llevar el plano y la lista de acabados."],
    [32, 2, 1, 0, h3, "agendada", 2, "Quiere revisar la bomba de la piscina con un técnico."],
    [33, 3, 2, 1, 9, "confirmada", 5, "Lleva a la perrita para que la conozca el administrador."],
    [34, 19, 4, 1, 11, "agendada", 2, "Revisión con el ingeniero antes de firmar."],
    [35, 18, 8, r.habil(3), 10, "confirmada", 2, "Va el perito del banco a hacer el avalúo."],
    [36, 16, 5, r.habil(3), 14, "agendada", 2, "Compara esta con la de Escazú."],
    [37, 23, 14, r.habil(4), 9, "confirmada", 3, "Entrega de llaves e inventario."],
    [38, 17, 8, r.habil(6), 14, "agendada", 2, "Segunda visita: viene con la mamá."],
    // A propósito queda muy pegada a la anterior: Curridabat y Escazú, con 15 minutos en medio.
    [39, 16, 1, r.habil(6), 15.25, "agendada", 2, "Quiere medir la oficina."],
    [40, 2, 1, r.habil(8), 10, "agendada", 2, "Viene con su arquitecto."],
  ];
  const cita = (n: number, cliente: number, casa: number, dias: number, hora: number, estado: EstadoVisita, creada: Date, notas?: string): VisitaDemo => {
    const inicio = r.a(dias, Math.floor(hora), Math.round((hora % 1) * 60));
    return { n, cliente, casa, inicio, fin: new Date(inicio.getTime() + 60 * 60_000), estado, creada, notas: notas ?? null };
  };
  return [
    ...pasadas.map(([n, cliente, casa, dias, hora, estado, notas]) => cita(n, cliente, casa, r.atras(dias), hora, estado, r.a(-dias - 2, 11, n), notas)),
    ...siguientes.map(([n, cliente, casa, dias, hora, estado, creadaHace, notas]) => cita(n, cliente, casa, dias, hora, estado, r.a(-creadaHace, 16, n), notas)),
  ];
}

/** "jueves 24 de diciembre, 10:00 a. m.": como la escribe el panel. */
export const cuandoEs = (fecha: Date) => etiquetaHorario(fecha, ZONA_DEMO);

/** Hora libre que la asistente le propone a Diego (cliente 9) en un borrador por aprobar. */
export function horaPropuesta(r: Reloj) {
  const inicio = r.a(r.habil(4), 11);
  return { inicio, fin: new Date(inicio.getTime() + 60 * 60_000) };
}

/** Filas de `citas`. `conChat` dice qué clientes tienen conversación. */
export function citasDemo(r: Reloj, conChat: ReadonlySet<number>) {
  return visitasDemo(r).map((v) => {
    const vispera = new Date(v.inicio.getTime() - 23 * 3_600_000);
    const conRecordatorio = v.estado !== "cancelada" && v.estado !== "agendada" && vispera.getTime() < r.ahora;
    return {
      id: idVisita(v.n),
      corredor_id: ID_DEMO,
      contacto_id: idCliente(v.cliente),
      conversacion_id: conChat.has(v.cliente) ? idChat(v.cliente) : null,
      propiedad_id: idCasa(v.casa),
      inicio: v.inicio.toISOString(),
      fin: v.fin.toISOString(),
      estado: v.estado,
      recordatorio_enviado_at: conRecordatorio ? vispera.toISOString() : null,
      notas: v.notas,
      created_at: v.creada.toISOString(),
    };
  });
}

/** Una tarde ocupada esta semana o la otra y dos días de viaje más adelante. */
export function bloqueosDemo(r: Reloj) {
  const tarde = r.habil(2);
  return [
    { corredor_id: ID_DEMO, inicio: r.a(tarde, 13).toISOString(), fin: r.a(tarde, 17).toISOString(), motivo: "Cita médica de mi mamá" },
    { corredor_id: ID_DEMO, inicio: r.a(r.habil(9), 0).toISOString(), fin: r.a(r.habil(10) + 1, 0).toISOString(), motivo: "Viaje con la familia" },
  ];
}
