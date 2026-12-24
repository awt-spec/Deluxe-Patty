import { beforeEach, describe, expect, it, vi } from "vitest";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { ID, estado, formulario } from "./entorno";

// Mi horario: las reglas de las visitas, con la sesión de la corredora (los días y sus horas, en horario-dias.test.ts).
// De lunes a viernes trabaja de 8 a 5. Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const horario = await import("@/app/panel/agenda/horario/acciones");

let db: BaseAgenda;
let foto: string;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
  foto = db.foto();
  return () => {
    // Nada de esto necesita al backend: lo guarda la sesión, que solo ve lo suyo.
    expect(db.escrituras.filter((e) => e.quien === "backend")).toEqual([]);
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

describe("Visitas y traslados", () => {
  const guardado = () => db.de("corredores", ID.deluxe)!;
  const guardar = (campos: Record<string, string> = {}) => {
    // Cada pedido lee al corredor como está en ese momento.
    estado.sesion!.corredor = { ...guardado() };
    return horario.guardarReglasVisitas(formulario({ zona_base: "Lindora", duracion: "60", margen: "30", anticipacion: "3", horizonte: "14", ...campos }));
  };

  it("guarda las reglas y dice si no cambió nada", async () => {
    expect(si(await guardar())).toEqual({ ok: true, aviso: "Ya estaba así." });
    const r = await guardar({ duracion: "45", horizonte: "30" });
    expect(si(r).aviso).toBe("Guardado. Vale para las visitas nuevas: las que ya tienes no cambian.");
    expect(guardado()).toMatchObject({ duracion_visita_min: 45, horizonte_agenda_dias: 30, margen_visitas_min: 30 });
    estado.sesion!.corredor = { ...guardado() };
    si(await horario.guardarReglasVisitas(aFormulario(si(r).deshacer!)));
    expect(guardado()).toMatchObject({ duracion_visita_min: 60, horizonte_agenda_dias: 14 });
  });

  it("F15: el punto de salida tiene que ser una zona conocida; sugiere la parecida", async () => {
    expect(no(await guardar({ zona_base: "Narnia" }))).toEqual({ ok: false, error: "No conozco «Narnia». Escribe un lugar de la lista, como Escazú o Santa Ana.", campo: "zona_base" });
    expect(no(await guardar({ zona_base: "Escasu" }))).toMatchObject({ campo: "zona_base", error: "No conozco «Escasu». ¿Es Escazú?" });
    expect(no(await guardar({ zona_base: "Playa Hermosa" }))).toMatchObject({ campo: "zona_base", error: "Hay más de una: escribe Playa Hermosa de Garabito o Playa Hermosa de Guanacaste." });
    expect(db.foto()).toBe(foto);
    // Se guarda con el nombre de la lista, se escriba como se escriba.
    for (const [escrita, queda] of [["  santa ana ", "Santa Ana"], ["Valle del Sol", "Lindora"], ["Condominio en Guachipelín, Escazú", "Guachipelín"]]) {
      si(await guardar({ zona_base: escrita! }));
      expect(guardado()).toMatchObject({ zona_base: queda });
    }
  });

  it("sin punto de salida se puede, y dice qué se pierde", async () => {
    expect(si(await guardar({ zona_base: "" })).aviso).toMatch(/Sin punto de salida no puedo decirte a qué hora salir/);
    expect(guardado()).toMatchObject({ zona_base: null });
  });

  it("F16: cada número con su error en su campo, y no guarda nada a medias", async () => {
    const malos: [Record<string, string>, string][] = [
      [{ duracion: "5" }, "duracion"],
      [{ duracion: "" }, "duracion"],
      [{ margen: "-1" }, "margen"],
      [{ margen: "" }, "margen"],
      [{ anticipacion: "100" }, "anticipacion"],
      [{ horizonte: "0" }, "horizonte"],
      [{ horizonte: "2.5" }, "horizonte"],
    ];
    for (const [campos, campo] of malos) expect(no(await guardar({ zona_base: "Escazú", ...campos })), JSON.stringify(campos)).toMatchObject({ campo });
    expect(db.foto()).toBe(foto);
    db.falla["update corredores"] = { code: "57014" };
    expect(no(await guardar({ duracion: "45" })).error).toMatch(/No se pudo guardar/);
    expect(db.foto()).toBe(foto);
  });
});
