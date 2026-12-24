import { describe, expect, it } from "vitest";
import { diaConAnio, duracionTexto, horaConArticulo, horaDeReloj } from "../lib/agenda/formato";
import { dudasDeVisita } from "../lib/agenda/revisar-hora";

const CR = "America/Costa_Rica";
const local = (iso: string) => new Date(`${iso}-06:00`);

describe("Horas y duraciones de la agenda, en palabras", () => {
  it("la una es singular: «a la 1:00», «a las 11:00»", () => {
    expect(["01:15", "13:00", "11:00", "00:30", "21:00"].map((h) => horaConArticulo(local(`2026-11-17T${h}`), CR))).toEqual(["la 1:15 a. m.", "la 1:00 p. m.", "las 11:00 a. m.", "las 12:30 a. m.", "las 9:00 p. m."]);
    const dudas = dudasDeVisita({
      inicio: local("2026-11-17T13:00"),
      fin: local("2026-11-17T14:00"),
      ahora: local("2026-11-16T09:00"),
      zona: CR,
      franjas: [],
      bloqueos: [],
      zonaCasa: "Escazú",
      otras: [{ inicio: local("2026-11-17T12:00").toISOString(), fin: local("2026-11-17T13:00").toISOString(), zona: "Río Oro" }],
    });
    expect(dudas).toEqual(["Llegarías unos 25 min tarde: antes tienes una visita en Río Oro que termina a la 1:00 p. m."]);
  });

  it("lo que dura una visita", () => {
    expect([15, 45, 60, 90, 120, 135, 61, 240].map(duracionTexto)).toEqual(["15 minutos", "45 minutos", "1 hora", "1 hora y media", "2 horas", "2 horas y 15 minutos", "1 hora y 1 minuto", "4 horas"]);
  });

  it("una hora del horario, como la guarda la base o como la escribe el formulario", () => {
    expect(["08:00:00", "13:30", "00:00", "12:00"].map(horaDeReloj)).toEqual(["8:00 a. m.", "1:30 p. m.", "12:00 a. m.", "12:00 p. m."]);
  });

  it("un día lejano lleva su año", () => {
    expect(diaConAnio(local("2036-11-20T10:00"), CR)).toBe("jueves 20 de noviembre de 2036");
  });
});
