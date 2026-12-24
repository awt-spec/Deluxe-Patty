import { describe, expect, it } from "vitest";
import { lineaAhora, momentoDelDia } from "../lib/agenda/formato";
import { respuestaPattyDemo } from "../lib/asistente/cerebro-demo";
import { contextoPatty } from "../lib/panel/patty";
import { quienesEsperan } from "../lib/panel/patty-hoy";

const CR = "America/Costa_Rica";
const SIN_OFERTAS = { cuentan: 0, ventas: { USD: 0, CRC: 0 }, rentas: { USD: 0, CRC: 0 } };

describe("momento del día", () => {
  it("madrugada, tarde y noche según la hora local", () => {
    expect(momentoDelDia(new Date("2026-11-18T11:34:00Z"), CR)).toBe("madrugada"); // 5:34 CR
    expect(momentoDelDia(new Date("2026-11-18T20:00:00Z"), CR)).toBe("tarde"); // 14:00
    expect(momentoDelDia(new Date("2026-11-19T03:00:00Z"), CR)).toBe("noche"); // 21:00
    expect(momentoDelDia(new Date("2026-11-18T15:00:00Z"), CR)).toBe("mañana"); // 9:00
  });
  it("respeta la zona", () => {
    const t = new Date("2026-11-18T11:34:00Z");
    expect(momentoDelDia(t, "UTC")).toBe("mañana");
    expect(lineaAhora(t, "Europe/Madrid")).toContain("(tarde)");
  });
  it("la línea Ahora trae día, año, hora y momento", () => {
    expect(lineaAhora(new Date("2026-11-18T11:34:00Z"), CR)).toBe(
      "Ahora: miércoles 18 de noviembre de 2026, 5:34 a. m. (madrugada), hora de Costa Rica.",
    );
  });
});

describe("contexto de Patty", () => {
  it("incluye la línea Ahora y la demo usa la fecha de hoy", async () => {
    const corredor = { id: "c1", nombre_contacto: "Pati", zona_horaria: CR, zona_base: null } as never;
    const vacio = { data: [], error: null };
    const q: Record<string, unknown> = {};
    const cadena: unknown = new Proxy(q, { get: (_t, k) => (k === "then" ? (f: (v: unknown) => unknown) => f(vacio) : () => cadena) });
    const db = { from: () => cadena } as never;
    const deps = { repo: { datosPlan: async () => ({ ofertas: SIN_OFERTAS }), propiedadesActivas: async () => [] }, ahora: () => new Date() } as never;
    const ctx = await contextoPatty(deps, db, corredor, new Date("2026-11-18T11:34:00Z"));
    expect(ctx).toContain("Ahora: miércoles 18 de noviembre de 2026, 5:34 a. m. (madrugada), hora de Costa Rica.");
    const demo = respuestaPattyDemo(ctx, "qué tengo hoy");
    expect(demo).toContain("miércoles 18 de noviembre");
    expect(demo).not.toContain("Buenos días");
  });
});

// Falla 10 del informe: la demo cortaba el plan en la primera línea vacía (la que va tras el saludo) y siempre decía "no veo nada pendiente".
describe("la demo cuenta el plan de verdad", () => {
  const corredor = { id: "c1", nombre_contacto: "Pati", zona_horaria: CR, zona_base: null } as never;
  const cliente = { nombre: "Laura Ficticia", telefono: "+50600000001" };
  const plan = {
    citasHoy: [{ inicio: new Date("2026-11-18T16:00:00Z"), fin: new Date("2026-11-18T17:00:00Z"), cliente: cliente.nombre, propiedad: "Casa Escazú", zona: "Escazú", estado: "confirmada" }],
    citasManana: 0,
    borradoresPendientes: 2,
    conversacionesEscaladas: ["Diego Ficticio"],
    seguimientos: [{ cliente: "Marta Ficticia", nota: "Preguntarle por la oferta" }],
    seguimientosTotal: 1,
    sinRespuesta: [],
    visitasSinResultado: [],
    ofertas: SIN_OFERTAS,
  };
  const ahora = new Date("2026-11-18T14:00:00Z");
  const contexto = async (datos: object) => {
    const vacio = { data: [], error: null };
    const cadena: unknown = new Proxy({}, { get: (_t, k) => (k === "then" ? (f: (v: unknown) => unknown) => f(vacio) : () => cadena) });
    const deps = { repo: { datosPlan: async () => datos, propiedadesActivas: async () => [] }, ahora: () => ahora } as never;
    return contextoPatty(deps, { from: () => cadena } as never, corredor, ahora);
  };

  it("«¿Qué tengo hoy?» trae las visitas, las llamadas y lo que espera, y nada de lo que sigue en el contexto", async () => {
    const r = respuestaPattyDemo(await contexto(plan), "¿Qué tengo hoy?");
    expect(r).not.toContain("no veo nada pendiente");
    for (const nombre of ["Laura Ficticia", "Marta Ficticia", "Diego Ficticio"]) expect(r).toContain(nombre);
    expect(r).toContain("### Visitas de hoy (1)");
    for (const otra of ["Casas activas", "Visitas de los próximos 7 días", "Buenos días", "¿Tienes algún compromiso"]) expect(r).not.toContain(otra);
    // El formato de WhatsApp (*así* y _así_) no se ve crudo en el chat.
    expect(r).not.toMatch(/(^|\s)_|[^*]\*[^*\s][^*\n]*[^*]\*([^*]|$)/m);
  });

  it("«¿A quién debería llamar?» contesta con las llamadas y quién espera, sin las visitas", async () => {
    const r = respuestaPattyDemo(await contexto(plan), "¿A quién debería llamar?");
    expect(r).toContain("Marta Ficticia (Preguntarle por la oferta)");
    expect(r).toContain("Diego Ficticio");
    expect(r).not.toContain("Laura Ficticia");
    const vacio = respuestaPattyDemo(await contexto({ ...plan, borradoresPendientes: 0, conversacionesEscaladas: [], seguimientos: [], seguimientosTotal: 0 }), "¿A quién llamo?");
    expect(vacio).toContain("no tienes llamadas pendientes");
  });

  // El plan del día solo cuenta las respuestas por aprobar: faltaban los que escribieron y nadie les ha contestado.
  it.each(["¿Quién me espera?", "¿Por dónde empiezo hoy?"])("«%s» nombra a cada cliente que espera, los mismos del menú", async (pregunta) => {
    const esperan = quienesEsperan([
      { clave: "a", tipo: "respuesta", urgencia: "ya", titulo: "Respuesta lista para Rosa Ficticia", cuando: "hace 3 h", href: "/panel/conversaciones/1", accion: "Revisar" },
      { clave: "b", tipo: "sin_contestar", urgencia: "ya", titulo: "Juan Ficticio escribió y nadie le ha contestado", cuando: "ayer", href: "/panel/conversaciones/2", accion: "Contestar" },
    ]);
    const contextoDe = async (datos: object) => (await contexto(datos)).replace("Clientes que esperan respuesta ahora: ninguno.", esperan);
    const r = respuestaPattyDemo(await contextoDe({ ...plan, dudasPendientes: 4 }), pregunta);
    expect(r).toContain("### Te esperan (2)\n• Respuesta lista para Rosa Ficticia (hace\u00a03\u00a0h)\n• Juan Ficticio escribió y nadie le ha contestado (ayer)\n• 4 preguntas que no supe contestar");
    expect(r).not.toContain("por aprobar");
    // Si pregunta por los que esperan, van primero.
    expect(r.indexOf("### Te esperan") < r.indexOf("### Para hoy")).toBe(pregunta.includes("espera"));
    // También cuando el plan no trae nada que espere.
    expect(respuestaPattyDemo(await contextoDe({ ...plan, borradoresPendientes: 0, conversacionesEscaladas: [] }), pregunta)).toContain("### Te esperan (2)\n• Respuesta lista para Rosa Ficticia");
  });

  it("«¿Cómo va el mes?» contesta con las cifras del negocio", async () => {
    const r = respuestaPattyDemo(await contexto(plan), "¿Cómo va el mes?");
    expect(r).toContain("- **Ganado este mes (noviembre):** sin cierres.");
    expect(r).toContain("[Resultados](/panel/negocio)");
    expect(r).not.toContain("está en cero");
  });

  it.each(["¿Cuánto gané?", "¿Cuánto ganó la oficina?", "dime mi comisión", "¿cuántas comisiones llevo?"])("«%s» también son las cifras del negocio", (pregunta) => {
    const contexto = "Negocio (lo arma el código):\n- Ganado este mes: $12.000\n\nClientes:\n- Laura";
    expect(respuestaPattyDemo(contexto, pregunta)).toContain("- **Ganado este mes:** $12.000");
  });
  it("una palabra que solo se parece no son las cifras", () => {
    const contexto = "Negocio (lo arma el código):\n- Ganado este mes: $12.000\n\nClientes:\n- Laura";
    expect(respuestaPattyDemo(contexto, "¿qué hago con los mesones?")).not.toContain("$12.000");
  });

  it("la energía es de quien habla", () => {
    expect(respuestaPattyDemo("Negocio (lo arma el código):\n- Energía de la asistente este mes: le queda 61 %.\n\nClientes:\n- Laura", "¿Cómo va el mes?")).toContain("- **Mi energía este mes:** me queda 61 %.");
  });

  // Falla: a «¿Qué te parece esta oferta?», con el archivo adjunto, contestaba con las visitas de hoy.
  it.each(["¿Qué te parece esta oferta?", "¿Qué foto pongo de portada?", "¿Qué le pregunto en la visita?"])("«%s» no se contesta con el plan de hoy", async (pregunta) => {
    const r = respuestaPattyDemo(await contexto(plan), pregunta);
    expect(r).toContain("necesito la IA");
    expect(r).not.toContain("Laura Ficticia");
  });
  it.each(["Hola", "¿Por dónde empiezo?", "¿Qué visitas tengo?", "¿A qué hora salgo a la primera visita?"])("«%s» sí", async (pregunta) => {
    expect(respuestaPattyDemo(await contexto(plan), pregunta)).toContain("Laura Ficticia");
  });

  it("un día sin nada lo dice con sus palabras", async () => {
    const r = respuestaPattyDemo(await contexto({ ...plan, citasHoy: [], borradoresPendientes: 0, conversacionesEscaladas: [], seguimientos: [], seguimientosTotal: 0 }), "¿Qué tengo hoy?");
    expect(r).toContain("Hoy no tienes visitas agendadas.");
  });
});
