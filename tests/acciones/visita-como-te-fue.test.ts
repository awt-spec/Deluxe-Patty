import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { ID, formulario } from "./entorno";

// «¿Cómo te fue?» (app/panel/agenda/visita/acciones.ts): el resultado y el recordatorio de un solo toque, y un solo Deshacer, con las
// acciones de verdad sobre la base en memoria. Es martes 17 de noviembre de 2026, 4:00 p. m.: la visita de Marta fue a las 2.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
const texto = vi.hoisted(() => vi.fn(async (_numero: string, _telefono: string, _texto: string) => "wamid"));
vi.mock("@/lib/asistente/dependencias", async () => {
  const { crearRepositorioSupabase } = await import("@/lib/datos/repositorio");
  const { estado } = await import("./entorno");
  const dependenciasPara = () => ({ repo: crearRepositorioSupabase(estado.admin as never), whatsapp: { texto }, registrar: () => {} });
  return { dependenciasPara, dependencias: dependenciasPara, alertar: vi.fn(), esperarAlertas: async () => {}, crearMedios: () => ({}) };
});

const { anotarComoFue, deshacerComoFue } = await import("@/app/panel/agenda/visita/acciones");

const MARTA = "20000000-0000-4000-8000-000000000004";
const NOTA = "Preguntarle qué decidió sobre Casa en Río Oro";
let db: BaseAgenda;
let foto: string;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "de-prueba");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-17T16:00")));
  db = agendaDePrueba();
  foto = db.foto();
});
afterEach(() => {
  expect(db.sinCorredor).toEqual([]);
  // Nunca se le escribe al cliente desde aquí.
  expect(texto).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const si = (r: Resultado) => {
  if (!r.ok) throw new Error(`No salió: ${r.error}`);
  return r;
};
const no = (r: Resultado) => {
  if (r.ok) throw new Error(`Salió bien: ${r.aviso}`);
  return r;
};
const anotar = (campos: Record<string, string> = {}) => anotarComoFue(formulario({ id: ID.cita, cliente: MARTA, estado: "realizada", ...campos }));
const visita = () => db.de("citas", ID.cita)!;
const marta = () => db.de("contactos", MARTA)!;

describe("Anotar cómo salió", () => {
  it("guarda el resultado, lo que contó y el recordatorio para el día elegido, y lo dice una sola vez", async () => {
    const r = si(await anotar({ opinion: "pero", como_fue: "el patio es chico", dias: "3", nota: NOTA }));
    expect(r.aviso).toBe("Listo, la visita quedó hecha. Te lo recuerdo el viernes 20 de noviembre.");
    expect(visita()).toMatchObject({ estado: "realizada" });
    expect(marta()).toMatchObject({ seguimiento_fecha: "2026-11-20", seguimiento_nota: NOTA });
    expect(db.historia(MARTA)).toEqual(["Fue a ver la casa Casa en Río Oro", "Cómo fue la visita: Le gustó, pero… el patio es chico"]);
  });

  it("sin elegir día, queda el recordatorio de siempre para mañana", async () => {
    const r = si(await anotar({ opinion: "mucho" }));
    expect(r.aviso).toContain("para mañana");
    expect(marta()).toMatchObject({ seguimiento_fecha: "2026-11-18", seguimiento_nota: "Preguntarle qué le pareció Casa en Río Oro" });
  });

  it("no llegó: con su recordatorio si lo pide, y sin él no pone ninguno", async () => {
    si(await anotar({ estado: "no_asistio" }));
    expect(visita()).toMatchObject({ estado: "no_asistio" });
    expect(marta()).toMatchObject({ seguimiento_fecha: null });
  });

  it("un solo Deshacer deja todo como estaba, también el recordatorio que ya tenía", async () => {
    Object.assign(marta(), { seguimiento_fecha: "2026-12-01", seguimiento_nota: "Llamar al banco" });
    foto = db.foto();
    const r = si(await anotar({ opinion: "mucho", como_fue: "Le encantó", dias: "1", nota: "Otra" }));
    expect(marta()).toMatchObject({ seguimiento_fecha: "2026-11-18", seguimiento_nota: "Otra" });
    si(await deshacerComoFue(aFormulario(r.deshacer!)));
    expect(db.foto()).toBe(foto);
  });

  it("si alguien cambió el recordatorio después, deshace la visita y lo cuenta", async () => {
    const r = si(await anotar({ dias: "7", nota: NOTA }));
    Object.assign(marta(), { seguimiento_fecha: "2026-12-24" });
    expect(si(await deshacerComoFue(aFormulario(r.deshacer!))).aviso).toContain("El recordatorio quedó puesto");
    expect(visita()).toMatchObject({ estado: "agendada" });
    expect(marta()).toMatchObject({ seguimiento_fecha: "2026-12-24" });
  });
});

describe("Cuando la visita no se puede anotar", () => {
  it("si todavía no pasa, pregunta sin dejar el recordatorio a medias; con «Anotarla igual» guarda las dos cosas", async () => {
    vi.setSystemTime(new Date(local("2026-11-17T09:00")));
    expect(no(await anotar({ dias: "3", nota: NOTA }))).toMatchObject({ seguir: "Anotarla igual" });
    expect(visita()).toMatchObject({ estado: "agendada" });
    expect(marta()).toMatchObject({ seguimiento_fecha: null, seguimiento_nota: null });
    si(await anotar({ dias: "3", nota: NOTA, seguro: "si" }));
    expect(marta()).toMatchObject({ seguimiento_fecha: "2026-11-20" });
  });

  it("con la visita o el cliente de otro corredor no hace nada", async () => {
    expect(no(await anotar({ id: ID.citaAjena })).error).toMatch(/No encontré/);
    expect(no(await anotar({ id: ID.citaAjena, cliente: ID.clienteAjeno, dias: "1", nota: "x" })).error).toMatch(/No encontré/);
    expect(no(await anotar({ cliente: ID.clienteAjeno, dias: "1", nota: "x" })).error).toMatch(/No encontré/);
    expect(db.foto()).toBe(foto);
  });

  it("sin decir qué pasó, lo pide", async () => {
    expect(no(await anotar({ estado: "" }))).toMatchObject({ campo: "estado" });
    expect(db.foto()).toBe(foto);
  });
});

describe("Cambiar el resultado", () => {
  it("corrige en qué quedó, y lo que ya estaba contado no se anota otra vez", async () => {
    si(await anotar({ opinion: "mucho" }));
    const antes = db.historia(MARTA).length;
    const r = si(await anotar({ corregir: "si", estado: "no_asistio", opinion: "mucho", ya: "Le gustó mucho." }));
    expect(r.aviso).toMatch(/^Corregido: no llegó\./);
    expect(visita()).toMatchObject({ estado: "no_asistio" });
    expect(db.historia(MARTA)).toHaveLength(antes + 1);
  });

  it("con lo mismo y otra frase, solo agrega la frase", async () => {
    si(await anotar({ opinion: "mucho" }));
    si(await anotar({ corregir: "si", opinion: "mucho", como_fue: "Quiere ir con el esposo", ya: "Le gustó mucho." }));
    expect(db.historia(MARTA).at(-1)).toBe("Cómo fue la visita: Le gustó mucho. Quiere ir con el esposo");
  });
});
