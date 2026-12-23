import { describe, expect, it } from "vitest";
import type { Paso } from "../lib/crm/cartera";
import { textoPaso } from "../lib/panel/paso";

const ZONA = "America/Costa_Rica";
/** Miércoles 23 de diciembre, 3:00 p. m. en Costa Rica. */
const AHORA = new Date("2026-12-23T21:00:00Z");
const cr = (dia: string, h: string) => new Date(`${dia}T${h}:00-06:00`).toISOString();
const de = (p: Paso | null) => textoPaso(p, AHORA, ZONA);

describe("el próximo paso con un cliente, en palabras", () => {
  it("el que espera dice qué hacer y cuánto lleva", () => {
    expect(de({ tipo: "contestar", que: "hablar", desde: cr("2026-12-23", "12:00") })).toEqual({ texto: "Quiere hablar contigo", detalle: "hace 3 h", tono: "rojo" });
    expect(de({ tipo: "contestar", que: "respuesta", desde: cr("2026-12-22", "18:00") })).toEqual({ texto: "Revisa la respuesta", detalle: "ayer", tono: "ambar" });
    expect(de({ tipo: "contestar", que: "sin_contestar", desde: cr("2026-12-23", "14:35") })).toEqual({ texto: "Contéstale", detalle: "hace 25 min", tono: "rojo" });
  });

  it("el recordatorio usa la nota del corredor y dice si va atrasado", () => {
    const r = (cuando: "atrasado" | "hoy" | "futuro", dias: number, nota: string | null = "Mandarle el plano") => de({ tipo: "recordatorio", cuando, dias, fecha: "2026-12-20", nota });
    expect(r("atrasado", 4)).toEqual({ texto: "Mandarle el plano", detalle: "atrasado 4 días", tono: "rojo" });
    expect(r("atrasado", 1)).toMatchObject({ detalle: "era para ayer" });
    expect(r("hoy", 0)).toMatchObject({ detalle: "hoy", tono: "ambar" });
    expect(r("futuro", 1)).toMatchObject({ detalle: "mañana", tono: "gris" });
    expect(r("futuro", 5)).toMatchObject({ detalle: "en 5 días" });
    expect(r("hoy", 0, "   ")).toMatchObject({ texto: "Llamar" });
  });

  it("la visita que viene dice el día y la hora, y si falta confirmarla", () => {
    const v = (dia: string, confirmada = true) => de({ tipo: "visita", visita: "v1", inicio: cr(dia, "09:00"), confirmada });
    expect(v("2026-12-23")).toEqual({ texto: "Visita hoy, 9:00 a. m.", detalle: "confirmada", tono: "verde" });
    expect(v("2026-12-24", false)).toEqual({ texto: "Visita mañana, 9:00 a. m.", detalle: "por confirmar", tono: "ambar" });
    expect(v("2026-12-28")?.texto).toBe("Visita el lunes, 9:00 a. m.");
    expect(v("2027-01-15")?.texto).toBe("Visita el 15 ene, 9:00 a. m.");
  });

  it("los olvidados piden un próximo paso, y los que ya cerraron no tienen", () => {
    expect(de({ tipo: "resultado", visita: "v1", inicio: cr("2026-12-22", "10:00") })).toEqual({ texto: "Anota cómo salió la visita", detalle: "ayer", tono: "ambar" });
    expect(de({ tipo: "enfriado", dias: 12 })).toMatchObject({ detalle: "12 días sin moverse" });
    expect(de({ tipo: "ninguno" })).toMatchObject({ texto: "Ponle un próximo paso", detalle: null });
    expect(de(null)).toBeNull();
  });
});
