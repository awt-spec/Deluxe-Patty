import { beforeEach, describe, expect, it, vi } from "vitest";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { ID, formulario } from "./entorno";

// "Apartar tiempo" con botones, la pregunta de cada día y "Quitar". Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica, y
// mañana martes a las 2 hay una visita con Marta. Todo lo escribe la sesión de la corredora.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => ({ dependenciasPara: () => ({}), dependencias: () => ({}), alertar: vi.fn(), esperarAlertas: async () => {}, crearMedios: () => ({}) }));

const agenda = await import("@/app/panel/agenda/acciones");
const palabras = await import("@/app/panel/agenda/bloquear/acciones");

const BLOQUEO_AJENO = "70000000-0000-4000-8000-000000000009";
let db: BaseAgenda;
let foto: string;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
  foto = db.foto();
  return () => {
    vi.useRealTimers();
  };
});

const si = (r: Resultado) => {
  if (!r.ok) throw new Error(`No salió: ${r.error}`);
  return r;
};
const no = (r: Resultado) => {
  if (r.ok) throw new Error(`Salió bien: ${r.aviso}`);
  return r;
};
const apartar = (campos: Record<string, string>) => agenda.bloquearDesdeAgenda(formulario(campos));
const propios = () => db.tablas.bloqueos_agenda.filter((b) => b.corredor_id === ID.deluxe);

describe("Apartar tiempo", () => {
  it("T1: sin día o sin parte del día no supone «hoy, todo el día»: lo dice en su campo y no guarda nada", async () => {
    expect(no(await apartar({}))).toMatchObject({ campo: "fecha" });
    expect(no(await apartar({ rato: "todo" }))).toMatchObject({ campo: "fecha", error: "Elige el día que quieres apartar." });
    expect(no(await apartar({ fecha: "2026-11-20" }))).toMatchObject({ campo: "rato", error: "Elige qué parte del día." });
    expect(db.foto()).toBe(foto);
  });

  it("guarda lo elegido, lo cuenta con el día y la hora, y se puede deshacer", async () => {
    const r = si(await apartar({ fecha: "2026-11-20", rato: "horas", hora_desde: "14:00", hora_hasta: "16:00", motivo: "Dentista" }));
    expect(r.aviso).toBe("Tiempo apartado: viernes 20 de noviembre, de 2:00 p. m. a 4:00 p. m.");
    expect(propios()).toMatchObject([{ inicio: "2026-11-20T20:00:00+00:00", fin: "2026-11-20T22:00:00+00:00", motivo: "Dentista" }]);
    expect(db.escrituras).toMatchObject([{ quien: "sesion", op: "insert", tabla: "bloqueos_agenda" }]);
    expect(si(await agenda.quitarBloqueoAgenda(aFormulario(r.deshacer!))).aviso).toBe("Listo: esas horas vuelven a estar libres.");
    expect(db.foto()).toBe(foto);
  });

  it("solo pasa a la agenda si la pantalla lo pide", async () => {
    expect(si(await apartar({ fecha: "2026-11-20", rato: "todo" })).ir).toBeUndefined();
    expect(si(await apartar({ fecha: "2026-11-23", rato: "todo", ver_dia: "si" })).ir).toBe("/panel/agenda?vista=dia&fecha=2026-11-23");
  });

  it("F13: con las fechas al revés no guarda un solo día callado", async () => {
    expect(no(await apartar({ fecha: "2026-11-20", fecha_hasta: "2026-11-18", rato: "todo" }))).toMatchObject({ campo: "fecha_hasta", error: expect.stringMatching(/Es antes del viernes 20/) });
    expect(db.foto()).toBe(foto);
  });

  it("si ahí ya hay visitas, dice cuántas, a qué hora y con quién", async () => {
    expect(si(await apartar({ fecha: "2026-11-17", rato: "todo" })).aviso).toBe(
      "Tiempo apartado: martes 17 de noviembre, todo el día. Ojo: ya tienes 1 visita ahí y sigue en pie: 2:00 p. m. con Marta Ríos.",
    );
    // Las del otro corredor no cuentan.
    expect(si(await apartar({ fecha: "2026-11-17", rato: "manana" })).aviso).toBe("Ese rato ya estaba apartado.");
  });

  it("varios días con horas: uno por día, y Deshacer los quita todos sin tocar otros", async () => {
    si(await apartar({ fecha: "2026-11-25", rato: "todo" }));
    foto = db.foto();
    const r = si(await apartar({ fecha: "2026-11-18", fecha_hasta: "2026-11-20", rato: "manana" }));
    expect(propios()).toHaveLength(4);
    si(await agenda.quitarBloqueoAgenda(aFormulario(r.deshacer!)));
    expect(db.foto()).toBe(foto);
  });

  it("repetido no se guarda dos veces, y no ofrece deshacer lo que no hizo", async () => {
    si(await apartar({ fecha: "2026-11-20", rato: "todo" }));
    expect(si(await apartar({ fecha: "2026-11-20", rato: "tarde" }))).toEqual({ ok: true, aviso: "Ese rato ya estaba apartado." });
    expect(propios()).toHaveLength(1);
  });

  it("con diez años de corrido pregunta antes", async () => {
    const campos = { fecha: "2026-11-20", fecha_hasta: "2036-11-20", rato: "todo" };
    expect(no(await apartar(campos))).toEqual({ ok: false, error: "Son 3.654 días seguidos, hasta el jueves 20 de noviembre de 2036.", seguir: "Apartarlos igual" });
    expect(db.foto()).toBe(foto);
    si(await apartar({ ...campos, seguro: "si" }));
    expect(propios()).toHaveLength(1);
  });

  it("si la base falla dice la verdad: no lo apartó, o lo apartó y no pudo revisar las visitas", async () => {
    db.falla["insert bloqueos_agenda"] = { code: "57014" };
    expect(no(await apartar({ fecha: "2026-11-17", rato: "todo" })).error).toMatch(/No se pudo apartar/);
    db.falla["select citas"] = { code: "57014" };
    expect(si(await apartar({ fecha: "2026-11-17", rato: "todo" })).aviso).toBe("Tiempo apartado: martes 17 de noviembre, todo el día. No pude revisar si ya tienes visitas ahí.");
  });
});

describe("Quitar tiempo apartado", () => {
  const quitar = (campos: Record<string, string>) => agenda.quitarBloqueoAgenda(formulario(campos));

  it("lo quita, y Deshacer lo vuelve a apartar igual", async () => {
    si(await apartar({ fecha: "2026-11-20", rato: "tarde", motivo: "Dentista" }));
    const antes = propios().map(({ inicio, fin, motivo }) => ({ inicio, fin, motivo }));
    const r = si(await quitar({ id: String(propios()[0]!.id) }));
    expect(propios()).toEqual([]);
    expect(si(await agenda.restaurarBloqueo(aFormulario(r.deshacer!))).aviso).toBe("Listo, quedó apartado otra vez.");
    expect(propios().map(({ inicio, fin, motivo }) => ({ inicio, fin, motivo }))).toEqual(antes);
  });

  it("si falla lo dice: antes contestaba que esas horas ya estaban libres", async () => {
    si(await apartar({ fecha: "2026-11-20", rato: "tarde" }));
    foto = db.foto();
    db.falla["delete bloqueos_agenda"] = { code: "57014" };
    expect(no(await quitar({ id: String(propios()[0]!.id) })).error).toMatch(/No se pudo quitar: ese tiempo sigue apartado/);
    expect(db.foto()).toBe(foto);
  });

  it("el de otro corredor, uno que ya no está o un id inventado no quitan nada", async () => {
    for (const id of [BLOQUEO_AJENO, "70000000-0000-4000-8000-000000000001", "", "1 or 1=1"]) {
      expect(si(await quitar({ id }))).toEqual({ ok: true, aviso: "Ese tiempo ya no estaba apartado." });
    }
    expect(db.foto()).toBe(foto);
  });
});

describe("Volver a apartar lo que se quitó", () => {
  const restaurar = (filas: string) => agenda.restaurarBloqueo(formulario({ filas }));

  it("solo acepta ratos de verdad, y siempre quedan en su propia agenda", async () => {
    const bueno = { inicio: local("2026-11-20T12:00"), fin: local("2026-11-20T18:00"), motivo: null };
    for (const filas of ["", "no es json", "{}", "[]", "[null]", JSON.stringify([{ ...bueno, fin: bueno.inicio }]), JSON.stringify([{ ...bueno, inicio: "ayer" }]), JSON.stringify([{ ...bueno, motivo: "x".repeat(301) }]), JSON.stringify(Array(63).fill(bueno))]) {
      expect(no(await restaurar(filas)).error, filas.slice(0, 40)).toMatch(/Ya no se puede deshacer/);
    }
    expect(db.foto()).toBe(foto);
    si(await restaurar(JSON.stringify([{ ...bueno, corredor_id: ID.otro, id: BLOQUEO_AJENO }])));
    expect(propios()).toMatchObject([{ corredor_id: ID.deluxe, motivo: null }]);
    expect(db.tablas.bloqueos_agenda).toHaveLength(2);
  });
});

describe("Con palabras, cuando la base falla: nunca queda más ni menos de lo que dice", () => {
  const RATO = "70000000-0000-4000-8000-000000000021";
  const conRato = (inicio: string, fin: string, motivo: string | null = null) => {
    db.agregar("bloqueos_agenda", { id: RATO, corredor_id: ID.deluxe, inicio: local(inicio), fin: local(fin), motivo });
    foto = db.foto();
  };
  const ratos = () => propios().map(({ inicio, fin, motivo }) => ({ inicio, fin, motivo }));
  const tarde = { desde: "2026-11-20", hasta: "2026-11-20", rato: "tarde", hora_inicio: null, hora_fin: null, motivo: null };
  const silencio = () => vi.spyOn(console, "error").mockImplementation(() => {});

  it("si no pudo leer lo apartado o las visitas, lo dice: antes contestaba «no tienes nada apartado» o callaba el choque", async () => {
    const registro = silencio();
    conRato("2026-11-20T00:00", "2026-11-21T00:00");
    db.falla["select bloqueos_agenda"] = { code: "57014" };
    expect(await palabras.entenderApartadoPanel("quita lo del viernes")).toMatchObject({ ok: false, motivo: expect.stringContaining("Inténtalo de nuevo") });
    db.falla["select citas"] = { code: "57014" };
    expect(await palabras.entenderApartadoPanel("apartar el martes de 2 pm a 4 pm")).toMatchObject({ ok: false });
    expect(await palabras.entenderApartadoPanel("apartar el martes de 2 pm a 4 pm")).toMatchObject({ ok: true, propuesta: { apartados: [{ choques: [{ texto: "Ojo: tienes una visita con Marta Ríos a las 2:00 p. m." }] }] } });
    registro.mockRestore();
  });

  it("cambiar un rato por otro es todo o nada: si lo nuevo no se pudo apartar, lo de antes vuelve", async () => {
    conRato("2026-11-20T08:00", "2026-11-20T12:00", "Banco");
    const antes = ratos();
    db.falla["insert bloqueos_agenda"] = { code: "57014" };
    expect(await palabras.guardarApartadosPanel([tarde], [RATO])).toEqual({ ok: false, motivo: "No se pudo apartar ese tiempo. Todo quedó como estaba: inténtalo de nuevo." });
    expect(ratos()).toEqual(antes);
    // Con la base sin contestar no se quita nada a ciegas.
    db.falla["select bloqueos_agenda"] = { code: "57014" };
    expect(await palabras.guardarApartadosPanel([tarde], [String(propios()[0]!.id)])).toMatchObject({ ok: false });
    expect(ratos()).toEqual(antes);
  });

  it("y si ni eso se pudo, dice qué rato se quedó sin apartar", async () => {
    conRato("2026-11-20T08:00", "2026-11-20T12:00", "Banco");
    Object.defineProperty(db.falla, "insert bloqueos_agenda", { get: () => ({ code: "57014" }), set: () => {} });
    const r = await palabras.guardarApartadosPanel([tarde], [RATO]);
    expect(r).toMatchObject({ ok: false, motivo: "No se pudo apartar ese tiempo, y esto que tenías quedó sin apartar: viernes 20 de noviembre, de 8:00 a. m. a 12:00 p. m. Vuelve a apartarlo." });
    expect(propios()).toEqual([]);
  });

  it("Deshacer no dice que quedó como estaba si no pudo volver a poner lo quitado; medio año apartado también vuelve", async () => {
    conRato("2026-11-01T00:00", "2027-05-01T00:00", "Permiso");
    const antes = ratos();
    const g = await palabras.guardarApartadosPanel([], [RATO]);
    if (!g.ok) throw new Error(g.motivo);
    db.falla["insert bloqueos_agenda"] = { code: "57014" };
    expect(await palabras.deshacerApartadosPanel(g.ids, g.quitados)).toEqual({ ok: false, motivo: "No pude volver a poner lo que quitaste. Inténtalo de nuevo." });
    expect(await palabras.deshacerApartadosPanel(g.ids, g.quitados)).toMatchObject({ ok: true, texto: "Listo, lo dejé como estaba." });
    expect(ratos()).toEqual(antes);
  });
});

describe("El enlace del calendario", () => {
  it("lo cambia solo para su corredor; si falla, lo dice", async () => {
    Object.assign(db.de("corredores", ID.otro)!, { token_calendario: "t-otro" });
    expect(si(await agenda.cambiarEnlaceCalendario()).aviso).toMatch(/el enlace anterior ya no funciona/);
    expect(String(db.de("corredores", ID.deluxe)!.token_calendario)).toMatch(/^[0-9a-f]{64}$/);
    expect(db.de("corredores", ID.otro)).toMatchObject({ token_calendario: "t-otro" });
    db.falla["update corredores"] = { code: "57014" };
    expect(no(await agenda.cambiarEnlaceCalendario()).error).toMatch(/No se pudo cambiar el enlace/);
  });
});
