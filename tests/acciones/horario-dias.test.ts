import { beforeEach, describe, expect, it, vi } from "vitest";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { ID, estado, formulario } from "./entorno";

// Mi horario, un día a la vez (app/panel/agenda/horario/dias.ts): cambia ese día y ningún otro, con la sesión de la corredora y con las
// reglas de la base en memoria. De lunes a viernes trabaja de 8 a 5. Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const { guardarDias, restaurarDias } = await import("@/app/panel/agenda/horario/dias");

const FRANJA_AJENA = "80000000-0000-4000-8000-000000000009";
let db: BaseAgenda;
let foto: string;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
  foto = db.foto();
  return () => {
    // Lo guarda la sesión, que solo ve lo suyo: el backend no hace falta.
    expect(db.escrituras.filter((e) => e.quien === "backend")).toEqual([]);
    expect(db.de("horarios_visitas", FRANJA_AJENA)).toBeDefined();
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
const franjas = (corredor: string = ID.deluxe) =>
  db.tablas.horarios_visitas!
    .filter((f) => f.corredor_id === corredor)
    .map((f) => `${f.dia_semana} ${String(f.hora_inicio).slice(0, 5)}-${String(f.hora_fin).slice(0, 5)}`)
    .sort();
const guardar = (campos: Record<string, string>) => guardarDias(formulario(campos));
const deshacer = (r: Resultado) => restaurarDias(aFormulario(si(r).deshacer!));

describe("Las horas de un día", () => {
  it("cambia solo ese día, lo dice con sus horas y Deshacer lo deja como estaba", async () => {
    const antes = franjas();
    const r = si(await guardar({ dias: "3", desde0: "09:00", hasta0: "11:30", desde1: "14:00", hasta1: "18:00" }));
    expect(r.aviso).toBe("Listo. Miércoles, de 9 a 11:30 a. m. y de 2 a 6 p. m.");
    expect(franjas()).toEqual([...antes.filter((f) => !f.startsWith("3 ")), "3 09:00-11:30", "3 14:00-18:00"].sort());
    expect(si(await deshacer(r)).aviso).toBe("Listo, volvieron las horas de antes.");
    expect(franjas()).toEqual(antes);
  });

  it("pone lo mismo en varios días de una vez, también repetidos o en una lista", async () => {
    const f = formulario({ dias: "6,0", desde0: "09:00", hasta0: "12:00" });
    f.append("dias", "6");
    const r = si(await guardarDias(f));
    expect(r.aviso).toBe("Listo. Sábado y domingo, de 9 a. m. a mediodía.");
    expect(franjas().filter((x) => /^[06]/.test(x))).toEqual(["0 09:00-12:00", "6 09:00-12:00"]);
    si(await deshacer(r));
    expect(franjas().filter((x) => /^[06]/.test(x))).toEqual([]);
  });

  it("apaga un día; las visitas que ya tiene siguen en pie", async () => {
    const citas = JSON.stringify(db.tablas.citas);
    const r = si(await guardar({ dias: "2", cerrar: "si" }));
    expect(r.aviso).toBe("Martes: ya no se ofrecen visitas. Las que ya tienes siguen en pie.");
    expect(franjas().some((x) => x.startsWith("2 "))).toBe(false);
    expect(JSON.stringify(db.tablas.citas)).toBe(citas);
    si(await deshacer(r));
    expect(franjas().some((x) => x.startsWith("2 "))).toBe(true);
  });

  it("guardar lo mismo no escribe nada", async () => {
    const [desde0, hasta0] = franjas().find((x) => x.startsWith("4 "))!.slice(2).split("-") as [string, string];
    expect(si(await guardar({ dias: "4", desde0, hasta0 })).aviso).toBe("Ya estaba así.");
    expect(si(await guardar({ dias: "0", cerrar: "si" })).aviso).toBe("Ya estaba así.");
    expect(db.foto()).toBe(foto);
  });
});

describe("Cuidados", () => {
  it("F23: quedarse sin ningún día pregunta antes y dice qué pasa", async () => {
    const r = no(await guardar({ dias: "1,2,3,4,5", cerrar: "si" }));
    expect(r).toMatchObject({ seguir: "Quitarlo igual", error: expect.stringContaining("dejan de ofrecer visitas") });
    expect(db.foto()).toBe(foto);
    const hecho = si(await guardar({ dias: "1,2,3,4,5", cerrar: "si", seguro: "si" }));
    expect(franjas()).toEqual([]);
    si(await deshacer(hecho));
    expect(franjas()).toHaveLength(5);
  });

  it("sin día, sin horas o con horas al revés no toca nada y dice en qué campo está el error", async () => {
    expect(no(await guardar({ desde0: "08:00", hasta0: "12:00" })).campo).toBe("dias");
    expect(no(await guardar({ dias: "9", desde0: "08:00", hasta0: "12:00" })).campo).toBe("dias");
    expect(no(await guardar({ dias: "1" })).campo).toBe("desde0");
    expect(no(await guardar({ dias: "1", desde0: "08:00", hasta0: "12:00", desde1: "15:00", hasta1: "14:00" })).campo).toBe("hasta1");
    expect(db.foto()).toBe(foto);
  });

  it("si la base falla a medias quedan las horas de antes, y lo dice", async () => {
    for (const falla of ["select horarios_visitas", "insert horarios_visitas", "delete horarios_visitas"]) {
      const antes = franjas();
      db.falla[falla] = { code: "57014" };
      expect(no(await guardar({ dias: "3", desde0: "09:00", hasta0: "10:00" })).error, falla).toMatch(/quedó el de antes/);
      expect(franjas(), falla).toEqual(antes);
    }
  });

  it("nunca toca el horario de otro corredor, ni al deshacer con lo que mande el navegador", async () => {
    const ajeno = db.tablas.horarios_visitas!.find((f) => f.id === FRANJA_AJENA)!;
    const antes = JSON.stringify(ajeno);
    si(await guardar({ dias: "0,1,2,3,4,5,6", desde0: "10:00", hasta0: "11:00" }));
    si(await restaurarDias(formulario({ dias: "0,1,2,3,4,5,6", franjas: "[]" })));
    expect(JSON.stringify(db.de("horarios_visitas", FRANJA_AJENA))).toBe(antes);
    // Un horario de un día que no se cambió, o algo que no es un horario, no se repone.
    for (const franjas of ['[{"dia_semana":5,"hora_inicio":"08:00","hora_fin":"12:00"}]', "nada", '[{"dia_semana":1}]']) {
      const foto2 = db.foto();
      expect(no(await restaurarDias(formulario({ dias: "1", franjas }))).error).toContain("Ya no se puede deshacer");
      expect(db.foto()).toBe(foto2);
    }
  });

  it("nombra a la asistente como se llama", async () => {
    estado.sesion!.corredor.nombre_asistente = "Lola";
    expect(no(await guardar({ dias: "1,2,3,4,5", cerrar: "si" })).error).toContain("Lola y tu sitio web");
  });
});
