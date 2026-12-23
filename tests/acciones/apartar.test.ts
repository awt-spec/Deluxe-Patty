import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, supabaseFalso } from "./entorno";

// "Dímelo con tus palabras" en Apartar tiempo: entender no guarda nada; guardar escribe solo en el corredor de la
// sesión (una inserción, la misma del formulario); quitar y deshacer no tocan lo de otro corredor; la demo no gasta.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const presupuesto = { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 };
const registrarUso = vi.fn(async () => {});
const CONSUMO = { tokensEntrada: 10, tokensSalida: 5, costoUsd: 0.001 };
const entenderApartado = vi.fn(async () => ({ operaciones: [] as unknown[], consumo: CONSUMO }));
vi.mock("@/lib/asistente/dependencias", () => ({
  dependenciasPara: () => ({ repo: { presupuestoIA: async () => presupuesto, registrarUso, datosAgenda: async () => ({ horarios: [], bloqueos: [], citas: [] }) }, cerebro: { entenderApartado } }),
}));

const acciones = await import("@/app/panel/agenda/bloquear/acciones");
const { empacarPropuesta } = await import("@/lib/agenda/apartar-ia");

// Viernes 13 de noviembre de 2026, 9:00 a. m. en Costa Rica.
const AHORA = new Date("2026-11-13T15:00:00Z");
const corredor = { id: ID.deluxe, activo: true, nombre: "Deluxe", nombre_contacto: "Patricia", zona_horaria: "America/Costa_Rica" };
const BL_PROPIO = "70000000-0000-4000-8000-000000000001";
const BL_AJENO = "70000000-0000-4000-8000-000000000002";

function tablas() {
  return {
    citas: [
      { id: ID.cita, corredor_id: ID.deluxe, estado: "confirmada", inicio: "2026-11-17T21:00:00Z", fin: "2026-11-17T22:00:00Z", contactos: { nombre: "Ana" } },
      { id: ID.citaAjena, corredor_id: ID.otro, estado: "confirmada", inicio: "2026-11-17T21:00:00Z", fin: "2026-11-17T22:00:00Z", contactos: { nombre: "Otro" } },
    ],
    bloqueos_agenda: [
      { id: BL_PROPIO, corredor_id: ID.deluxe, inicio: "2026-11-20T06:00:00Z", fin: "2026-11-21T06:00:00Z", motivo: null },
      { id: BL_AJENO, corredor_id: ID.otro, inicio: "2026-11-20T06:00:00Z", fin: "2026-11-21T06:00:00Z", motivo: null },
    ],
    horarios_visitas: [{ corredor_id: ID.deluxe, dia_semana: 2, hora_inicio: "08:00:00", hora_fin: "17:00:00" }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  Object.assign(presupuesto, { gastoDia: 0, gastoMes: 0 });
  estado.sesion = { corredor: { ...corredor }, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: supabaseFalso(tablas()) };
  estado.admin = supabaseFalso();
  estado.admin.respuestasRpc.reclamar_alerta = true;
});

describe("Entender (no guarda nada)", () => {
  it("con IA: renglones, choque solo con visitas propias, y lo que se quitaría solo del corredor", async () => {
    entenderApartado.mockResolvedValueOnce({
      operaciones: [
        { tipo: "apartar", desde: "2026-11-17", rato: "tarde", motivo: "Dentista" },
        { tipo: "quitar", desde: "2026-11-20" },
      ],
      consumo: CONSUMO,
    });
    const r = await acciones.entenderApartadoPanel("el martes en la tarde dentista y quita lo del viernes");
    if (!r.ok) throw new Error(r.motivo);
    expect(r.propuesta.fuente).toBe("ia");
    expect(r.propuesta.apartados.map((a) => a.texto)).toEqual(["Martes 17 de noviembre · En la tarde (12 a 6) · Dentista"]);
    expect(r.propuesta.apartados[0].choques).toEqual([{ id: ID.cita, texto: "Ojo: tienes una visita con Ana a las 3:00 p. m." }]);
    expect(r.propuesta.quitar.map((q) => q.id)).toEqual([BL_PROPIO]);
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
    expect(registrarUso).toHaveBeenCalledWith(ID.deluxe, expect.objectContaining({ llamadasClaude: 1 }));
    expect(estado.admin.rpcs[0]).toMatchObject({ nombre: "reclamar_alerta", args: { p_clave: `apartar_ia:${ID.deluxe}:0` } });
  });

  it("en la demo lo entiende el código, sin IA ni gasto", async () => {
    estado.sesion!.corredor.activo = false;
    const r = await acciones.entenderApartadoPanel("el martes de 2 a 4 y el viernes todo el día");
    expect(r.ok && r.propuesta.fuente).toBe("demo");
    expect(r.ok && r.propuesta.apartados).toHaveLength(2);
    expect(entenderApartado).not.toHaveBeenCalled();
    expect(registrarUso).not.toHaveBeenCalled();
  });

  it("sin presupuesto: solo frases simples, sin llamar a la IA", async () => {
    presupuesto.gastoDia = 99;
    const r = await acciones.entenderApartadoPanel("el martes de 2 a 4 y el viernes no trabajo");
    expect(r.ok && r.propuesta.aviso).toContain("Hoy solo entiendo frases simples");
    expect(entenderApartado).not.toHaveBeenCalled();
  });

  it("muy rápido: frena antes de gastar", async () => {
    estado.admin.respuestasRpc.reclamar_alerta = false;
    const r = await acciones.entenderApartadoPanel("la otra semana estoy de vacaciones");
    expect(r).toEqual({ ok: false, motivo: expect.stringContaining("muy rápido") });
    expect(entenderApartado).not.toHaveBeenCalled();
  });

  it("con la propuesta de Patty en el enlace: se revisa sin volver a llamar a la IA", async () => {
    const p = empacarPropuesta("el viernes no trabajo", [{ tipo: "apartar", desde: "2026-11-20", rato: "todo" }, { tipo: "apartar", desde: "2026-02-01", rato: "todo" }]);
    const r = await acciones.entenderApartadoPanel("", p);
    expect(r.ok && r.propuesta).toMatchObject({ fuente: "patty", texto: "el viernes no trabajo" });
    expect(r.ok && r.propuesta.apartados).toHaveLength(1);
    expect(entenderApartado).not.toHaveBeenCalled();
  });
});

describe("Entender lo que dijo, y no lo contrario", () => {
  const entender = async (texto: string, p?: string) => {
    const r = await acciones.entenderApartadoPanel(texto, p);
    if (!r.ok) throw new Error(r.motivo);
    return r.propuesta;
  };
  /** La IA, equivocada: aparta todo lo que le pidan. */
  const apartaTodo = () => entenderApartado.mockResolvedValueOnce({ operaciones: [{ tipo: "apartar", desde: "2026-11-20", rato: "todo" }], consumo: CONSUMO });

  it.each(["con IA", "sin presupuesto", "en la demo"])("«borra el bloqueo del viernes» propone quitar lo propio y no aparta nada (%s)", async (caso) => {
    if (caso === "con IA") apartaTodo();
    if (caso === "sin presupuesto") presupuesto.gastoDia = 99;
    if (caso === "en la demo") estado.sesion!.corredor.activo = false;
    const p = await entender("borra el bloqueo del viernes");
    expect(p.apartados).toEqual([]);
    expect(p.dudas).toEqual([]);
    expect(p.quitar.map((q) => [q.id, q.texto])).toEqual([[BL_PROPIO, "Viernes 20 de noviembre, todo el día"]]);
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
    expect(entenderApartado).not.toHaveBeenCalled();
  });

  it("si ese día no hay nada propio, lo dice", async () => {
    estado.sesion!.supabase = supabaseFalso({ ...tablas(), bloqueos_agenda: tablas().bloqueos_agenda.filter((b) => b.id === BL_AJENO) });
    const p = await entender("quita lo del viernes");
    expect(p.quitar).toEqual([]);
    expect(p.notas).toEqual(["No tienes nada apartado el viernes 20 de noviembre."]);
  });

  it("«apartar mañana» es mañana entero, no hoy en la mañana", async () => {
    const p = await entender("apartar mañana");
    expect(p.apartados.map((a) => [a.desde, a.rato])).toEqual([["2026-11-14", "todo"]]);
    expect(entenderApartado).not.toHaveBeenCalled();
  });

  it("una duda sale con sus opciones, y la frase con la opción tocada ya queda entera", async () => {
    apartaTodo();
    const duda = await entender("tengo médico mañana");
    expect(duda.apartados).toEqual([]);
    expect(duda.dudas).toEqual([{ pregunta: "¿A qué hora es lo del sábado 14 de noviembre?", opciones: ["En la mañana", "En la tarde", "Todo el día"] }]);
    const p = await entender(`${duda.texto} (${duda.dudas[0].opciones[1]})`);
    expect(p.dudas).toEqual([]);
    expect(p.apartados.map((a) => a.texto)).toEqual(["Sábado 14 de noviembre · En la tarde (12 a 6) · médico"]);
  });

  it("el enlace de Patty para quitar vale igual abierto otro día", async () => {
    // Lo pidió el jueves 19 («quita lo de mañana») y lo abre el viernes 20.
    const p = empacarPropuesta("quita lo de mañana", [{ tipo: "quitar", desde: "2026-11-20", hasta: "2026-11-20", rato: null, leida: true }]);
    vi.setSystemTime(new Date("2026-11-20T15:00:00Z"));
    const propuesta = await entender("", p);
    expect(propuesta).toMatchObject({ fuente: "patty", apartados: [], dudas: [], notas: [] });
    expect(propuesta.quitar.map((q) => q.id)).toEqual([BL_PROPIO]);
    expect(entenderApartado).not.toHaveBeenCalled();
  });
});

describe("Guardar y deshacer", () => {
  const renglon = { desde: "2026-11-18", hasta: "2026-11-18", rato: "manana", hora_inicio: null, hora_fin: null, motivo: "Banco" };

  it("guarda en una sola inserción con el corredor de la sesión y quita solo lo propio", async () => {
    const r = await acciones.guardarApartadosPanel([renglon, { ...renglon, desde: "2026-11-19", hasta: "2026-11-19", corredor_id: ID.otro }], [BL_PROPIO, BL_AJENO, "no-es-id"]);
    if (!r.ok) throw new Error(r.motivo);
    const db = estado.sesion!.supabase;
    const inserciones = db.escrituras.filter((e) => e.op === "insert");
    expect(inserciones).toHaveLength(1);
    expect((inserciones[0].valores as { corredor_id: string }[]).map((v) => v.corredor_id)).toEqual([ID.deluxe, ID.deluxe]);
    expect(db.tablas.bloqueos_agenda.some((b) => b.id === BL_AJENO)).toBe(true);
    expect(db.tablas.bloqueos_agenda.some((b) => b.id === BL_PROPIO)).toBe(false);
    expect(r.texto).toBe("Aparté 2 ratos y quité 1 rato apartado.");
    expect(r.quitados).toHaveLength(1);
  });

  it("con datos de otro corredor no hace nada", async () => {
    const r = await acciones.guardarApartadosPanel([], [BL_AJENO]);
    expect(r.ok).toBe(true);
    expect(estado.sesion!.supabase.tablas.bloqueos_agenda.some((b) => b.id === BL_AJENO)).toBe(true);
    const d = await acciones.deshacerApartadosPanel([BL_AJENO], []);
    expect(d.ok).toBe(true);
    expect(estado.sesion!.supabase.tablas.bloqueos_agenda.some((b) => b.id === BL_AJENO)).toBe(true);
    expect(estado.sesion!.supabase.escrituras.every((e) => e.filtros.some(([c, v]) => c === "corredor_id" && v === ID.deluxe))).toBe(true);
  });

  it("lo que llega del navegador se vuelve a revisar: una fecha pasada o inventada no se guarda", async () => {
    const r = await acciones.guardarApartadosPanel([{ ...renglon, desde: "2026-11-01", hasta: "2026-11-01" }], []);
    expect(r.ok).toBe(false);
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
    const raro = await acciones.guardarApartadosPanel([{ ...renglon, rato: "horas", hora_inicio: "09:07", hora_fin: "10:00" }], []);
    expect(raro.ok).toBe(false);
  });

  it("deshacer quita justo lo apartado y vuelve a poner lo quitado, en el corredor de la sesión", async () => {
    const g = await acciones.guardarApartadosPanel([renglon], [BL_PROPIO]);
    if (!g.ok) throw new Error(g.motivo);
    // En la base los ids son uuid; el Supabase en memoria pone "nuevo-N".
    const fila = estado.sesion!.supabase.tablas.bloqueos_agenda.find((b) => b.id === g.ids[0])!;
    fila.id = "70000000-0000-4000-8000-000000000009";
    const d = await acciones.deshacerApartadosPanel([fila.id], g.quitados);
    expect(d.ok).toBe(true);
    const filas = estado.sesion!.supabase.tablas.bloqueos_agenda.filter((b) => b.corredor_id === ID.deluxe);
    expect(filas.map((b) => b.inicio)).toEqual(["2026-11-20T06:00:00.000Z"]);
  });
});

describe("«¿Era de la mañana?» (cambiarAMananaPanel)", () => {
  it("entender marca la hora supuesta; cambiarla recalcula el renglón sin llamar a la IA y con los choques solo del corredor", async () => {
    const r = await acciones.entenderApartadoPanel("apartar el martes a las 3");
    expect(r).toMatchObject({ ok: true, propuesta: { fuente: "codigo", apartados: [{ hora_inicio: "15:00", hora_fin: "16:00", hora_supuesta: "ambas" }] } });
    expect(entenderApartado).not.toHaveBeenCalled();
    const renglon = (r as { propuesta: { apartados: unknown[] } }).propuesta.apartados[0];
    const c = await acciones.cambiarAMananaPanel(renglon);
    expect(c).toMatchObject({ ok: true, renglon: { hora_inicio: "03:00", hora_fin: "04:00", hora_confirmada: true, choques: [] } });
    expect((c as { renglon: { hora_supuesta?: string } }).renglon.hora_supuesta).toBeUndefined();
    expect(entenderApartado).not.toHaveBeenCalled();
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
  });

  it("lo que ya confirmó se puede guardar (las 3 a. m. no se vuelven duda) y solo escribe en el corredor de la sesión", async () => {
    const r = await acciones.entenderApartadoPanel("apartar el martes a las 3");
    const renglon = (r as { propuesta: { apartados: unknown[] } }).propuesta.apartados[0];
    const c = (await acciones.cambiarAMananaPanel(renglon)) as { renglon: unknown };
    const g = await acciones.guardarApartadosPanel([c.renglon], []);
    expect(g).toMatchObject({ ok: true });
    for (const e of estado.sesion!.supabase.escrituras) expect(JSON.stringify(e)).not.toContain(ID.otro);
    expect(estado.sesion!.supabase.tablas.bloqueos_agenda.filter((b) => b.corredor_id === ID.otro)).toHaveLength(1);
  });

  it("un renglón sin hora supuesta o inventado no se cambia", async () => {
    expect(await acciones.cambiarAMananaPanel({ desde: "2026-11-17", hora_inicio: "09:00", hora_fin: "10:00" })).toMatchObject({ ok: false });
    expect(await acciones.cambiarAMananaPanel(null)).toMatchObject({ ok: false });
  });
});


const VACACIONES = "70000000-0000-4000-8000-000000000003";
/** Vacaciones del 18 al 25 de noviembre: tocan el viernes 20, pero son mucho más que ese día. */
const vacaciones = { id: VACACIONES, corredor_id: ID.deluxe, inicio: "2026-11-18T06:00:00Z", fin: "2026-11-26T06:00:00Z", motivo: "vacaciones" };
const pide = async (texto: string, p?: string) => {
  const r = await acciones.entenderApartadoPanel(texto, p);
  if (!r.ok) throw new Error(r.motivo);
  return r.propuesta;
};

describe("la pantalla solo propone quitar lo que cabe en lo que dijo", () => {
  it("lo del viernes sí; las vacaciones que lo tocan se quedan, y lo dice", async () => {
    estado.sesion!.supabase.tablas.bloqueos_agenda.push({ ...vacaciones });
    const p = await pide("quita lo del viernes 20 de noviembre");
    expect(p.quitar.map((q) => q.id)).toEqual([BL_PROPIO]);
    expect(p.notas).toEqual([expect.stringContaining("sigue apartado: Miércoles 18 de noviembre al miércoles 25 de noviembre · vacaciones.")]);
  });
  it("si solo están las vacaciones no propone nada, y no dice que ese día esté libre", async () => {
    estado.sesion!.supabase.tablas.bloqueos_agenda = [{ ...vacaciones }];
    const p = await pide("borra el bloqueo del viernes 20 de noviembre");
    expect(p.quitar).toEqual([]);
    expect(p.notas.join(" ")).toContain("sigue apartado");
    expect(p.notas.join(" ")).not.toContain("No tienes nada apartado");
  });
  it("dichas enteras, sí se proponen", async () => {
    estado.sesion!.supabase.tablas.bloqueos_agenda = [{ ...vacaciones }];
    expect((await pide("quita lo del 18 al 25 de noviembre")).quitar.map((q) => q.id)).toEqual([VACACIONES]);
  });
  it("lo mismo al abrir el enlace de Patty", async () => {
    estado.sesion!.supabase.tablas.bloqueos_agenda.push({ ...vacaciones });
    const p = await pide("", empacarPropuesta("quita lo del viernes", [{ tipo: "quitar", desde: "2026-11-20", hasta: "2026-11-20", leida: true }]));
    expect(p.quitar.map((q) => q.id)).toEqual([BL_PROPIO]);
  });
  it("«lo de las 2» es lo que empieza a las 2, dure lo que dure", async () => {
    estado.sesion!.supabase.tablas.bloqueos_agenda = [{ id: BL_PROPIO, corredor_id: ID.deluxe, inicio: "2026-11-20T20:00:00Z", fin: "2026-11-20T23:00:00Z", motivo: null }];
    expect((await pide("quita lo del viernes 20 de noviembre a las 2")).quitar.map((q) => q.id)).toEqual([BL_PROPIO]);
    expect((await pide("quita lo del viernes 20 de noviembre a las 3")).quitar).toEqual([]);
  });
});
