import { describe, expect, it } from "vitest";
import {
  DIAS_AVISO_VENCIMIENTO,
  DURACION_ANUNCIO_DIAS,
  diasParaVencer,
  leerFechaVencimiento,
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

  it("al cambiar la fecha a mano acepta de 1 año atrás a 120 días adelante", () => {
    const hoy = "2026-12-10";
    expect(leerFechaVencimiento("2026-12-25", hoy)).toEqual({ ok: true, fecha: "2026-12-25" });
    expect(leerFechaVencimiento("2025-12-10", hoy)).toEqual({ ok: true, fecha: "2025-12-10" });
    expect(leerFechaVencimiento("2025-12-09", hoy).ok).toBe(false);
    expect(leerFechaVencimiento(sumarDiasIso(hoy, 120), hoy).ok).toBe(true);
    expect(leerFechaVencimiento(sumarDiasIso(hoy, 121), hoy).ok).toBe(false);
    expect(leerFechaVencimiento("", hoy).ok).toBe(false);
    expect(leerFechaVencimiento("2026-02-30", hoy).ok).toBe(false);
    expect(leerFechaVencimiento("mañana", hoy).ok).toBe(false);
  });
});
