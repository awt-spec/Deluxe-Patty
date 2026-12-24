import { describe, expect, it } from "vitest";
import {
  DIAS_AVISO_VENCIMIENTO,
  DURACION_ANUNCIO_DIAS,
  PLAZOS_RENOVAR,
  conSuFecha,
  diaEnPalabras,
  diasParaVencer,
  leerFechaVencimiento,
  leerPlazo,
  renovacion,
  sumarDiasIso,
  venceEn,
  vigencia,
} from "../lib/anuncios/vigencia";

describe("vigencia de un anuncio de Encuentra24", () => {
  it("dura 30 días y avisa 3 antes", () => {
    expect(DURACION_ANUNCIO_DIAS).toBe(30);
    expect(DIAS_AVISO_VENCIMIENTO).toBe(3);
  });

  it("vence 30 días después de publicarse, cruzando mes y año", () => {
    expect(venceEn("2026-11-13")).toBe("2026-12-13");
    expect(venceEn("2026-12-15")).toBe("2027-01-14");
    expect(venceEn("2028-02-01")).toBe("2028-03-02");
    expect(venceEn("2026-11-13T10:00:00Z")).toBe("2026-12-13");
    expect(sumarDiasIso("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("cuenta los días que faltan", () => {
    expect(diasParaVencer("2026-12-13", "2026-12-10")).toBe(3);
    expect(diasParaVencer("2026-12-13", "2026-12-13")).toBe(0);
    expect(diasParaVencer("2026-12-12", "2026-12-13")).toBe(-1);
    expect(diasParaVencer("basura", "2026-12-13")).toBeNull();
  });

  it("dice cuándo vence, en palabras de todos los días y en ámbar desde 3 días", () => {
    const hoy = "2026-12-10";
    expect(vigencia("2026-12-20", hoy)).toEqual({ tipo: "vigente", dias: 10, texto: "Vence el 20 de diciembre" });
    expect(vigencia("2026-12-14", hoy).tipo).toBe("vigente");
    expect(vigencia("2026-12-13", hoy)).toEqual({ tipo: "por_vencer", dias: 3, texto: "Vence en 3 días" });
    expect(vigencia("2026-12-11", hoy).texto).toBe("Vence mañana");
    expect(vigencia("2026-12-10", hoy).texto).toBe("Vence hoy");
    expect(vigencia("2026-12-01", hoy)).toEqual({ tipo: "vencido", dias: -9, texto: "Venció el 1 de diciembre" });
    expect(vigencia(null, hoy)).toEqual({ tipo: "sin_fecha", dias: null, texto: "" });
  });

  // Antes el tope era 120 y no dejaba poner la fecha del plan de 180 días de Encuentra24.
  it("al cambiar la fecha a mano acepta de 1 año atrás a 180 días adelante", () => {
    const hoy = "2026-12-10";
    expect(leerFechaVencimiento("2026-12-25", hoy)).toEqual({ ok: true, fecha: "2026-12-25" });
    expect(leerFechaVencimiento("2025-12-10", hoy)).toEqual({ ok: true, fecha: "2025-12-10" });
    expect(leerFechaVencimiento("2025-12-09", hoy).ok).toBe(false);
    expect(leerFechaVencimiento(sumarDiasIso(hoy, 180), hoy).ok).toBe(true);
    expect(leerFechaVencimiento(sumarDiasIso(hoy, 181), hoy)).toEqual({ ok: false, motivo: "Esa fecha queda muy lejos: elige una de los próximos 180 días." });
    expect(leerFechaVencimiento("", hoy).ok).toBe(false);
    expect(leerFechaVencimiento("2026-02-30", hoy).ok).toBe(false);
    expect(leerFechaVencimiento("mañana", hoy).ok).toBe(false);
  });

  it("se renueva por 30, 90 o 180 días; sin decir cuántos, 30", () => {
    expect(PLAZOS_RENOVAR).toEqual([30, 90, 180]);
    expect(leerPlazo("180")).toBe(180);
    expect(leerPlazo("")).toBe(30);
    expect([leerPlazo("45"), leerPlazo("-30"), leerPlazo("3e1"), leerPlazo("todos")]).toEqual([null, null, null, null]);
  });

  it("al renovar cuenta desde hoy y avisa si quedaría antes de la fecha que ya tiene", () => {
    const hoy = "2026-12-23";
    expect(renovacion("2027-04-15", hoy, 30)).toEqual({ fecha: "2027-01-22", acorta: true });
    expect(renovacion("2027-04-15", hoy, 180)).toEqual({ fecha: "2027-06-21", acorta: false });
    expect(renovacion("2026-12-08", hoy, 30)).toEqual({ fecha: "2027-01-22", acorta: false });
    expect(renovacion("2027-01-22", hoy, 30).acorta).toBe(false);
    expect(renovacion(null, hoy, 30).acorta).toBe(false);
  });

  it("dice el año solo cuando no es el de hoy: así se nota que enero es el que viene", () => {
    expect(diaEnPalabras("2027-01-22", "2026-12-23")).toBe("22 de enero de 2027");
    expect(diaEnPalabras("2026-12-25", "2026-12-23")).toBe("25 de diciembre");
  });

  it("la fecha decide si queda publicado o vencido; uno pausado sigue pausado", () => {
    const hoy = "2026-12-23";
    expect(conSuFecha("vencido", "2026-12-23", hoy)).toBe("activo");
    expect(conSuFecha("activo", "2026-12-22", hoy)).toBe("vencido");
    expect(conSuFecha("activo", null, hoy)).toBe("activo");
    expect(conSuFecha("pausado", "2026-12-22", hoy)).toBe("pausado");
  });
});
