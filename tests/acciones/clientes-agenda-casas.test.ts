import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario, supabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));
vi.mock("@/lib/panel/visitas", () => ({
  crearVisita: vi.fn(async () => ({ ok: true, aviso: "Agendada." })),
  moverVisita: vi.fn(async () => ({ ok: true, aviso: "Movida." })),
  cambiarVisita: vi.fn(async () => ({ ok: true, aviso: "Listo." })),
}));

const agenda = await import("@/app/panel/agenda/acciones");
const casas = await import("@/app/panel/propiedades/acciones");
const visitas = await import("@/lib/panel/visitas");

const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", comision_pct: 5 };

beforeEach(() => {
  vi.clearAllMocks();
  const filas = {
    contactos: [
      { id: ID.cliente, corredor_id: ID.deluxe, etapa: "interesado", cierre_at: null, propiedad_interes_id: null, telefono: "+50688880001" },
      { id: ID.clienteAjeno, corredor_id: ID.otro, etapa: "interesado", cierre_at: null, propiedad_interes_id: null, telefono: "+50688880002" },
    ],
    citas: [
      { id: ID.cita, corredor_id: ID.deluxe, estado: "agendada", inicio: "2026-12-01T16:00:00Z", fin: "2026-12-01T17:00:00Z" },
      { id: ID.citaAjena, corredor_id: ID.otro, estado: "agendada", inicio: "2026-12-01T16:00:00Z", fin: "2026-12-01T17:00:00Z" },
    ],
    bloqueos_agenda: [
      { id: "70000000-0000-4000-8000-000000000001", corredor_id: ID.deluxe },
      { id: "70000000-0000-4000-8000-000000000002", corredor_id: ID.otro },
    ],
    propiedades: [
      { id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-1", fotos: [], estado: "activa" },
      { id: ID.casaAjena, corredor_id: ID.otro, codigo: "OT-1", fotos: [], estado: "activa" },
    ],
  };
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: supabaseFalso(filas) };
  // El backend ve lo mismo (en producción, sin RLS): las acciones tienen que filtrar igual.
  estado.admin = supabaseFalso(structuredClone(filas));
});

const escrituras = () => [...estado.sesion!.supabase.escrituras, ...estado.admin.escrituras];

describe("Agenda: visitas y bloqueos propios", () => {
  it("mover o cambiar una visita ajena no la toca", async () => {
    const noEsta = { ok: false, error: "No encontré la visita." };
    expect(await agenda.moverLaVisita(formulario({ id: ID.citaAjena, fecha: "2026-12-01", hora: "10:00" }))).toEqual(noEsta);
    expect(await agenda.cambiarLaVisita(formulario({ id: ID.citaAjena, estado: "cancelada" }))).toEqual(noEsta);
    expect(visitas.moverVisita).not.toHaveBeenCalled();
    expect(visitas.cambiarVisita).not.toHaveBeenCalled();
  });

  it("un estado de visita inventado no llega a cambiarla", async () => {
    expect(await agenda.cambiarLaVisita(formulario({ id: ID.cita, estado: "borrada" }))).toMatchObject({ ok: false, campo: "estado" });
    expect(visitas.cambiarVisita).not.toHaveBeenCalled();
  });

  it("agendar con un cliente de otro corredor no crea la visita", async () => {
    expect(await agenda.agendarVisita(formulario({ contacto: ID.clienteAjeno, fecha: "2026-12-01", hora: "10:00" }))).toMatchObject({ ok: false, campo: "contacto", error: expect.stringMatching(/No encontré a ese cliente/) });
    expect(visitas.crearVisita).not.toHaveBeenCalled();
  });

  it("quitar un bloqueo filtra siempre por el corredor de la sesión", async () => {
    expect(await agenda.quitarBloqueoAgenda(formulario({ id: "70000000-0000-4000-8000-000000000002" }))).toEqual({ ok: true, aviso: "Ese tiempo ya no estaba apartado." });
    const borrado = estado.sesion!.supabase.escrituras[0];
    expect(borrado).toMatchObject({ op: "delete", filtros: [["corredor_id", ID.deluxe]] });
    // El bloqueo del otro corredor sigue ahí.
    expect(estado.sesion!.supabase.tablas.bloqueos_agenda.map((b) => b.corredor_id)).toContain(ID.otro);
  });
});

describe("Mis casas: solo las propias, y fotos solo en su carpeta", () => {
  /** La sesión no puede leer las casas la próxima vez. */
  const sinLeerLaCasa = () => {
    const { supabase } = estado.sesion!;
    const { from } = supabase;
    vi.spyOn(supabase, "from").mockImplementationOnce((tabla) => Object.assign(from(tabla), { maybeSingle: async () => ({ data: null, error: { code: "57014" } }) }));
  };

  it("no da permisos de subida para una casa ajena, que no existe o con una dirección cortada", async () => {
    for (const id of [ID.casaAjena, "60000000-0000-4000-8000-000000000099", "60000000", ""]) expect(await casas.pedirSubidas(id, ["a.jpg"]), id).toEqual({ error: "No encontré esa casa." });
  });

  it("si la casa no se pudo leer no dice que no existe, y queda en el registro", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const noSeLeyo = { error: "No pude leer la casa. Vuelve a intentarlo." };
    sinLeerLaCasa();
    expect(await casas.pedirSubidas(ID.casa, ["a.jpg"])).toEqual(noSeLeyo);
    sinLeerLaCasa();
    expect(await casas.registrarFotos(ID.casa, [`${ID.deluxe}/${ID.casa}/originales/1700000000-abc123.jpg`])).toEqual(noSeLeyo);
    expect(estado.admin.escrituras).toEqual([]);
    expect(registro).toHaveBeenCalledTimes(2);
    expect(registro).toHaveBeenCalledWith(expect.stringContaining("leer_casa_para_fotos"));
    registro.mockRestore();
  });

  it("los permisos de subida van a la carpeta del corredor y la casa, y tienen límite", async () => {
    const subidas = await casas.pedirSubidas(ID.casa, ["sala.JPG", "cocina.png"]);
    expect(Array.isArray(subidas) && subidas.every((s) => s.camino.startsWith(`${ID.deluxe}/${ID.casa}/originales/`))).toBe(true);
    expect(await casas.pedirSubidas(ID.casa, Array.from({ length: 13 }, (_, i) => `${i}.jpg`))).toMatchObject({ error: expect.stringMatching(/hasta 30 fotos/) });
  });

  it("registrar fotos rechaza rutas fuera de la carpeta de la casa (otro corredor, otra casa, ../)", async () => {
    const bueno = `${ID.deluxe}/${ID.casa}/originales/1700000000-abc123.jpg`;
    for (const malo of [
      `${ID.otro}/${ID.casa}/originales/1700000000-abc123.jpg`,
      `${ID.deluxe}/${ID.casaAjena}/originales/1700000000-abc123.jpg`,
      `${ID.deluxe}/${ID.casa}/originales/../../x.jpg`,
      `${ID.deluxe}/${ID.casa}/originales/1700000000-abc123.exe`,
    ]) {
      expect(await casas.registrarFotos(ID.casa, [bueno, malo]), malo).toEqual({ error: "Alguna foto no se reconoció." });
    }
    expect(estado.admin.escrituras).toEqual([]);
    expect(await casas.registrarFotos(ID.casa, [bueno])).toEqual({ guardadas: 1, descartadas: 0 });
    expect(estado.admin.escrituras[0]).toMatchObject({ tabla: "propiedades", filtros: [["corredor_id", ID.deluxe], ["id", ID.casa]] });
  });

  it("con la casa en 28 fotos y 5 nuevas guarda 2 y dice que descartó 3", async () => {
    const fotos = Array.from({ length: 28 }, (_, i) => ({ url: `https://fotos.publicas/x/${i}.jpg`, orden: i + 1 }));
    const filas = { propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-1", fotos, estado: "activa" }] };
    estado.sesion!.supabase = supabaseFalso(filas);
    estado.admin = supabaseFalso(structuredClone(filas));
    const caminos = Array.from({ length: 5 }, (_, i) => `${ID.deluxe}/${ID.casa}/originales/170000000${i}-abc123.jpg`);
    expect(await casas.registrarFotos(ID.casa, caminos)).toEqual({ guardadas: 2, descartadas: 3 });
    const e = estado.admin.escrituras[0] as { datos?: { fotos?: unknown[] } };
    expect(JSON.stringify(e)).toContain("170000000");
  });

  it("registrar fotos de una casa ajena no escribe", async () => {
    const caminos = [`${ID.otro}/${ID.casaAjena}/originales/1700000000-abc123.jpg`];
    expect(await casas.registrarFotos(ID.casaAjena, caminos)).toEqual({ error: "No encontré esa casa." });
    expect(estado.admin.escrituras).toEqual([]);
  });

  it("si las fotos no se pudieron guardar lo dice y queda en el registro", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    estado.admin.errorEn.propiedades = { code: "57014" };
    expect(await casas.registrarFotos(ID.casa, [`${ID.deluxe}/${ID.casa}/originales/1700000000-abc123.jpg`])).toEqual({ error: "No se pudieron guardar las fotos." });
    expect(registro).toHaveBeenCalledWith(expect.stringContaining("guardar_fotos_nuevas"));
    registro.mockRestore();
  });

  it("la cuenta de demostración no sube archivos", async () => {
    estado.sesion!.corredor = { ...corredor, activo: false };
    expect(await casas.pedirSubidas(ID.casa, ["a.jpg"])).toMatchObject({ error: expect.any(String) });
  });
});

// --- Correcciones de QA: dinero, agenda y horario ------------------------------------------------------

const horario = await import("@/app/panel/agenda/horario/dias");

describe("Agenda: visitas a mano revisadas en el servidor", () => {
  const lunes = [1, 2, 3, 4, 5].map((d, i) => ({ id: `h${i}`, corredor_id: ID.deluxe, dia_semana: d, hora_inicio: "08:00:00", hora_fin: "12:00:00" }));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-16T15:00:00Z")); // lunes 9:00 en Costa Rica
    estado.sesion!.supabase.tablas.horarios_visitas = structuredClone(lunes);
    estado.sesion!.supabase.tablas.citas[0] = { id: ID.cita, corredor_id: ID.deluxe, estado: "agendada", inicio: "2026-11-17T16:00:00Z", fin: "2026-11-17T17:00:00Z" };
  });
  afterEach(() => vi.useRealTimers());

  const agendar = (extra: Record<string, string>) => agenda.agendarVisita(formulario({ contacto: ID.cliente, minutos: "60", ...extra }));

  it("una hora en el pasado o una fecha que no existe no crea la visita, y lo dice en su campo", async () => {
    expect(await agendar({ fecha: "2026-11-10", hora: "10:00" })).toMatchObject({ ok: false, campo: "fecha", error: expect.stringMatching(/ya pasó/) });
    expect(await agendar({ fecha: "2026-02-31", hora: "10:00" })).toMatchObject({ ok: false, campo: "fecha" });
    expect(await agendar({ fecha: "2026-11-17", hora: "25:00" })).toMatchObject({ ok: false, campo: "hora" });
    expect(visitas.crearVisita).not.toHaveBeenCalled();
  });

  // Antes la confirmación valía para un día y una hora porque viajaba en la dirección; ahora el botón de la duda manda los mismos
  // datos del formulario con `seguro=si` (app/panel/ui/formulario.tsx).
  it("fuera del horario pregunta antes; con «Agendar igual» la agenda", async () => {
    const duda = await agendar({ fecha: "2026-11-21", hora: "10:00" });
    expect(duda).toMatchObject({ ok: false, seguir: "Agendar igual", error: expect.stringMatching(/fuera de tu horario/) });
    expect(duda).not.toHaveProperty("campo");
    expect(visitas.crearVisita).not.toHaveBeenCalled();
    expect(await agendar({ fecha: "2026-11-21", hora: "10:00", seguro: "si" })).toMatchObject({ ok: true });
    expect(visitas.crearVisita).toHaveBeenCalledTimes(1);
  });

  it("dentro del horario agenda sin preguntar", async () => {
    await agendar({ fecha: "2026-11-17", hora: "09:00" });
    expect(visitas.crearVisita).toHaveBeenCalledTimes(1);
  });

  it("mover una visita sobre un rato apartado pregunta antes; con «Moverla igual» la mueve", async () => {
    estado.sesion!.supabase.tablas.bloqueos_agenda.push({ id: "b-nuevo", corredor_id: ID.deluxe, inicio: "2026-11-18T15:00:00Z", fin: "2026-11-18T17:00:00Z" });
    const mover = (extra: Record<string, string> = {}) => agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-18", hora: "10:00", avisar: "on", ...extra }));
    expect(await mover()).toMatchObject({ ok: false, seguir: "Moverla igual", error: expect.stringMatching(/apartaste/) });
    expect(visitas.moverVisita).not.toHaveBeenCalled();
    expect(await mover({ seguro: "si" })).toMatchObject({ ok: true });
    expect(visitas.moverVisita).toHaveBeenCalledTimes(1);
  });

  it("los ratos apartados de otro corredor no cuentan", async () => {
    estado.sesion!.supabase.tablas.bloqueos_agenda.push({ id: "b-ajeno", corredor_id: ID.otro, inicio: "2026-11-18T15:00:00Z", fin: "2026-11-18T17:00:00Z" });
    expect(await agenda.moverLaVisita(formulario({ id: ID.cita, fecha: "2026-11-18", hora: "10:00" }))).toMatchObject({ ok: true });
    expect(visitas.moverVisita).toHaveBeenCalledTimes(1);
  });
});

describe("Agenda: apartar tiempo con fechas vacías o imposibles", () => {
  it("'Horas exactas' con la fecha vacía avisa en vez de dar error 500", async () => {
    for (const fecha of ["", "2026-02-31", "9999-99-99"]) {
      expect(await agenda.bloquearDesdeAgenda(formulario({ rato: "horas", fecha, hora_desde: "10:00", hora_hasta: "11:00" })), fecha).toMatchObject({ ok: false, campo: "fecha" });
    }
    expect(escrituras()).toEqual([]);
  });

  it("la hora de fin antes del inicio avisa y no guarda", async () => {
    const r = await agenda.bloquearDesdeAgenda(formulario({ rato: "horas", fecha: "2030-01-10", hora_desde: "11:00", hora_hasta: "10:00" }));
    expect(r).toMatchObject({ ok: false, campo: "hora_hasta", error: expect.stringMatching(/después del inicio/) });
    expect(escrituras()).toEqual([]);
  });
});

describe("Horario: guardar un día nunca lo deja vacío por una falla a medias", () => {
  const viejas = () => [
    { id: "v1", corredor_id: ID.deluxe, dia_semana: 1, hora_inicio: "08:00", hora_fin: "12:00" },
    { id: "v2", corredor_id: ID.deluxe, dia_semana: 2, hora_inicio: "08:00", hora_fin: "12:00" },
    { id: "ajena", corredor_id: ID.otro, dia_semana: 1, hora_inicio: "08:00", hora_fin: "17:00" },
  ];

  it("si la inserción falla, el horario de antes queda intacto", async () => {
    const db = estado.sesion!.supabase;
    db.tablas.horarios_visitas = viejas();
    db.errorEn.horarios_visitas = { code: "XX000", message: "falla" };
    expect(await horario.guardarDias(formulario({ dias: "1", desde0: "09:00", hasta0: "11:00" }))).toMatchObject({ ok: false, error: expect.stringMatching(/quedó el de antes/) });
    expect(db.tablas.horarios_visitas.map((h) => h.id)).toEqual(["v1", "v2", "ajena"]);
  });

  it("si sale bien: inserta lo nuevo, borra solo lo viejo de ese día del corredor (por id) y no toca lo de otro", async () => {
    const db = estado.sesion!.supabase;
    db.tablas.horarios_visitas = viejas();
    expect(await horario.guardarDias(formulario({ dias: "1", desde0: "09:00", hasta0: "11:00" }))).toMatchObject({ ok: true });
    const ops = db.escrituras.map((e) => e.op);
    expect(ops).toEqual(["insert", "delete"]);
    expect(db.escrituras[1].filtros).toContainEqual(["corredor_id", ID.deluxe]);
    expect(db.tablas.horarios_visitas.map((h) => [h.corredor_id, h.dia_semana, h.hora_inicio])).toEqual([
      [ID.deluxe, 2, "08:00"],
      [ID.otro, 1, "08:00"],
      [ID.deluxe, 1, "09:00"],
    ]);
  });
});
