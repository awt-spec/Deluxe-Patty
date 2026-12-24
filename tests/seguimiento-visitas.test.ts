import { beforeEach, describe, expect, it, vi } from "vitest";
import { anotarSeguimiento, claveSeguimiento, preguntarPorVisitas, puedeSerResumen, resultadoDeVisita } from "../lib/agenda/seguimiento-visitas";
import { enviarPlanes } from "../lib/asistente/plan";
import type { Cerebro } from "../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import { conversacionDelCorredor } from "../lib/asistente/corredor";
import { procesarMensaje, type Dependencias } from "../lib/asistente/procesar";
import type { Corredor } from "../lib/datos/tipos";
import type { EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import { PATRICIA, corredorBase, entrante, repoEnMemoria } from "./dobles";

// Costa Rica es UTC-6. La visita es de 3:00 a 4:00 p. m. del martes 20 de octubre (21:00–22:00 UTC).
const INICIO = new Date("2026-10-20T21:00:00Z");
const FIN = new Date("2026-10-20T22:00:00Z");

describe("seguimiento de visitas", () => {
  let corredor: Corredor;
  let db: ReturnType<typeof repoEnMemoria>;
  let whatsapp: Record<string, ReturnType<typeof vi.fn>>;
  let cerebro: Record<string, ReturnType<typeof vi.fn>>;
  let deps: Dependencias;
  let ahora: Date;
  let citaId: string;

  const reloj = (iso: string) => {
    ahora = new Date(iso);
    db.reloj.ahora = ahora;
  };
  const textos = () => whatsapp.texto.mock.calls.map((c) => c[2] as string);
  const plantillas = () => whatsapp.plantilla.mock.calls.map((c) => (c[3] as string[])[0]);
  const dePatricia = (texto: string) => procesarMensaje(deps, entrante(texto, { telefono: PATRICIA, timestamp: ahora }));
  /** Patricia escribió hace poco: la ventana de 24 horas está abierta. */
  const abrirVentana = async () => {
    const conv = await conversacionDelCorredor(deps, corredor);
    db.conversaciones.find((c) => c.id === conv.id)!.ultimo_mensaje_cliente_at = new Date(ahora.getTime() - 60 * 60_000).toISOString();
  };
  const cita = () => db.citas.find((c) => c.id === citaId)!;

  beforeEach(async () => {
    corredor = corredorBase();
    db = repoEnMemoria(corredor);
    whatsapp = { texto: vi.fn(async () => "w"), plantilla: vi.fn(async () => "w"), imagen: vi.fn(async () => "w"), documento: vi.fn(async () => "w") };
    cerebro = { analizar: vi.fn(async () => ({ texto: "Análisis", avisarCorredor: null, consumo: SIN_CONSUMO })) };
    ahora = new Date("2026-10-20T23:00:00Z");
    deps = {
      repo: db.repo,
      cerebro: cerebro as unknown as Cerebro,
      whatsapp: whatsapp as unknown as EnviadorWhatsApp,
      plantillaAviso: "aviso_corredor",
      plantillaRecordatorio: "recordatorio_visita",
      registrar: () => {},
      ahora: () => ahora,
    };
    db.contactos.push({ id: "rob", corredor_id: "c1", telefono: "+50688881111", nombre: "Robert Miller" });
    db.propiedades.push({
      id: "p1", codigo: "DP-01", titulo: "Casa Lindora", tipo: "casa", operacion: "venta", precio: 1, moneda: "USD",
      provincia: null, canton: null, distrito: null, zona: null, habitaciones: null, banos: null,
      m2_construccion: null, m2_terreno: null, descripcion: null, amenidades: [], url_e24: null, estado: "activa", fotos: [],
    });
    citaId = (await db.repo.crearCita({ corredor_id: "c1", contacto_id: "rob", conversacion_id: null, propiedad_id: "p1", inicio: INICIO, fin: FIN }))!;
    reloj("2026-10-20T23:00:00Z"); // 5:00 p. m.
  });

  it("pregunta una sola vez por visita, con hora, cliente y casa armados por el código", async () => {
    await abrirVentana();
    expect(await preguntarPorVisitas(deps)).toEqual({ preguntadas: 1, fallidos: 0 });
    expect(textos()).toEqual([
      "*¿Cómo te fue en la visita de las 3:00 p. m. con Robert Miller (Casa Lindora)?*\nCuéntame en un mensaje o nota de voz y lo anoto en su historia.\nSi no se hizo, respóndeme «no vino» o «se canceló».",
    ]);
    expect(db.alertas.has(claveSeguimiento(citaId))).toBe(true);
    reloj("2026-10-21T00:00:00Z");
    expect(await preguntarPorVisitas(deps)).toEqual({ preguntadas: 0, fallidos: 0 });
    expect(whatsapp.texto).toHaveBeenCalledTimes(1);
  });

  it("no pregunta antes de 30 minutos del fin", async () => {
    reloj("2026-10-20T22:20:00Z");
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
  });

  it("con la ventana cerrada sale la plantilla corta, sin el nombre del cliente", async () => {
    await preguntarPorVisitas(deps);
    expect(whatsapp.texto).not.toHaveBeenCalled();
    expect(plantillas()).toEqual(["Tu visita de las 3:00 p. m. ya terminó. Respóndeme cómo te fue y lo anoto en la historia del cliente."]);
    expect(plantillas()[0]).not.toContain("Robert");
  });

  it("de noche no pregunta: la visita de anoche la pregunta el plan de la mañana, no un mensaje aparte", async () => {
    cita().estado = "cancelada"; // se deja solo la visita de la noche
    const noche = (await db.repo.crearCita({
      corredor_id: "c1", contacto_id: "rob", conversacion_id: null, propiedad_id: null,
      inicio: new Date("2026-10-21T02:00:00Z"), fin: new Date("2026-10-21T03:00:00Z"), // 8:00–9:00 p. m.
    }))!;
    reloj("2026-10-21T03:40:00Z"); // 9:40 p. m.
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
    reloj("2026-10-21T06:00:00Z"); // medianoche
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
    reloj("2026-10-21T13:10:00Z"); // 7:10 a. m.: ninguna pregunta aparte…
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
    expect(db.alertas.has(claveSeguimiento(noche))).toBe(false);
    // …porque el plan de la mañana ya pregunta por las de ayer, y al salir la deja como preguntada.
    await enviarPlanes(deps);
    expect(plantillas()).toHaveLength(1);
    expect(plantillas()[0]).toContain("1 visita de ayer por anotar");
    expect(db.alertas.has(claveSeguimiento(noche))).toBe(true);
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
    // La respuesta al plan se anota en esa visita.
    reloj("2026-10-21T13:30:00Z");
    await dePatricia("Le encantó, quiere volver el sábado con la esposa");
    expect(db.citas.find((c) => c.id === noche)!.estado).toBe("realizada");
  });

  it("no pregunta por visitas canceladas ni ya marcadas", async () => {
    cita().estado = "cancelada";
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
    cita().estado = "realizada";
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
    expect(whatsapp.plantilla).not.toHaveBeenCalled();
  });

  it("la demo (corredor inactivo) nunca pregunta", async () => {
    corredor.activo = false;
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(0);
    expect(whatsapp.texto).not.toHaveBeenCalled();
    expect(whatsapp.plantilla).not.toHaveBeenCalled();
  });

  it("la respuesta queda en la historia, la visita como hecha y un recordatorio para mañana", async () => {
    await abrirVentana();
    await preguntarPorVisitas(deps);
    reloj("2026-10-21T00:30:00Z");
    const r = await dePatricia("Le encantó la cocina, pero quiere negociar el precio. Vuelve con su esposa el sábado.");
    expect(r).toEqual({ tipo: "corredor", accion: "seguimiento" });
    expect(cita().estado).toBe("realizada");
    expect(db.actividades.map((a) => [a.tipo, a.texto, a.autor])).toEqual([
      ["visita", "Fue a ver la casa Casa Lindora", "asistente"],
      ["nota", "Cómo fue la visita: Le encantó la cocina, pero quiere negociar el precio. Vuelve con su esposa el sábado.", "corredor"],
    ]);
    expect(db.actividades.every((a) => a.corredor_id === "c1" && a.contacto_id === "rob")).toBe(true);
    const rob = db.contactos.find((c) => c.id === "rob")!;
    expect(rob.seguimiento_fecha).toBe("2026-10-21");
    expect(textos().at(-1)).toBe("Listo, lo anoté en la historia de Robert. Mañana te recuerdo preguntarle qué le pareció.");
    expect(cerebro.analizar).not.toHaveBeenCalled();
    // Ya respondida: el siguiente mensaje va al análisis de siempre.
    await dePatricia("Y qué tal se ve el mercado en Santa Ana esta semana");
    expect(cerebro.analizar).toHaveBeenCalledTimes(1);
  });

  it('"no vino" deja la visita como que no llegó, sin recordatorio', async () => {
    await abrirVentana();
    await preguntarPorVisitas(deps);
    const r = await dePatricia("No vino");
    expect(r).toEqual({ tipo: "corredor", accion: "seguimiento" });
    expect(cita().estado).toBe("no_asistio");
    expect(db.actividades.map((a) => a.texto)).toEqual(["No llegó a la visita a Casa Lindora"]);
    expect(db.contactos.find((c) => c.id === "rob")!.seguimiento_fecha).toBeUndefined();
    expect(textos().at(-1)).toBe("Anotado: no llegó a la visita de las 3:00 p. m. (Casa Lindora). Lo dejé en la historia de Robert.");
  });

  it('"se canceló" la deja cancelada', async () => {
    await abrirVentana();
    await preguntarPorVisitas(deps);
    await dePatricia("Se canceló, me escribió que le salió un viaje");
    expect(cita().estado).toBe("cancelada");
  });

  it("un enlace, un comando o una pregunta con la pregunta pendiente siguen su camino", async () => {
    await abrirVentana();
    await preguntarPorVisitas(deps);
    const r = await dePatricia("Analízame esta https://www.encuentra24.com/costa-rica-es/x/123");
    expect(r).toEqual({ tipo: "corredor", accion: "analisis" });
    expect(cerebro.analizar).toHaveBeenCalledTimes(1);
    expect(await dePatricia("plan")).toEqual({ tipo: "corredor", accion: "plan" });
    await dePatricia("¿Cuánto vale el m2 en Escazú?");
    expect(cerebro.analizar).toHaveBeenCalledTimes(2);
    expect(cita().estado).toBe("agendada");
    expect(db.actividades).toEqual([]);
  });

  it("sin pregunta hecha, el mensaje no se toma como resumen", async () => {
    await abrirVentana();
    await dePatricia("Le encantó la casa");
    expect(cita().estado).toBe("agendada");
    expect(cerebro.analizar).toHaveBeenCalledTimes(1);
  });

  it("la pregunta vence a las 36 horas", async () => {
    await abrirVentana();
    await preguntarPorVisitas(deps);
    reloj("2026-10-22T12:00:00Z");
    await abrirVentana();
    await dePatricia("Le encantó la casa");
    expect(cita().estado).toBe("agendada");
  });

  it("nunca toca la visita de otro corredor", async () => {
    db.contactos.push({ id: "otro", corredor_id: "c2", telefono: "+50688882222", nombre: "Otra Persona" });
    db.citas.push({
      id: "ajena", corredor_id: "c2", contacto_id: "otro", conversacion_id: null, propiedad_id: null,
      inicio: new Date("2026-10-20T20:00:00Z"), fin: new Date("2026-10-20T21:00:00Z"),
      estado: "agendada", recordatorio: false, creada: new Date(0),
    });
    // Aunque alguien hubiera preguntado por ella, la respuesta de Patricia no la alcanza.
    db.alertas.set(claveSeguimiento("ajena"), new Date("2026-10-20T23:30:00Z"));
    await abrirVentana();
    expect((await preguntarPorVisitas(deps)).preguntadas).toBe(1);
    expect(textos().join(" ")).not.toContain("Otra");
    reloj("2026-10-20T23:45:00Z");
    await dePatricia("Le encantó la casa");
    expect(db.citas.find((c) => c.id === "ajena")!.estado).toBe("agendada");
    expect(cita().estado).toBe("realizada");
    expect(db.actividades.some((a) => a.corredor_id === "c2" || a.contacto_id === "otro")).toBe(false);
  });

  describe("con dos visitas pendientes", () => {
    let ana: string;
    beforeEach(async () => {
      db.contactos.push({ id: "ana", corredor_id: "c1", telefono: "+50688882222", nombre: "Ána Soto" });
      ana = (await db.repo.crearCita({
        corredor_id: "c1", contacto_id: "ana", conversacion_id: null, propiedad_id: null,
        inicio: new Date("2026-10-20T19:00:00Z"), fin: new Date("2026-10-20T20:00:00Z"), // 1:00 p. m.
      }))!;
      await abrirVentana();
      expect((await preguntarPorVisitas(deps)).preguntadas).toBe(2);
    });
    const estadoAna = () => db.citas.find((c) => c.id === ana)!.estado;

    it("si nombra a un solo cliente (sin importar tildes), anota en esa y avisa de la otra", async () => {
      await dePatricia("Con Ana muy bien, quiere hacer una oferta");
      expect(estadoAna()).toBe("realizada");
      expect(cita().estado).toBe("agendada");
      expect(textos().at(-1)).toBe(
        "Listo, lo anoté en la historia de Ána (visita de la 1:00 p. m.). Mañana te recuerdo preguntarle qué le pareció. " +
          "Todavía me falta saber cómo te fue en la visita de las 3:00 p. m. con Robert Miller (Casa Lindora).",
      );
    });

    it("si habla de las dos, separa por frase y anota cada una con lo suyo", async () => {
      await dePatricia("Robert salió bien, le encantó. Ana no vino");
      expect(cita().estado).toBe("realizada");
      expect(estadoAna()).toBe("no_asistio");
      expect(db.actividades.map((a) => `${a.contacto_id}:${a.texto}`)).toEqual([
        "rob:Fue a ver la casa Casa Lindora",
        "rob:Cómo fue la visita: Robert salió bien, le encantó",
        "ana:No llegó a la visita",
      ]);
      expect(textos().at(-1)).toBe(
        "Listo, lo anoté en la historia de Robert (visita de las 3:00 p. m. a Casa Lindora). " +
          "Anotado: no llegó a la visita de la 1:00 p. m. Lo dejé en la historia de Ána. Mañana te recuerdo preguntarle qué le pareció.",
      );
    });

    it.each([
      ["los dos vieron la misma casa", "Casa Lindora"],
      ["las dos casas están en Lindora", "Apartamento nuevo en Lindora"],
    ])("%s: es la de quien nombra", async (_, titulo) => {
      db.propiedades.push({ ...db.propiedades[0]!, id: "p2", codigo: "DP-02", titulo });
      db.citas.find((c) => c.id === ana)!.propiedad_id = "p2";
      await dePatricia("Robert muy bien, le encantó la de Lindora");
      expect(cita().estado).toBe("realizada");
      expect(estadoAna()).toBe("agendada");
      // Sin decir quién, no se adivina.
      cita().estado = "agendada";
      await dePatricia("La de Lindora les encantó");
      expect([cita().estado, estadoAna()]).toEqual(["agendada", "agendada"]);
      expect(textos().at(-1)).toContain("empezando por el nombre del cliente:");
    });

    it("si no se puede separar limpio, no anota nada y pide una por una", async () => {
      await dePatricia("Robert y Ana salieron bien, les encantó");
      expect(cita().estado).toBe("agendada");
      expect(estadoAna()).toBe("agendada");
      expect(db.actividades).toEqual([]);
      expect(textos().at(-1)).toContain("Escríbeme una por una, empezando por el nombre del cliente:");
    });

    it("si no nombra a ninguno, pregunta de cuál visita habla (hora y nombre) y no guarda", async () => {
      const r = await dePatricia("Muy bien, quiere hacer una oferta");
      expect(r).toEqual({ tipo: "corredor", accion: "seguimiento" });
      expect(cita().estado).toBe("agendada");
      expect(estadoAna()).toBe("agendada");
      expect(db.actividades).toEqual([]);
      expect(textos().at(-1)).toBe(
        "¿De cuál visita me cuentas? Escríbeme empezando por el nombre del cliente y lo anoto:\n" +
          "• 1:00 p. m. · Ána\n• 3:00 p. m. · Robert (Casa Lindora)",
      );
      // La respuesta con el nombre ya se anota.
      await dePatricia("Robert: le gustó mucho la cocina");
      expect(cita().estado).toBe("realizada");
      expect(estadoAna()).toBe("agendada");
    });
  });

  describe("con dos visitas del mismo cliente (vio dos casas)", () => {
    let escazu: string;
    beforeEach(async () => {
      db.propiedades.push({ ...db.propiedades[0]!, id: "p2", codigo: "DP-02", titulo: "Apartamento en Escazú" });
      escazu = (await db.repo.crearCita({
        corredor_id: "c1", contacto_id: "rob", conversacion_id: null, propiedad_id: "p2",
        inicio: new Date("2026-10-20T19:00:00Z"), fin: new Date("2026-10-20T20:00:00Z"), // 1:00 p. m.
      }))!;
      await abrirVentana();
      expect((await preguntarPorVisitas(deps)).preguntadas).toBe(2);
    });
    const estados = () => ({ lindora: cita().estado, escazu: db.citas.find((c) => c.id === escazu)!.estado });

    it("decide la casa que menciona", async () => {
      await dePatricia("Robert muy bien, le encantó la de Escazú");
      expect(estados()).toEqual({ lindora: "agendada", escazu: "realizada" });
      expect(textos().at(-1)).toContain("(visita de la 1:00 p. m. a Apartamento en Escazú)");
    });

    it("cuenta de las dos en un mensaje: cada casa con lo suyo", async () => {
      await dePatricia("Robert: la de Lindora se canceló. La de Escazú le encantó");
      expect(estados()).toEqual({ lindora: "cancelada", escazu: "realizada" });
    });

    it("si solo dice el nombre, le pide también la casa, y con eso ya lo anota", async () => {
      await dePatricia("Robert quiere hacer una oferta");
      expect(estados()).toEqual({ lindora: "agendada", escazu: "agendada" });
      expect(textos().at(-1)).toBe(
        "Me cuentas de varias visitas y no supe separar qué fue de cada una. Escríbeme una por una, empezando por el nombre del cliente y la casa:\n" +
          "• 1:00 p. m. · Robert (Apartamento en Escazú)\n• 3:00 p. m. · Robert (Casa Lindora)",
      );
      await dePatricia("Robert, Casa Lindora: quiere hacer una oferta");
      expect(estados()).toEqual({ lindora: "realizada", escazu: "agendada" });
    });
  });

  describe("con «Doña» o «Sra.» en el nombre", () => {
    let rojas: string;
    beforeEach(async () => {
      db.contactos.find((c) => c.id === "rob")!.nombre = "Doña Cecilia Mora";
      db.contactos.push({ id: "rojas", corredor_id: "c1", telefono: "+50688882222", nombre: "Sra. Rojas" });
      rojas = (await db.repo.crearCita({
        corredor_id: "c1", contacto_id: "rojas", conversacion_id: null, propiedad_id: null,
        inicio: new Date("2026-10-20T19:00:00Z"), fin: new Date("2026-10-20T20:00:00Z"), // 1:00 p. m.
      }))!;
      await abrirVentana();
      expect((await preguntarPorVisitas(deps)).preguntadas).toBe(2);
    });
    const estados = () => [cita().estado, db.citas.find((c) => c.id === rojas)!.estado];

    it.each(["Con Cecília muy bien, quiere hacer una oferta", "Doña Cecilia quiere ofertar", "cecilia: le gustó mucho la cocina"])("la reconoce por su nombre: «%s»", async (dice) => {
      await dePatricia(dice);
      expect(estados()).toEqual(["realizada", "agendada"]);
      expect(textos().at(-1)).toMatch(/^Listo, lo anoté en la historia de doña Cecilia \(visita de las 3:00 p\. m\. a Casa Lindora\)\. /);
    });

    it("lo que cuenta de otra señora no se le anota a doña Cecilia: pregunta de cuál habla", async () => {
      await dePatricia("Doña Marta no vino");
      expect(estados()).toEqual(["agendada", "agendada"]);
      expect(db.actividades).toEqual([]);
      expect(textos().at(-1)).toContain("• 1:00 p. m. · Sra. Rojas\n• 3:00 p. m. · doña Cecilia (Casa Lindora)");
    });

    it.each(["La señora Rojas no vino. Cecilia salió encantada", "Sra. Rojas no vino. Doña Cecilia salió encantada"])("a cada una lo suyo, con su trato: «%s»", async (dice) => {
      await dePatricia(dice);
      expect(estados()).toEqual(["realizada", "no_asistio"]);
      expect(textos().at(-1)).toContain("Lo dejé en la historia de la Sra. Rojas.");
      expect(textos().at(-1)).toContain("lo anoté en la historia de doña Cecilia");
    });
  });

  it.each(["El Roble S.A.", "Doña", "Sra. De la O"])("ni el trato ni un artículo sirven para reconocer a «%s»", async (nombre) => {
    db.contactos.find((c) => c.id === "rob")!.nombre = nombre;
    db.contactos.push({ id: "ana", corredor_id: "c1", telefono: "+50688882222", nombre: "Ana Soto" });
    await db.repo.crearCita({ corredor_id: "c1", contacto_id: "ana", conversacion_id: null, propiedad_id: null, inicio: new Date("2026-10-20T19:00:00Z"), fin: new Date("2026-10-20T20:00:00Z") });
    await abrirVentana();
    await preguntarPorVisitas(deps);
    await dePatricia("La sra. Doña Rita y el esposo de ella no vinieron");
    expect(cita().estado).toBe("agendada");
    expect(db.actividades).toEqual([]);
    expect(textos().at(-1)).toContain("¿De cuál visita me cuentas?");
  });

  it.each([
    ["Inversiones El Roble", "Inversiones quiere hacer una oferta", "de Inversiones El Roble"],
    ["🌸 Laura", "Con Laura muy bien, le encantó", "de Laura"],
    ["J. Mora", "Mora quiere hacer una oferta", "de J. Mora"],
    ["Sr. Mora", "Con Mora muy bien, le encantó", "del Sr. Mora"],
    [null, "Le encantó, quiere hacer una oferta", "del cliente"],
  ])("se le nombra como corresponde: %s", async (nombre, dice, de) => {
    db.contactos.find((c) => c.id === "rob")!.nombre = nombre;
    if (nombre) {
      db.contactos.push({ id: "ana", corredor_id: "c1", telefono: "+50688882222", nombre: "Ana Soto" });
      await db.repo.crearCita({ corredor_id: "c1", contacto_id: "ana", conversacion_id: null, propiedad_id: null, inicio: new Date("2026-10-20T19:00:00Z"), fin: new Date("2026-10-20T20:00:00Z") });
    }
    await abrirVentana();
    await preguntarPorVisitas(deps);
    await dePatricia(dice);
    expect(cita().estado).toBe("realizada");
    expect(textos().at(-1)).toContain(`Listo, lo anoté en la historia ${de}`);
  });

  it("un saludo o acuse con el plan pendiente no se toma como resultado de la visita", async () => {
    await preguntarPorVisitas(deps); // ventana cerrada: plantilla
    reloj("2026-10-21T13:00:00Z"); // 7:00 a. m.
    await db.repo.guardarPlan("c1", "2026-10-21", "plan");
    expect(await dePatricia("Hola")).toEqual({ tipo: "corredor", accion: "plan_pendiente" });
    for (const t of ["Buenos días", "Ok gracias", "Gracias Patty", "👍", "Mándamelo", "ya", "Recuérdame llamar a Juan mañana"]) {
      expect(await anotarSeguimiento(deps, corredor, t, false, ahora), t).toBeNull();
    }
    expect(cita().estado).toBe("agendada");
    expect(db.actividades).toEqual([]);
  });

  it("si el envío falla, la próxima corrida vuelve a preguntar y el mensaje de antes no cierra la visita", async () => {
    await abrirVentana();
    whatsapp.texto.mockRejectedValueOnce(new Error("WA caído"));
    expect(await preguntarPorVisitas(deps)).toEqual({ preguntadas: 0, fallidos: 1 });
    expect(db.alertas.has(claveSeguimiento(citaId))).toBe(false);
    // Nunca se le preguntó: lo que escriba no se toma como resultado.
    await dePatricia("Le encantó la casa");
    expect(cita().estado).toBe("agendada");
    // La corrida siguiente (una hora después) reintenta.
    reloj("2026-10-21T00:00:00Z");
    await abrirVentana();
    expect(await preguntarPorVisitas(deps)).toEqual({ preguntadas: 1, fallidos: 0 });
    expect(db.alertas.has(claveSeguimiento(citaId))).toBe(true);
    expect(await preguntarPorVisitas(deps)).toEqual({ preguntadas: 0, fallidos: 0 });
  });

  it("dos corridas cruzadas no preguntan dos veces", async () => {
    await abrirVentana();
    const [a, b] = await Promise.all([preguntarPorVisitas(deps), preguntarPorVisitas(deps)]);
    expect(a.preguntadas + b.preguntadas).toBe(1);
  });
});

describe("reglas del seguimiento", () => {
  it("detecta el resultado con código", () => {
    expect(resultadoDeVisita("No vino")).toBe("no_asistio");
    expect(resultadoDeVisita("no llegó nadie, me dejó plantada")).toBe("no_asistio");
    expect(resultadoDeVisita("Se canceló.")).toBe("cancelada");
    expect(resultadoDeVisita("No se hizo, la pospusimos")).toBe("cancelada");
    expect(resultadoDeVisita("Llegó tarde pero le gustó")).toBe("realizada");
    expect(resultadoDeVisita("no llegó a tiempo pero la vimos")).toBe("realizada");
  });

  it.each([
    ["El cliente no vino solo, vino con la esposa y les encantó", "realizada"],
    ["No vino el agua en la casa pero les gustó mucho", "realizada"],
    ["No se presentó ningún problema, les encantó", "realizada"],
    ["No llegó a ofertar todavía pero le gustó", "realizada"],
    ["No se canceló, sí vinieron y les gustó", "realizada"],
    ["No la cancelamos, al final sí se hizo", "realizada"],
    ["El cliente canceló", "cancelada"],
    ["Me canceló a última hora", "cancelada"],
    ["Cancelaron", "cancelada"],
    ["La cancelamos", "cancelada"],
    ["No llegaron", "no_asistio"],
    ["No vinieron", "no_asistio"],
    ["No pudo venir", "no_asistio"],
    ["No se presentó", "no_asistio"],
    ["No vino el cliente", "no_asistio"],
    ["Me dejó plantada", "no_asistio"],
    ["Esperé media hora y no vino, ni contestó", "no_asistio"],
  ])("resultado de «%s» → %s", (texto, esperado) => {
    expect(resultadoDeVisita(texto)).toBe(esperado);
  });

  it("saludos, acuses, pedidos y preguntas nunca son resumen; lo que cuenta la visita sí", () => {
    for (const t of [
      "Hola", "Buenos días", "Ok gracias", "Gracias Patty", "👍", "👍🙏", "Mándamelo", "ya", "Patty, plan",
      "Recuérdame llamar a Juan mañana", "Hola Patty, ¿me pasas los clientes de Escazú?", "Y qué tal se ve el mercado en Santa Ana",
      "Bien", "Hola, dale",
    ]) {
      expect(puedeSerResumen(t, false, { asistente: "Patty", nombres: ["robert"] }), t).toBe(false);
    }
    for (const t of ["Le encantó", "Hola, no vino", "Robert bien", "Quiere ofertar", "Bien, fuimos con calma y revisamos todo el lote"]) {
      expect(puedeSerResumen(t, false, { asistente: "Patty", nombres: ["robert"] }), t).toBe(true);
    }
  });

  it("no toma como resumen comandos, enlaces, preguntas, acuses ni adjuntos", () => {
    for (const t of ["plan", "ficha DP-01", "fotos DP-01", "https://x.com", "¿Qué opinas?", "ok", "Dale", "gracias!", "bloquear mañana en la tarde", "Analízame esta casa"]) {
      expect(puedeSerResumen(t, false), t).toBe(false);
    }
    expect(puedeSerResumen("Le gustó mucho", true)).toBe(false);
    expect(puedeSerResumen("Le gustó mucho, vuelve el sábado", false)).toBe(true);
  });
});
