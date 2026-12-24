import { describe, expect, it } from "vitest";
import { trabajoDeSemana } from "@/lib/panel/inicio-reglas";
import {
  comoSalio,
  contarPatty,
  cuantoCambioLaEspera,
  duracion,
  esperasDe,
  hechosDe,
  leerPeriodoCerebro,
  listasDe,
  mediana,
  porDia,
  preguntasDe,
  rangoCerebro,
  sinCambios,
  type MensajeConTexto,
} from "@/lib/panel/cerebro-cifras";

// Qué hizo la asistente y qué tan bien, contado de sus mensajes. Hora de Costa Rica (UTC-6).

const ZONA = "America/Costa_Rica";
const AHORA = new Date("2026-12-23T18:00:00Z"); // miércoles 23, mediodía

let n = 0;
const m = (cuando: string, parte: Partial<MensajeConTexto> = {}): MensajeConTexto => ({
  id: `m${++n}`,
  conversacion_id: "c1",
  created_at: new Date(cuando).toISOString(),
  direccion: "saliente",
  autor: "asistente",
  tipo: "texto",
  contenido: "Hola",
  intencion: null,
  estado_borrador: null,
  estado_entrega: null,
  cliente: { nombre: "Laura", telefono: "+50688880000" },
  ...parte,
});
const cliente = (cuando: string, parte: Partial<MensajeConTexto> = {}) => m(cuando, { direccion: "entrante", autor: "cliente", ...parte });

describe("Los periodos", () => {
  it("7 días cuenta hoy completo y se compara con los 7 anteriores a la misma hora", () => {
    const r = rangoCerebro("7", AHORA, ZONA);
    expect(r.desde.toISOString()).toBe("2026-12-17T06:00:00.000Z");
    expect(r.antes.desde.toISOString()).toBe("2026-12-10T06:00:00.000Z");
    expect(r.antes.hasta.toISOString()).toBe("2026-12-16T18:00:00.000Z");
    expect(r.contra).toBe("los 7 días anteriores");
  });

  it("30 días y este mes son los de los reportes", () => {
    expect(rangoCerebro("30", AHORA, ZONA).desde.toISOString()).toBe("2026-11-24T06:00:00.000Z");
    const mes = rangoCerebro("mes", AHORA, ZONA);
    expect(mes.desde.toISOString()).toBe("2026-12-01T06:00:00.000Z");
    expect(mes.contra).toBe("los mismos días de noviembre");
  });

  it("uno que no existe es el de 7 días, como el Inicio", () => {
    expect(["7", "30", "mes", "90", undefined, ["30"]].map(leerPeriodoCerebro)).toEqual(["7", "30", "mes", "7", "7", "7"]);
  });
});

describe("Cómo salió cada mensaje", () => {
  it("solo cuenta lo que escribió ella", () => {
    const con = (estado_borrador: string | null) => comoSalio(m("2026-12-23T12:00:00Z", { estado_borrador }));
    expect([null, "aprobado", "corregido", "descartado", "pendiente"].map(con)).toEqual(["sola", "igual", "corregida", "no_mandada", "espera"]);
    expect(comoSalio(m("2026-12-23T12:00:00Z", { autor: "corredor" }))).toBeNull();
    expect(comoSalio(m("2026-12-23T12:00:00Z", { autor: "sistema" }))).toBeNull();
    expect(comoSalio(cliente("2026-12-23T12:00:00Z"))).toBeNull();
  });
});

describe("Las cuentas del periodo", () => {
  const tramo = rangoCerebro("7", AHORA, ZONA);
  const lista = [
    m("2026-12-23T13:00:00Z", { estado_borrador: "aprobado" }),
    m("2026-12-22T13:00:00Z", { estado_borrador: "corregido" }),
    m("2026-12-22T14:00:00Z", { estado_borrador: "descartado" }),
    m("2026-12-22T15:00:00Z", { estado_borrador: "pendiente" }),
    m("2026-12-21T15:00:00Z"),
    m("2026-12-21T16:00:00Z", { estado_entrega: "fallido" }),
    m("2026-12-21T17:00:00Z", { autor: "sistema" }),
    m("2026-12-01T17:00:00Z", { estado_borrador: "aprobado" }),
    cliente("2026-12-21T18:00:00Z", { intencion: "pasar_a_corredor" }),
    cliente("2026-12-21T19:00:00Z", { intencion: "consulta_propiedad" }),
  ];

  it("contestó: lo que salió y le llegó; cada una cuenta en un solo lugar", () => {
    expect(contarPatty(lista, tramo)).toMatchObject({ contestados: 3, solas: 1, iguales: 1, corregidas: 1, noMandadas: 1, noLlegaron: 1, paso: 1, revisadas: 3 });
  });

  it("cada cifra abre justo la lista de lo que contó, también si algo no le llegó al cliente", () => {
    const con = [...lista, m("2026-12-20T15:00:00Z", { estado_borrador: "aprobado", estado_entrega: "fallido" }), m("2026-12-20T16:00:00Z", { estado_borrador: "corregido", estado_entrega: "fallido" }), m("2026-12-20T17:00:00Z", { estado_borrador: "pendiente", estado_entrega: "fallido" })];
    const c = contarPatty(con, tramo);
    const en = (que: string) => hechosDe(con, [], tramo).filter((h) => listasDe(h).includes(que)).length;
    expect({ contesto: en("contesto"), sola: en("sola"), igual: en("igual"), corregida: en("corregida"), no_mandada: en("no_mandada"), no_llego: en("no_llego"), paso: en("paso") }).toEqual({
      contesto: c.contestados,
      sola: c.solas,
      igual: c.iguales,
      corregida: c.corregidas,
      no_mandada: c.noMandadas,
      no_llego: c.noLlegaron,
      paso: c.paso,
    });
    expect(c.noLlegaron).toBe(3);
  });

  it("los 7 días dan el mismo número que «Lo que hizo» del Inicio", () => {
    const deInicio = trabajoDeSemana({ mensajes: lista.filter((x) => ["sola", "igual", "corregida"].includes(comoSalio(x) ?? "") && x.estado_entrega !== "fallido").map((x) => x.created_at), citasCreadas: [], clientes: [] }, AHORA, ZONA);
    expect(contarPatty(lista, tramo).contestados).toBe(deInicio.mensajes);
  });

  it("por día: cada columna suma lo contestado ese día y los días sin nada salen en 0", () => {
    const g = porDia(lista, tramo, ZONA);
    expect(g.casillas).toHaveLength(7);
    expect(g.casillas.at(-1)).toMatchObject({ clave: "2026-12-23", iguales: 1, corregidas: 0, solas: 0 });
    expect(g.casillas.reduce((s, c) => s + c.iguales + c.corregidas + c.solas, 0)).toBe(3);
  });

  it("de qué preguntan: solo mensajes de clientes, del más al menos", () => {
    expect(preguntasDe(lista, tramo).map((x) => [x.clave, x.cuantas])).toEqual([
      ["consulta_propiedad", 1],
      ["pasar_a_corredor", 1],
    ]);
  });

  it("«Otra cosa» va al final aunque sea lo que más hubo: no dice de qué preguntan", () => {
    const varias = [...["otro", "otro", "otro"].map((intencion) => cliente("2026-12-22T15:00:00Z", { intencion })), cliente("2026-12-22T15:00:00Z", { intencion: "agendar_visita" })];
    expect(preguntasDe(varias, tramo).map((x) => [x.clave, x.cuantas])).toEqual([
      ["agendar_visita", 1],
      ["otro", 3],
    ]);
  });
});

describe("Cuánto tarda en contestar", () => {
  const tramo = rangoCerebro("7", AHORA, ZONA);

  it("cuenta desde el primer mensaje sin respuesta, no desde el último", () => {
    const r1 = m("2026-12-22T15:10:00Z");
    const lista = [cliente("2026-12-22T15:00:00Z"), cliente("2026-12-22T15:08:00Z"), r1, m("2026-12-22T15:11:00Z", { tipo: "imagen" })];
    const e = esperasDe(lista);
    expect(e.get(r1.id)).toBe(10 * 60_000);
    expect(e.size).toBe(1);
  });

  it("si contestó el corredor no es de ella, y lo del sistema no contesta", () => {
    const tarde = m("2026-12-22T17:00:00Z");
    const lista = [
      cliente("2026-12-22T15:00:00Z"),
      m("2026-12-22T15:05:00Z", { autor: "corredor" }),
      cliente("2026-12-22T16:00:00Z"),
      m("2026-12-22T16:01:00Z", { autor: "sistema" }),
      m("2026-12-22T16:02:00Z", { estado_borrador: "descartado" }),
      m("2026-12-22T16:03:00Z", { estado_entrega: "fallido" }),
      tarde,
    ];
    expect([...esperasDe(lista)]).toEqual([[tarde.id, 60 * 60_000]]);
  });

  it("no mezcla chats", () => {
    const suya = m("2026-12-22T15:30:00Z", { conversacion_id: "c2" });
    const e = esperasDe([cliente("2026-12-22T15:00:00Z"), cliente("2026-12-22T15:20:00Z", { conversacion_id: "c2" }), suya]);
    expect([...e]).toEqual([[suya.id, 10 * 60_000]]);
  });

  it("la mitad de las veces tarda menos; lo de más de un día va aparte", () => {
    const lista = [
      ...[4, 10, 40].flatMap((min, i) => [cliente(`2026-12-2${i}T15:00:00Z`, { conversacion_id: `c${i}` }), m(new Date(Date.parse(`2026-12-2${i}T15:00:00Z`) + min * 60_000).toISOString(), { conversacion_id: `c${i}` })]),
      cliente("2026-12-18T15:00:00Z", { conversacion_id: "lento" }),
      m("2026-12-20T15:00:00Z", { conversacion_id: "lento" }),
    ];
    expect(contarPatty(lista, tramo).tarda).toEqual({ mitad: 10 * 60_000, veces: 3, masDeUnDia: 1 });
    expect(contarPatty([], tramo).tarda).toEqual({ mitad: null, veces: 0, masDeUnDia: 0 });
  });

  it("mediana y cómo se dice", () => {
    expect(mediana([])).toBeNull();
    expect(mediana([3, 1])).toBe(2);
    const min = (x: number) => duracion(x * 60_000);
    expect([0.4, 1, 14.4, 60, 125, 60 * 26].map(min)).toEqual(["menos de 1 min", "1 min", "14 min", "1 h", "2 h 5 min", "1 día"]);
  });

  it("contra el tramo anterior dice cuánto más rápido o más lento", () => {
    const M = 60_000;
    expect(cuantoCambioLaEspera(10 * M, 25 * M, "antes")).toEqual({ texto: "15 min más rápido", tono: "bien", contra: "que antes" });
    expect(cuantoCambioLaEspera(90 * M, 30 * M, "antes")).toMatchObject({ texto: "1 h más lento", tono: "mal" });
    expect(cuantoCambioLaEspera(10 * M, 10.3 * M, "antes")).toMatchObject({ texto: "igual", tono: "igual" });
    expect(cuantoCambioLaEspera(10 * M, null, "antes")).toBeNull();
  });
});

describe("Qué tan bien le fue", () => {
  it("con pocas dice cuántas, sin porcentaje", () => {
    expect(sinCambios({ iguales: 3, corregidas: 1, noMandadas: 1 })).toEqual({ pct: null, revisadas: 5, texto: "3 de 5", pocas: true });
    expect(sinCambios({ iguales: 0, corregidas: 0, noMandadas: 0 })).toEqual({ pct: null, revisadas: 0, texto: "Ninguna", pocas: true });
  });
  it("con 15 o más ya dice el porcentaje, igual que «¿Lista para contestar sola?»", () => {
    expect(sinCambios({ iguales: 42, corregidas: 5, noMandadas: 3 })).toEqual({ pct: 84, revisadas: 50, texto: "42 de 50", pocas: false });
  });
});

describe("La lista de lo que hizo", () => {
  const tramo = rangoCerebro("7", AHORA, ZONA);
  it("cada respuesta con lo que le dijeron antes y lo que tardó; lo nuevo primero", () => {
    const r = m("2026-12-22T15:10:00Z", { contenido: "Sí, sigue disponible.", estado_borrador: "aprobado" });
    const lista = [cliente("2026-12-22T15:00:00Z", { contenido: "¿Está disponible?", intencion: "consulta_propiedad" }), r, cliente("2026-12-23T15:00:00Z", { contenido: "Quiero ofrecer menos", intencion: "pasar_a_corredor" })];
    const citas = [{ id: "v1", created_at: "2026-12-22T16:00:00Z", inicio: "2026-12-24T16:00:00Z", estado: "agendada", conversacion_id: "c1", cliente: null, casa: "Casa en Escazú" }];
    const hechos = hechosDe(lista, citas, tramo);
    expect(hechos.map((h) => h.que)).toEqual(["paso", "visita", "igual"]);
    expect(hechos[2]).toMatchObject({ id: r.id, dijo: "¿Está disponible?", texto: "Sí, sigue disponible.", tardo: 10 * 60_000, contesto: true });
    expect(hechos[0]).toMatchObject({ dijo: "Quiero ofrecer menos", texto: "", contesto: false });
  });

  it("lo de antes del periodo no sale, pero sí lo que le habían dicho antes", () => {
    const vieja = m("2026-12-16T15:00:00Z");
    const lista = [vieja, cliente("2026-12-16T23:00:00Z", { contenido: "¿Y el precio?" }), m("2026-12-17T14:00:00Z")];
    const hechos = hechosDe(lista, [], tramo);
    expect(hechos).toHaveLength(1);
    expect(hechos[0]).toMatchObject({ dijo: "¿Y el precio?" });
  });

  it("una foto o una nota de voz se leen como en la lista de chats, sin asteriscos ni renglones", () => {
    const lista = [
      cliente("2026-12-22T15:00:00Z", { tipo: "imagen", contenido: null }),
      m("2026-12-22T15:01:00Z", { contenido: "*Hola*\n\nQué linda sala." }),
      cliente("2026-12-22T15:02:00Z", { tipo: "audio", contenido: "Nota de voz: ¿a qué hora?" }),
      m("2026-12-22T15:03:00Z"),
    ];
    const [segunda, primera] = hechosDe(lista, [], tramo);
    expect(primera).toMatchObject({ dijo: "Foto", texto: "Hola Qué linda sala." });
    expect(segunda!.dijo).toBe("Nota de voz: ¿a qué hora?");
  });
});
