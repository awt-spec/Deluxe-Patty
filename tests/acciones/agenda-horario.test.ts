import { beforeEach, describe, expect, it, vi } from "vitest";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";
import { agendaDePrueba, local, type BaseAgenda } from "./base-agenda";
import { ID, estado, formulario } from "./entorno";

// Mi horario: los días que enseña casas, las horas exactas y las reglas de las visitas, con la sesión de la corredora.
// De lunes a viernes trabaja de 8 a 5. Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const horario = await import("@/app/panel/agenda/horario/acciones");

const FRANJA_AJENA = "80000000-0000-4000-8000-000000000009";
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
const franjas = () =>
  db.tablas.horarios_visitas
    .filter((f) => f.corredor_id === ID.deluxe)
    .map((f) => `${f.dia_semana} ${String(f.hora_inicio).slice(0, 5)}-${String(f.hora_fin).slice(0, 5)}`)
    .sort();
const deshacer = (r: Resultado) => horario.restaurarHorario(aFormulario(si(r).deshacer!));

describe("Los días que enseña casas", () => {
  it("cambia la semana entera; Deshacer devuelve también las horas especiales que tenía", async () => {
    const antes = franjas();
    const r = await horario.guardarTurnos(formulario({ m2: "on", t2: "on", m6: "on" }));
    expect(si(r).aviso).toBe("Listo, guardé tu horario.");
    expect(franjas()).toEqual(["2 08:00-12:00", "2 13:00-17:00", "6 08:00-12:00"]);
    expect(si(await deshacer(r)).aviso).toBe("Listo, volvió tu horario de antes.");
    expect(franjas()).toEqual(antes);
    // El del otro corredor sigue ahí.
    expect(db.de("horarios_visitas", FRANJA_AJENA)).toBeDefined();
  });

  it("F23: apagar todos los días pregunta antes y dice qué pasa", async () => {
    expect(no(await horario.guardarTurnos(formulario({})))).toEqual({
      ok: false,
      error: "Sin ningún día marcado, la asistente y tu sitio web dejan de ofrecer visitas. Las que ya tienes siguen en pie.",
      seguir: "Guardar sin días",
    });
    expect(db.foto()).toBe(foto);
    const r = await horario.guardarTurnos(formulario({ seguro: "si" }));
    expect(si(r).aviso).toBe("Guardado: por ahora nadie ofrece visitas nuevas.");
    expect(franjas()).toEqual([]);
    si(await deshacer(r));
    expect(franjas()).toHaveLength(5);
  });

  it("si la base falla a medias queda el horario de antes, y lo dice", async () => {
    for (const falla of ["select horarios_visitas", "insert horarios_visitas", "delete horarios_visitas"]) {
      const antes = franjas();
      db.falla[falla] = { code: "57014" };
      expect(no(await horario.guardarTurnos(formulario({ m2: "on" }))).error, falla).toMatch(/No se pudo guardar tu horario: quedó el de antes/);
      expect(franjas(), falla).toEqual(antes);
    }
  });

  it("deshacer no acepta franjas inventadas ni toca a otro corredor", async () => {
    for (const franja of ["", "{}", "[{}]", JSON.stringify([{ dia_semana: 9, hora_inicio: "08:00", hora_fin: "12:00" }]), JSON.stringify([{ dia_semana: 1, hora_inicio: "12:00", hora_fin: "08:00" }])]) {
      expect(no(await horario.restaurarHorario(formulario({ franjas: franja }))).error, franja).toMatch(/Ya no se puede deshacer/);
    }
    expect(db.foto()).toBe(foto);
    si(await horario.restaurarHorario(formulario({ franjas: JSON.stringify([{ dia_semana: 3, hora_inicio: "08:00", hora_fin: "12:00", corredor_id: ID.otro }]) })));
    expect(franjas()).toEqual(["3 08:00-12:00"]);
    expect(db.de("horarios_visitas", FRANJA_AJENA)).toBeDefined();
  });
});

describe("Horas exactas", () => {
  it("agrega una franja y se puede deshacer; cada error, en su campo", async () => {
    const r = await horario.agregarFranja(formulario({ dia: "6", desde: "09:00", hasta: "12:00", corredor_id: ID.otro }));
    expect(si(r).aviso).toBe("Listo: sábado de 9:00 a. m. a 12:00 p. m.");
    expect(franjas()).toContain("6 09:00-12:00");
    si(await horario.quitarFranja(aFormulario(si(r).deshacer!)));
    expect(db.foto()).toBe(foto);

    const mala = (campos: Record<string, string>) => horario.agregarFranja(formulario({ dia: "6", desde: "09:00", hasta: "12:00", ...campos }));
    expect(no(await mala({ dia: "" }))).toMatchObject({ campo: "dia" });
    expect(no(await mala({ dia: "7" }))).toMatchObject({ campo: "dia" });
    expect(no(await mala({ desde: "" }))).toMatchObject({ campo: "desde" });
    expect(no(await mala({ hasta: "25:00" }))).toMatchObject({ campo: "hasta" });
    expect(no(await mala({ hasta: "08:00" }))).toMatchObject({ campo: "hasta", error: "La hora de fin tiene que ser después del inicio." });
    expect(no(await mala({ dia: "1" }))).toMatchObject({ campo: "desde", error: "Se encima con otra franja del lunes, de 8:00 a. m. a 5:00 p. m." });
    expect(db.foto()).toBe(foto);
  });

  it("quita una franja con Deshacer; si es la última, pregunta antes", async () => {
    const [lunes, ...resto] = [1, 2, 3, 4, 5].map((d) => `80000000-0000-4000-8000-00000000000${d}`);
    const r = await horario.quitarFranja(formulario({ id: lunes! }));
    expect(si(r).aviso).toBe("Listo, quité el lunes de 8:00 a. m. a 5:00 p. m.");
    expect(franjas()).toHaveLength(4);
    si(await horario.agregarFranja(aFormulario(si(r).deshacer!)));
    expect(franjas()).toHaveLength(5);

    db.tablas.horarios_visitas = db.tablas.horarios_visitas.filter((f) => !resto.slice(1).includes(String(f.id)) && f.dia_semana !== 1);
    expect(franjas()).toHaveLength(1);
    expect(no(await horario.quitarFranja(formulario({ id: resto[0]! })))).toMatchObject({ seguir: "Quitarla igual", error: expect.stringMatching(/dejan de ofrecer visitas/) });
    expect(franjas()).toHaveLength(1);
    si(await horario.quitarFranja(formulario({ id: resto[0]!, seguro: "si" })));
    expect(franjas()).toEqual([]);
  });

  it("la de otro corredor no se quita, y si la base falla no dice que la quitó", async () => {
    expect(si(await horario.quitarFranja(formulario({ id: FRANJA_AJENA }))).aviso).toBe("Esa franja ya no estaba.");
    db.falla["delete horarios_visitas"] = { code: "57014" };
    expect(no(await horario.quitarFranja(formulario({ id: "80000000-0000-4000-8000-000000000001" }))).error).toMatch(/No se pudo quitar/);
    expect(db.foto()).toBe(foto);
  });
});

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
