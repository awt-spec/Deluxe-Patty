import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cerebro, DecisionAgenda } from "../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import type { Corredor, Propiedad } from "../lib/datos/tipos";
import { ESTADO_INICIAL, estadoValido, simularTurno, type EstadoSimulacion } from "../lib/simulador/simulador";
import { corredorBase, repoEnMemoria } from "./dobles";

// Lunes 19 de octubre de 2026, 8:00 en Costa Rica (horario de los dobles: lunes a viernes 8–17).
const AHORA = new Date("2026-10-19T14:00:00Z");
const consumo = { tokensEntrada: 100, tokensSalida: 50, costoUsd: 0.01 };

const CASA: Propiedad = {
  id: "casa-1",
  codigo: "DP-0A0A0A",
  titulo: "Casa moderna en Escazú",
  tipo: "casa",
  operacion: "venta",
  precio: 350000,
  moneda: "USD",
  provincia: null,
  canton: null,
  distrito: null,
  zona: "Escazú",
  habitaciones: 3,
  banos: 2,
  m2_construccion: 200,
  m2_terreno: null,
  descripcion: null,
  amenidades: [],
  url_e24: null,
  estado: "activa",
  fotos: [{ url: "https://fotos.ejemplo/1.jpg" }, { url: "https://fotos.ejemplo/2.jpg" }],
};

describe("Probar la asistente", () => {
  let corredor: Corredor;
  let db: ReturnType<typeof repoEnMemoria>;
  let cerebro: Record<string, ReturnType<typeof vi.fn>>;
  let usoClaude: number;

  beforeEach(() => {
    corredor = { ...corredorBase(), respuesta_automatica: false };
    db = repoEnMemoria(corredor);
    usoClaude = 0;
    const registrar = db.repo.registrarUso;
    db.repo.registrarUso = async (id, d) => {
      usoClaude += d.costoClaudeUsd ?? 0;
      expect(d.mensajesEntrantes ?? 0).toBe(0);
      expect(d.mensajesSalientes ?? 0).toBe(0);
      return registrar(id, d);
    };
    cerebro = {
      clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casa", consumo })),
      responder: vi.fn(async () => ({ texto: "Sí, sigue disponible.", avisarCorredor: null, consumo })),
      agendar: vi.fn(),
    };
  });

  const turno = (estado: EstadoSimulacion, texto: string) =>
    simularTurno({ real: db.repo, cerebro: cerebro as unknown as Cerebro, corredor, estado, texto, ahora: AHORA });

  it("contesta como en vivo, aunque el corredor esté en piloto en sombra, sin tocar la base ni el tope", async () => {
    const { turno: t, estado } = await turno(ESTADO_INICIAL, "¿Sigue disponible la casa?");
    expect(t).toMatchObject({ respuestas: ["Sí, sigue disponible."], avisos: [], intencion: "consulta_propiedad", resultado: "respondido" });
    expect(estado.mensajes.map((m) => m.contenido)).toEqual(["¿Sigue disponible la casa?", "Sí, sigue disponible."]);
    expect(ESTADO_INICIAL.mensajes).toEqual([]);
    expect(db.mensajes).toEqual([]);
    expect(db.conversaciones).toEqual([]);
    expect(db.uso.mensajes_total).toBe(0);
    expect(usoClaude).toBeCloseTo(0.02);
  });

  it("el historial de la prueba llega al modelo en el siguiente turno", async () => {
    const { estado } = await turno(ESTADO_INICIAL, "Hola");
    await turno(estado, "¿Y el precio?");
    const historial = cerebro.responder.mock.calls[1][2] as { contenido: string }[];
    expect(historial.map((m) => m.contenido)).toEqual(["Hola", "Sí, sigue disponible."]);
  });

  it("un escalamiento muestra el aviso que le llegaría al corredor y deja la conversación con él", async () => {
    cerebro.clasificar.mockResolvedValueOnce({ intencion: "pasar_a_corredor", tema: "descuento", consumo });
    const { turno: t, estado } = await turno(ESTADO_INICIAL, "¿Me lo deja en 400 mil?");
    expect(t.resultado).toBe("escalado");
    expect(t.avisos[0]).toContain("¿Me lo deja en 400 mil?");
    expect(t.respuestas[0]).toContain("Patricia personalmente");
    expect(estado.escalada).toBe(true);
    const otro = await turno(estado, "¿Hola?");
    expect(otro.turno).toMatchObject({ resultado: "sin_respuesta", respuestas: [] });
  });

  it("agenda una visita de prueba que respeta la agenda real y no crea la cita en la base", async () => {
    // Una cita real el martes 9:00 ocupa ese horario.
    await db.repo.crearCita({
      corredor_id: "c1",
      contacto_id: "otro",
      conversacion_id: null,
      propiedad_id: null,
      inicio: new Date("2026-10-20T15:00:00Z"),
      fin: new Date("2026-10-20T16:00:00Z"),
    });
    cerebro.clasificar.mockResolvedValue({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
    let libres: { id: string; etiqueta: string }[] = [];
    cerebro.agendar.mockImplementation(async (_c, _p, ctx: { libres: typeof libres }) => {
      libres = ctx.libres;
      const d: DecisionAgenda = {
        accion: "confirmar",
        horarios: [ctx.libres[0].id],
        citaId: null,
        propiedadCodigo: null,
        mensaje: "Listo.",
        avisarCorredor: null,
        consumo: SIN_CONSUMO,
      };
      return d;
    });
    const { turno: t, estado } = await turno(ESTADO_INICIAL, "El martes temprano me sirve");
    expect(libres.some((h) => h.etiqueta.includes("martes 20 de octubre, 9:00"))).toBe(false);
    expect(t).toMatchObject({ resultado: "agenda", accionAgenda: "agendado" });
    expect(t.avisos[0]).toMatch(/visita/i);
    expect(estado.citas).toHaveLength(1);
    expect(db.citas).toHaveLength(1); // solo la real
  });

  it("en la demo (corredor inactivo) también se ve lo que diría y el aviso que te llegaría", async () => {
    corredor = { ...corredor, activo: false };
    cerebro.clasificar.mockResolvedValueOnce({ intencion: "pasar_a_corredor", tema: "descuento", consumo });
    const { turno: t } = await turno(ESTADO_INICIAL, "¿Me lo deja en 400 mil?");
    expect(t.respuestas[0]).toContain("Patricia personalmente");
    expect(t.avisos[0]).toContain("¿Me lo deja en 400 mil?");
  });

  it("en una prueba larga, el mensaje de ahora le llega al modelo una sola vez", async () => {
    const mensajes = Array.from({ length: 30 }, (_, i) => ({ direccion: i % 2 ? ("saliente" as const) : ("entrante" as const), autor: i % 2 ? ("asistente" as const) : ("cliente" as const), contenido: `Mensaje ${i + 1}` }));
    await turno({ ...ESTADO_INICIAL, mensajes }, "¿Y el precio?");
    const historial = cerebro.responder.mock.calls[0][2] as { contenido: string }[];
    expect(historial.map((m) => m.contenido)).not.toContain("¿Y el precio?");
    expect(historial.at(-1)!.contenido).toBe("Mensaje 30");
  });

  it("veinte mensajes seguidos no la frenan: es una prueba, no un cliente insistente", async () => {
    const mensajes = Array.from({ length: 25 }, (_, i) => ({ direccion: "entrante" as const, autor: "cliente" as const, contenido: `Mensaje ${i + 1}` }));
    const { turno: t } = await turno({ ...ESTADO_INICIAL, mensajes }, "¿Sigue ahí?");
    expect(t).toMatchObject({ resultado: "respondido", respuestas: ["Sí, sigue disponible."] });
  });

  it("lo que no saldría solo (una cifra que no está en tus datos) se ve aparte, y el cliente no lo leyó", async () => {
    cerebro.responder.mockResolvedValueOnce({ texto: "El mantenimiento cuesta $987.", avisarCorredor: null, consumo });
    const { turno: t, estado } = await turno(ESTADO_INICIAL, "¿Cuánto es el mantenimiento?");
    expect(t.respuestas).toEqual([]);
    expect(t.porRevisar).toBe("El mantenimiento cuesta $987.");
    expect(t.avisos[0]).toContain("no lo encontré en tus datos");
    expect(estado.mensajes.at(-1)).toMatchObject({ borrador: "pendiente" });
    // La siguiente la reemplaza, igual que en vivo, y no cuenta como error.
    cerebro.responder.mockResolvedValueOnce({ texto: "Son $654 al mes.", avisarCorredor: null, consumo });
    const otro = await turno(estado, "¿Me confirma?");
    expect(otro.turno).toMatchObject({ error: false, porRevisar: "Son $654 al mes." });
    expect(otro.estado.mensajes.map((m) => m.borrador)).toEqual([undefined, "descartado", undefined, "pendiente"]);
    const historial = cerebro.responder.mock.calls[1][2] as { estado_borrador: string | null }[];
    expect(historial.map((m) => m.estado_borrador)).toEqual([null, "pendiente"]);
  });

  it("las fotos que mandaría se ven", async () => {
    db.repo.propiedadesActivas = async () => [CASA];
    cerebro.responder.mockResolvedValue({ texto: "Claro, aquí van.", avisarCorredor: null, enviarFotos: CASA.codigo, consumo });
    const { turno: t } = await turno(ESTADO_INICIAL, "¿Me manda fotos?");
    expect(t.fotos.map((f) => f.url)).toEqual(["https://fotos.ejemplo/1.jpg", "https://fotos.ejemplo/2.jpg"]);
    expect(t.fotos[0]!.pie).toContain(CASA.codigo);
  });

  it("los horarios se pueden tocar como en WhatsApp: la visita queda agendada sin llamar a la IA", async () => {
    cerebro.clasificar.mockResolvedValue({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
    cerebro.agendar.mockResolvedValue({ accion: "proponer", horarios: [], citaId: null, propiedadCodigo: null, mensaje: "Con gusto, tengo estos espacios:", avisarCorredor: null, consumo: SIN_CONSUMO });
    const { turno: t, estado } = await turno(ESTADO_INICIAL, "Quisiera ver una casa");
    expect(t.accionAgenda).toBe("propuesto");
    expect(t.opciones.length).toBeGreaterThan(1);
    const llamadas = cerebro.clasificar.mock.calls.length;
    const toque = await simularTurno({ real: db.repo, cerebro: cerebro as unknown as Cerebro, corredor, estado, texto: t.opciones[0]!.titulo, opcion: t.opciones[0]!.id, ahora: AHORA });
    expect(toque.turno).toMatchObject({ resultado: "agenda", accionAgenda: "agendado", opciones: [] });
    expect(toque.estado.citas).toHaveLength(1);
    expect(cerebro.clasificar.mock.calls).toHaveLength(llamadas);
    expect(db.citas).toEqual([]);
  });

  describe("Hablar como uno de sus clientes", () => {
    const daniela = {
      nombre: "Daniela Cordero",
      historial: [
        { direccion: "entrante" as const, autor: "cliente" as const, contenido: "Busco algo en Escazú" },
        { direccion: "saliente" as const, autor: "corredor" as const, contenido: "Con gusto, te paso opciones" },
      ],
      // Su visita de verdad: martes 20 de octubre, 9:00 a 10:00.
      citas: [{ inicio: "2026-10-20T15:00:00.000Z", fin: "2026-10-20T16:00:00.000Z", estado: "agendada" as const, propiedad_id: null }],
    };
    const como = (estado: EstadoSimulacion, texto: string) => simularTurno({ real: db.repo, cerebro: cerebro as unknown as Cerebro, corredor, estado, texto, ahora: AHORA, cliente: daniela });

    it("Patty recuerda lo que ya hablaron, y nada de eso queda en el estado que guarda el navegador", async () => {
      const { estado } = await como(ESTADO_INICIAL, "¿Tiene algo nuevo?");
      const historial = cerebro.responder.mock.calls[0][2] as { contenido: string }[];
      expect(historial.map((m) => m.contenido)).toEqual(["Busco algo en Escazú", "Con gusto, te paso opciones"]);
      expect(JSON.stringify(estado)).not.toMatch(/Escazú|opciones|Daniela/);
      await como(estado, "¿Y con piscina?");
      const segundo = cerebro.responder.mock.calls[1][2] as { contenido: string }[];
      expect(segundo.map((m) => m.contenido)).toEqual(["Busco algo en Escazú", "Con gusto, te paso opciones", "¿Tiene algo nuevo?", "Sí, sigue disponible."]);
    });

    it("el aviso trae su nombre, nunca su teléfono", async () => {
      cerebro.clasificar.mockResolvedValueOnce({ intencion: "pasar_a_corredor", tema: "descuento", consumo });
      const { turno: t } = await como(ESTADO_INICIAL, "¿Me hace un descuento?");
      expect(t.avisos[0]).toContain("Daniela Cordero");
      expect(t.avisos[0]).toContain("+50600000000");
    });

    it("su visita se puede cancelar en la prueba: la hora queda libre ahí y la de verdad no se toca", async () => {
      await db.repo.crearCita({ corredor_id: "c1", contacto_id: "daniela", conversacion_id: null, propiedad_id: null, inicio: new Date(daniela.citas[0]!.inicio), fin: new Date(daniela.citas[0]!.fin) });
      cerebro.clasificar.mockResolvedValue({ intencion: "agendar_visita", tema: "visita", consumo: SIN_CONSUMO });
      const vistas: { libres: { etiqueta: string }[]; citasCliente: { id: string }[] }[] = [];
      const decide = (d: Partial<DecisionAgenda>) => async (_c: unknown, _p: unknown, ctx: (typeof vistas)[number]) => {
        vistas.push(ctx);
        return { accion: "responder", horarios: [], citaId: null, propiedadCodigo: null, mensaje: "Con gusto.", avisarCorredor: null, consumo: SIN_CONSUMO, ...d } as DecisionAgenda;
      };
      cerebro.agendar.mockImplementationOnce(decide({ accion: "cancelar", citaId: "C1" }));
      const { turno: t, estado } = await como(ESTADO_INICIAL, "Ya no puedo ir el martes");
      expect(t.accionAgenda).toBe("cancelado");
      expect(vistas[0]!.citasCliente).toHaveLength(1);
      expect(vistas[0]!.libres.some((l) => l.etiqueta.includes("martes 20 de octubre, 9:00"))).toBe(false);
      cerebro.agendar.mockImplementationOnce(decide({}));
      await como(estado, "¿Qué horas tiene?");
      expect(vistas[1]!.citasCliente).toHaveLength(0);
      expect(vistas[1]!.libres.some((l) => l.etiqueta.includes("martes 20 de octubre, 9:00"))).toBe(true);
      expect(db.citas).toHaveLength(1);
      expect(db.citas[0]).toMatchObject({ estado: "agendada" });
    });
  });

  it("dice en qué se basó: la casa y lo que le enseñaste", async () => {
    db.repo.propiedadesActivas = async () => [CASA];
    db.repo.conocimientoActivo = async () => [{ tema: "Mascotas en los alquileres", respuesta: "Aceptan perros pequeños con un depósito extra de un mes." }];
    cerebro.responder.mockResolvedValue({ texto: `En la ${CASA.codigo} aceptan perros pequeños con un depósito extra de un mes.`, avisarCorredor: null, consumo });
    const { turno: t } = await turno(ESTADO_INICIAL, "¿Aceptan mascotas?");
    expect(t.uso).toMatchObject({ casas: [{ codigo: CASA.codigo, nombrada: true }], sabe: [{ tema: "Mascotas en los alquileres" }], agenda: false, teLoPaso: false });
  });

  it("limpia el estado que manda el navegador", () => {
    const e = estadoValido({
      mensajes: [
        { direccion: "saliente", autor: "corredor", contenido: "x".repeat(5000) },
        { direccion: "raro", contenido: 3 },
      ],
      citas: [{ inicio: "no", fin: "no" }, { inicio: "2026-10-20T15:00:00Z", fin: "2026-10-20T16:00:00Z", estado: "rara" }],
      escalada: "si",
    });
    expect(e.mensajes[0]).toMatchObject({ direccion: "saliente", autor: "asistente" });
    expect(e.mensajes[0].contenido).toHaveLength(4000);
    expect(e.mensajes[1]).toEqual({ direccion: "entrante", autor: "cliente", contenido: "3" });
    expect(e.citas).toEqual([
      { id: "sim-cita-1", inicio: "2026-10-20T15:00:00.000Z", fin: "2026-10-20T16:00:00.000Z", estado: "agendada", propiedad_id: null },
    ]);
    expect(e.escalada).toBe(false);
    expect(estadoValido(null)).toEqual(ESTADO_INICIAL);
  });
});
