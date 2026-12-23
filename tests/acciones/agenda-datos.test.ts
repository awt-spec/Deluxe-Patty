import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerAgenda, leerMiDia, leerVisita, resumenMes } from "@/lib/panel/agenda-datos";
import type { Corredor } from "@/lib/datos/tipos";
import { CASA_ESCAZU, CASA_RIO_ORO, PERDIDO, agendaDePrueba, corredor as patricia, local, type BaseAgenda } from "./base-agenda";
import { ID } from "./entorno";

// Lo que leen las pantallas de la agenda, con la sesión del corredor. Es lunes 16 de noviembre de 2026, 9:00 a. m. en Costa Rica.

const corredor = patricia as unknown as Corredor;
const AHORA = new Date(local("2026-11-16T09:00"));
const MARTA = "20000000-0000-4000-8000-000000000004";
const deluxe = { corredor_id: ID.deluxe };
const propia = (archivo: string) => `https://proyecto.supabase.co/storage/v1/object/public/fotos/${ID.deluxe}/${archivo}`;
const id = (n: number) => `40000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;

const visita = (n: number, dia: string, hora: string, extra: Record<string, unknown> = {}, minutos = 60) => {
  const inicio = local(`${dia}T${hora}`);
  return { id: id(n), ...deluxe, contacto_id: ID.cliente, propiedad_id: CASA_ESCAZU, inicio, fin: new Date(Date.parse(inicio) + minutos * 60_000).toISOString(), ...extra };
};
let cuenta = 0;
const anotado = (cuando: string, texto: string, tipo = "nota", contacto = ID.cliente) => ({ id: `a${++cuenta}`, ...deluxe, contacto_id: contacto, tipo, texto, created_at: new Date(`${cuando}-06:00`).toISOString() });

let db: BaseAgenda;
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
  db = agendaDePrueba();
});
afterEach(() => {
  // Todo se lee con la sesión: nada con el backend.
  expect(db.sinCorredor).toEqual([]);
  vi.unstubAllEnvs();
});
const sesion = () => db.sesion as never;
const leer = (desde: string, hasta = desde) => leerAgenda(sesion(), corredor, desde, hasta);

describe("leerAgenda", () => {
  it("F3: trae las visitas de todos los estados, en orden, con su nota y su casa (o sin ella)", async () => {
    db.agregar(
      "citas",
      visita(1, "2026-11-12", "15:00", { estado: "realizada", notas: "Va con el esposo." }),
      visita(2, "2026-11-12", "09:00", { estado: "cancelada", propiedad_id: null }),
      visita(3, "2026-11-12", "11:00", { estado: "no_asistio" }),
      visita(4, "2026-11-13", "10:00", { estado: "confirmada" }),
      visita(5, "2026-11-13", "12:00", { estado: "agendada" }),
      visita(6, "2026-11-14", "10:00", { estado: "agendada" }),
    );
    const { visitas } = await leer("2026-11-12", "2026-11-13");
    expect(visitas.map((v) => [v.id, v.estado])).toEqual([
      [id(2), "cancelada"],
      [id(3), "no_asistio"],
      [id(1), "realizada"],
      [id(4), "confirmada"],
      [id(5), "agendada"],
    ]);
    expect(visitas[0]).toMatchObject({ casa: null, notas: null });
    expect(visitas[2]).toMatchObject({ notas: "Va con el esposo.", casa: { codigo: "DP-1", titulo: "Casa en Escazú", zona: "Escazú" }, cliente: { nombre: "Laura Mora", telefono: "+50688880001", etapa: "interesado", busca: {} } });
  });

  it("nada de otro corredor: ni sus visitas, ni su horario, ni lo que apartó", async () => {
    db.agregar("bloqueos_agenda", { id: "b1", ...deluxe, inicio: local("2026-11-18T12:00"), fin: local("2026-11-18T13:00"), motivo: "Dentista" });
    const a = await leer("2026-11-16", "2026-11-22");
    expect(a.visitas.map((v) => v.id)).toEqual([ID.cita]);
    expect(a.apartado).toEqual([{ id: "b1", inicio: "2026-11-18T18:00:00+00:00", fin: "2026-11-18T19:00:00+00:00", motivo: "Dentista" }]);
    expect(a.horarios.map((h) => h.dia_semana)).toEqual([1, 2, 3, 4, 5]);
  });

  it("F9: la que cruza la medianoche sale en los dos días, y la de las 11:59 de la noche es de su día", async () => {
    db.agregar("citas", visita(1, "2026-11-19", "23:30", {}, 90), visita(2, "2026-11-21", "23:45", {}, 15));
    expect((await leer("2026-11-19")).visitas.map((v) => v.id)).toEqual([id(1)]);
    expect((await leer("2026-11-20")).visitas.map((v) => v.id)).toEqual([id(1)]);
    expect((await leer("2026-11-21")).visitas.map((v) => v.id)).toEqual([id(2)]);
    // Termina justo a medianoche: ya no es del día siguiente.
    expect((await leer("2026-11-22")).visitas).toEqual([]);
  });

  it("trae el chat más reciente del cliente y cuándo escribió en él, aunque la visita se haya agendado a mano", async () => {
    db.agregar("citas", visita(1, "2026-11-19", "10:00"), visita(2, "2026-11-19", "12:00", { contacto_id: PERDIDO, conversacion_id: null }));
    db.agregar("conversaciones", { id: "vieja", ...deluxe, contacto_id: ID.cliente, ultimo_mensaje_cliente_at: local("2026-10-01T08:00"), updated_at: local("2026-10-01T08:00") });
    const { visitas } = await leer("2026-11-19");
    expect(visitas.map((v) => v.chat)).toEqual([ID.conversacion, null]);
    expect(visitas.map((v) => v.escribio && Date.parse(v.escribio))).toEqual([Date.parse(local("2026-11-16T08:00")), null]);
  });

  it("de la casa trae una sola foto: la primera, mejorada si la hay, y solo si es suya (en la demo, cualquiera)", async () => {
    const [mia, ajena] = [propia("casa/1.jpg"), "https://otra-parte.example/1.jpg"];
    Object.assign(db.de("propiedades", CASA_ESCAZU)!, { fotos: [{ url: mia, mejorada_url: propia("casa/1-mejorada.jpg") }, { url: propia("casa/2.jpg") }] });
    Object.assign(db.de("propiedades", CASA_RIO_ORO)!, { fotos: [{ url: ajena }] });
    db.agregar("citas", visita(1, "2026-11-17", "10:00"));
    expect((await leer("2026-11-17")).visitas.map((v) => v.casa!.portada)).toEqual([propia("casa/1-mejorada.jpg"), null]);
    const demo = await leerAgenda(sesion(), { ...corredor, activo: false }, "2026-11-17", "2026-11-17");
    expect(demo.visitas.map((v) => v.casa!.portada)).toEqual([propia("casa/1-mejorada.jpg"), ajena]);
  });

  it("si la base falla lo dice: una agenda vacía por error parecería un día libre", async () => {
    for (const tabla of ["citas", "bloqueos_agenda", "horarios_visitas"]) {
      db.falla[`select ${tabla}`] = { code: "57014" };
      await expect(leer("2026-11-17"), tabla).rejects.toThrow();
    }
    await expect(leer("2026-02-31")).rejects.toThrow();
  });
});

describe("Lo que se contó de cada visita", () => {
  const de = (visitas: { id: string; comoFue: string | null }[]) => Object.fromEntries(visitas.map((v) => [v.id, v.comoFue]));

  it("lo pone en la visita que nombra el renglón anotado con él, aunque se haya anotado tarde o en desorden", async () => {
    db.agregar(
      "citas",
      visita(1, "2026-11-03", "10:00", { estado: "realizada" }),
      visita(2, "2026-11-05", "10:00", { estado: "cancelada", propiedad_id: CASA_RIO_ORO }),
      visita(3, "2026-11-06", "10:00", { estado: "realizada", propiedad_id: CASA_RIO_ORO }),
      visita(4, "2026-11-07", "10:00", { estado: "no_asistio", propiedad_id: null }),
    );
    db.agregar(
      "actividades",
      // Canceló antes de la visita.
      anotado("2026-11-04T08:00:00", "Visita a Casa en Río Oro del jueves 5 de noviembre, 10:00 a. m. cancelada", "visita"),
      anotado("2026-11-04T08:00:01", "Cómo fue la visita: Se le enfermó la hija"),
      // El día 8 anota todo junto, empezando por la más vieja.
      anotado("2026-11-08T08:00:00", "Fue a ver la casa Casa en Escazú", "visita"),
      anotado("2026-11-08T08:00:01", "Cómo fue la visita: Le encantó la terraza"),
      anotado("2026-11-08T08:01:00", "Fue a ver la casa Casa en Río Oro", "visita"),
      anotado("2026-11-08T08:01:01", "Cómo fue la visita: La sintió oscura"),
      anotado("2026-11-08T08:02:00", "No llegó a la visita", "visita"),
      anotado("2026-11-08T08:02:01", "Cómo fue la visita: No contestó el teléfono"),
      anotado("2026-11-09T08:00:00", "Llamarla el jueves"),
    );
    const { visitas } = await leer("2026-11-01", "2026-11-15");
    expect(de(visitas)).toEqual({ [id(1)]: "Le encantó la terraza", [id(2)]: "Se le enfermó la hija", [id(3)]: "La sintió oscura", [id(4)]: "No contestó el teléfono" });
  });

  it("sin renglón al lado es de la última que ya había empezado, y queda lo último que se contó", async () => {
    db.agregar("citas", visita(1, "2026-11-03", "10:00", { estado: "realizada" }), visita(2, "2026-11-06", "10:00", { estado: "cancelada" }), visita(3, "2026-11-19", "10:00"));
    db.agregar("actividades", anotado("2026-11-03T12:00:00", "Cómo fue la visita: Le gustó"), anotado("2026-11-15T12:00:00", "Cómo fue la visita: Al final le pareció cara"));
    expect(de((await leer("2026-11-01", "2026-11-30")).visitas)).toMatchObject({ [id(1)]: "Al final le pareció cara", [id(2)]: null, [id(3)]: null });
  });

  it("lo que se cuenta después de una visita vieja se queda en la vieja", async () => {
    db.agregar("citas", visita(1, "2026-11-03", "10:00", { estado: "realizada" }), visita(2, "2026-11-10", "10:00", { estado: "realizada" }));
    db.agregar(
      "actividades",
      anotado("2026-11-10T12:00:00", "Fue a ver la casa Casa en Escazú", "visita"),
      anotado("2026-11-10T12:00:01", "Cómo fue la visita: La segunda vez midió la cocina"),
      anotado("2026-11-12T08:00:00", "Visita a Casa en Escazú del martes 3 de noviembre, 10:00 a. m., corregida: se contó cómo fue", "visita"),
      anotado("2026-11-12T08:00:01", "Cómo fue la visita: La primera vez fue sola"),
    );
    expect(de((await leer("2026-11-01", "2026-11-15")).visitas)).toEqual({ [id(1)]: "La primera vez fue sola", [id(2)]: "La segunda vez midió la cocina" });
  });

  it("canceló y volvió a agendar a la misma hora: cada una con lo suyo", async () => {
    db.agregar("citas", visita(1, "2026-11-05", "10:00", { estado: "cancelada" }), visita(2, "2026-11-05", "10:00", { estado: "realizada" }));
    const deEsa = "Visita a Casa en Escazú del jueves 5 de noviembre, 10:00 a. m.";
    db.agregar(
      "actividades",
      anotado("2026-11-04T08:00:00", `${deEsa} cancelada`, "visita"),
      anotado("2026-11-04T08:00:01", "Cómo fue la visita: Se le enfermó la hija"),
      anotado("2026-11-06T08:00:00", `${deEsa}, corregida: se contó cómo fue`, "visita"),
      anotado("2026-11-06T08:00:01", "Cómo fue la visita: Al final sí pudo"),
    );
    expect(de((await leer("2026-11-05")).visitas)).toEqual({ [id(1)]: "Se le enfermó la hija", [id(2)]: "Al final sí pudo" });
  });

  it("la que se hizo antes de su hora también guarda lo que se contó de ella, y no se lo deja a otra", async () => {
    db.agregar("citas", visita(1, "2026-11-10", "10:00", { estado: "realizada" }), visita(2, "2026-11-19", "10:00", { estado: "realizada" }), visita(3, "2026-11-20", "10:00"));
    db.agregar(
      "actividades",
      anotado("2026-11-16T08:00:00", "Visita a Casa en Escazú del jueves 19 de noviembre, 10:00 a. m., corregida: se hizo", "visita"),
      anotado("2026-11-16T08:00:01", "Cómo fue la visita: Vino antes y le gustó"),
    );
    expect(de((await leer("2026-11-01", "2026-11-30")).visitas)).toMatchObject({ [id(1)]: null, [id(2)]: "Vino antes y le gustó", [id(3)]: null });
  });

  it("cada visita dice cuáles tuvo antes ese cliente, la más reciente primero", async () => {
    db.agregar(
      "citas",
      visita(1, "2026-11-03", "10:00", { estado: "realizada" }),
      visita(2, "2026-11-10", "10:00", { estado: "no_asistio", propiedad_id: null }),
      visita(3, "2026-11-19", "10:00"),
      visita(4, "2026-11-25", "10:00"),
    );
    db.agregar("actividades", anotado("2026-11-03T12:00:00", "Cómo fue la visita: Le gustó"));
    expect((await leer("2026-11-19")).visitas[0]!.antes).toEqual([
      { id: id(2), inicio: "2026-11-10T16:00:00+00:00", estado: "no_asistio", casa: null, comoFue: null },
      { id: id(1), inicio: "2026-11-03T16:00:00+00:00", estado: "realizada", casa: "Casa en Escazú", comoFue: "Le gustó" },
    ]);
  });
});

describe("leerMiDia", () => {
  it("la ruta del día, cuántas hay cada día de esa semana y lo que falta anotar de cualquier día", async () => {
    db.agregar(
      "citas",
      visita(1, "2026-11-17", "10:00"),
      visita(2, "2026-11-19", "10:00", { estado: "cancelada" }),
      visita(3, "2026-11-22", "10:00"),
      visita(4, "2026-11-23", "10:00"),
      visita(5, "2026-11-04", "10:00"),
      visita(6, "2026-11-12", "10:00", { estado: "confirmada" }),
      visita(7, "2026-11-13", "10:00", { estado: "realizada" }),
      visita(8, "2026-10-10", "10:00"),
    );
    const d = await leerMiDia(sesion(), corredor, "2026-11-17", AHORA);
    expect(d.ruta.paradas.map((p) => [p.visita.id, p.salida])).toEqual([
      [id(1), "Sal de Lindora a las 9:35 a. m. (25 min)"],
      [ID.cita, "Sal a la 1:35 p. m. (25 min desde la anterior)"],
    ]);
    expect(d.semana).toEqual([
      { fecha: "2026-11-16", visitas: 0 },
      { fecha: "2026-11-17", visitas: 2 },
      { fecha: "2026-11-18", visitas: 0 },
      { fecha: "2026-11-19", visitas: 0 },
      { fecha: "2026-11-20", visitas: 0 },
      { fecha: "2026-11-21", visitas: 0 },
      { fecha: "2026-11-22", visitas: 1 },
    ]);
    // La de hace más de 30 días ya no es "por hacer".
    expect(d.porAnotar.map((v) => v.id)).toEqual([id(6), id(5)]);
    expect(d.horarios).toHaveLength(5);
  });

  it("un domingo es de la semana que termina ese día", async () => {
    db.agregar("citas", visita(1, "2026-11-22", "10:00"));
    const d = await leerMiDia(sesion(), corredor, "2026-11-22", AHORA);
    expect(d.semana.map((x) => x.fecha)).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"]);
    expect(d.ruta.cuantas).toBe(1);
  });

  it("si no se pudo leer lo que falta anotar, no dice que está todo al día", async () => {
    db.antes["select citas"] = () => (db.falla["select citas"] = { code: "57014" });
    await expect(leerMiDia(sesion(), corredor, "2026-11-17", AHORA)).rejects.toThrow();
  });
});

describe("leerVisita", () => {
  it("trae la visita con su salida y lo último que pasó con ese cliente", async () => {
    db.agregar("actividades", ...[1, 2, 3, 4, 5, 6].map((n) => anotado(`2026-11-1${n - 1}T08:00:00`, `Nota ${n}`, n === 6 ? "llamada" : "nota", MARTA)), anotado("2026-11-15T09:00:00", "De otra persona"));
    const v = (await leerVisita(sesion(), corredor, ID.cita, AHORA))!;
    expect(v.visita).toMatchObject({ id: ID.cita, cliente: { nombre: "Marta Ríos" }, casa: { zona: "Río Oro" } });
    expect(v.parada).toMatchObject({ salida: "Sal de Lindora a la 1:40 p. m. (20 min)", traslado: { desde: "Lindora", minutos: 20, tarde: 0 } });
    expect(v.historia.map((h) => h.texto)).toEqual(["Nota 6", "Nota 5", "Nota 4", "Nota 3", "Nota 2"]);
    expect(v.historia[0]).toEqual({ tipo: "llamada", texto: "Nota 6", autor: "corredor", cuando: "2026-11-15T14:00:00+00:00" });
  });

  it("una cancelada no lleva camino", async () => {
    Object.assign(db.de("citas", ID.cita)!, { estado: "cancelada" });
    expect(await leerVisita(sesion(), corredor, ID.cita, AHORA)).toMatchObject({ visita: { estado: "cancelada" }, parada: null });
  });

  it("la de otro corredor no existe, y un error de la base no se confunde con eso", async () => {
    expect(await leerVisita(sesion(), corredor, ID.citaAjena, AHORA)).toBeNull();
    db.falla["select citas"] = { code: "57014" };
    await expect(leerVisita(sesion(), corredor, ID.cita, AHORA)).rejects.toThrow();
  });
});

it("F10: las cifras del mes salen de lo leído aunque la cuadrícula traiga días de otros meses", async () => {
  db.agregar("citas", visita(1, "2026-10-31", "10:00", { estado: "realizada" }), visita(2, "2026-11-02", "10:00", { estado: "realizada" }), visita(3, "2026-12-01", "10:00"));
  const { visitas } = await leer("2026-10-26", "2026-12-06");
  expect(visitas).toHaveLength(4);
  expect(resumenMes(visitas, "2026-11", AHORA, corredor.zona_horaria)).toMatchObject({ visitas: 2, hechas: 1, porConfirmar: 1, canceladas: 0 });
});
