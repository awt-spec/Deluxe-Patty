import { describe, expect, it } from "vitest";
import { avisoDeApartado, leerApartado } from "../lib/agenda/leer-apartado";

// Los botones de "Apartar tiempo". Lunes 16 de noviembre de 2026, 3:00 p. m. en Costa Rica.
const zona = "America/Costa_Rica";
const local = (iso: string) => new Date(`${iso}:00-06:00`);
const ahora = local("2026-11-16T15:00");
const leer = (campos: Record<string, string>) => leerApartado({ get: (k) => campos[k] ?? null }, zona, ahora);
const filas = (campos: Record<string, string>) => {
  const r = leer(campos);
  if (!r.ok) throw new Error(r.error);
  return r.filas.map((f) => [f.inicio, f.fin].map((x) => new Date(new Date(x).getTime() - 6 * 3_600_000).toISOString().slice(0, 16)));
};

describe("leerApartado", () => {
  it("un día entero, una parte del día u horas exactas", () => {
    expect(filas({ fecha: "2026-11-20", rato: "todo" })).toEqual([["2026-11-20T00:00", "2026-11-21T00:00"]]);
    expect(filas({ fecha: "2026-11-20", rato: "tarde" })).toEqual([["2026-11-20T12:00", "2026-11-20T18:00"]]);
    expect(filas({ fecha: "2026-11-20", rato: "horas", hora_desde: "14:15", hora_hasta: "16:00" })).toEqual([["2026-11-20T14:15", "2026-11-20T16:00"]]);
  });

  it("varios días: enteros, un solo apartado de punta a punta; con horas, uno por día", () => {
    expect(filas({ fecha: "2026-11-20", fecha_hasta: "2026-11-22", rato: "todo" })).toEqual([["2026-11-20T00:00", "2026-11-23T00:00"]]);
    expect(filas({ fecha: "2026-11-20", fecha_hasta: "2026-11-21", rato: "manana" })).toEqual([
      ["2026-11-20T07:00", "2026-11-20T12:00"],
      ["2026-11-21T07:00", "2026-11-21T12:00"],
    ]);
    // El mismo día en las dos fechas es un solo día.
    expect(filas({ fecha: "2026-11-20", fecha_hasta: "2026-11-20", rato: "todo" })).toHaveLength(1);
  });

  it("T1: sin día o sin parte del día no supone ninguno: lo pregunta en su campo", () => {
    expect(leer({ rato: "todo" })).toEqual({ ok: false, error: "Elige el día que quieres apartar.", campo: "fecha" });
    expect(leer({ fecha: "2026-11-20" })).toEqual({ ok: false, error: "Elige qué parte del día.", campo: "rato" });
    // Antes, un rato desconocido apartaba el día entero.
    expect(leer({ fecha: "2026-11-20", rato: "toString" })).toMatchObject({ ok: false, campo: "rato" });
    expect(leer({ fecha: "2026-02-31", rato: "todo" })).toMatchObject({ ok: false, campo: "fecha" });
  });

  it("F13: el «hasta» antes del día elegido no se ignora callado", () => {
    expect(leer({ fecha: "2026-11-20", fecha_hasta: "2026-11-18", rato: "todo" })).toEqual({
      ok: false,
      error: "Es antes del viernes 20 de noviembre, el día que elegiste arriba.",
      campo: "fecha_hasta",
    });
    expect(leer({ fecha: "2026-11-20", fecha_hasta: "2026-11-31", rato: "todo" })).toMatchObject({ ok: false, campo: "fecha_hasta" });
  });

  it("horas que faltan o al revés: en el campo de la hora", () => {
    const horas = (hora_desde: string, hora_hasta: string) => leer({ fecha: "2026-11-20", rato: "horas", hora_desde, hora_hasta });
    expect(horas("", "16:00")).toMatchObject({ ok: false, campo: "hora_desde" });
    expect(horas("14:00", "")).toMatchObject({ ok: false, campo: "hora_hasta" });
    expect(horas("16:00", "14:00")).toMatchObject({ ok: false, campo: "hora_hasta", error: "La hora de fin tiene que ser después del inicio." });
  });

  it("lo que ya pasó no se aparta; de varios días, solo los que faltan", () => {
    expect(leer({ fecha: "2026-11-13", rato: "todo" })).toEqual({ ok: false, error: "Ese día ya pasó.", campo: "fecha" });
    expect(leer({ fecha: "2026-11-16", rato: "manana" })).toEqual({ ok: false, error: "Ese rato de hoy ya pasó.", campo: "rato" });
    expect(leer({ fecha: "2026-11-16", rato: "horas", hora_desde: "09:00", hora_hasta: "10:00" })).toMatchObject({ ok: false, campo: "hora_hasta" });
    expect(filas({ fecha: "2026-11-16", fecha_hasta: "2026-11-17", rato: "manana" })).toEqual([["2026-11-17T07:00", "2026-11-17T12:00"]]);
    // Hoy todavía no termina.
    expect(filas({ fecha: "2026-11-16", rato: "todo" })).toHaveLength(1);
  });

  it("muchísimos días suele ser el año mal escrito: con horas no se puede, enteros se pregunta", () => {
    expect(leer({ fecha: "2026-11-20", fecha_hasta: "2036-11-20", rato: "tarde" })).toMatchObject({ ok: false, campo: "fecha_hasta", error: expect.stringMatching(/hasta 62 días/) });
    const r = leer({ fecha: "2026-11-20", fecha_hasta: "2036-11-20", rato: "todo" });
    expect(r).toMatchObject({ ok: true, duda: "Son 3.654 días seguidos, hasta el jueves 20 de noviembre de 2036." });
    expect(leer({ fecha: "2026-11-20", fecha_hasta: "2026-12-20", rato: "todo" })).toMatchObject({ ok: true, duda: null });
  });

  it("el motivo se guarda limpio; larguísimo, se dice en vez de cortarlo", () => {
    expect(leer({ fecha: "2026-11-20", rato: "todo", motivo: "  Dentista  " })).toMatchObject({ filas: [{ motivo: "Dentista" }] });
    expect(leer({ fecha: "2026-11-20", rato: "todo", motivo: "x".repeat(301) })).toMatchObject({ ok: false, campo: "motivo" });
  });
});

describe("avisoDeApartado", () => {
  const aviso = (campos: Record<string, string>, visitas: { inicio: string; fin: string; cliente: string | null }[] = []) => {
    const r = leer(campos);
    if (!r.ok) throw new Error(r.error);
    return avisoDeApartado(r.filas, visitas, zona);
  };
  const visita = (dia: string, desde: string, hasta: string, cliente: string | null) => ({ inicio: local(`${dia}T${desde}`).toISOString(), fin: local(`${dia}T${hasta}`).toISOString(), cliente });

  it("dice lo que quedó apartado", () => {
    expect(aviso({ fecha: "2026-11-20", rato: "todo" })).toBe("Tiempo apartado: viernes 20 de noviembre, todo el día.");
    expect(aviso({ fecha: "2026-11-20", rato: "tarde" })).toBe("Tiempo apartado: viernes 20 de noviembre, de 12:00 p. m. a 6:00 p. m.");
    expect(aviso({ fecha: "2026-11-20", fecha_hasta: "2026-11-22", rato: "todo" })).toBe("Tiempo apartado: viernes 20 de noviembre al domingo 22 de noviembre.");
    expect(aviso({ fecha: "2026-11-20", fecha_hasta: "2026-11-22", rato: "tarde" })).toBe("Tiempo apartado: viernes 20 de noviembre al domingo 22 de noviembre, de 12:00 p. m. a 6:00 p. m. cada día.");
  });

  it("si ya tiene visitas ahí, cuántas y cuándo", () => {
    const dos = [visita("2026-11-20", "09:00", "10:00", "Laura"), visita("2026-11-20", "11:00", "12:00", "Pedro"), visita("2026-11-20", "13:00", "14:00", "No cae ahí")];
    expect(aviso({ fecha: "2026-11-20", rato: "manana" }, dos)).toBe(
      "Tiempo apartado: viernes 20 de noviembre, de 7:00 a. m. a 12:00 p. m. Ojo: ya tienes 2 visitas ahí y siguen en pie: 9:00 a. m. con Laura y 11:00 a. m. con Pedro.",
    );
    expect(aviso({ fecha: "2026-11-20", rato: "todo" }, [visita("2026-11-20", "09:00", "10:00", null)])).toMatch(/Ojo: ya tienes 1 visita ahí y sigue en pie: 9:00 a\. m\.$/);
  });

  it("de varios días, con su día; y si son muchas, las primeras", () => {
    const muchas = [20, 21, 22, 23, 24].map((d) => visita(`2026-11-${d}`, "09:00", "10:00", "Laura"));
    expect(aviso({ fecha: "2026-11-20", fecha_hasta: "2026-11-24", rato: "todo" }, muchas)).toMatch(
      /Ojo: ya tienes 5 visitas ahí y siguen en pie: Vie 20 nov · 9:00 a\. m\. con Laura, Sáb 21 nov · 9:00 a\. m\. con Laura, Dom 22 nov · 9:00 a\. m\. con Laura y 2 más\.$/,
    );
  });
});
