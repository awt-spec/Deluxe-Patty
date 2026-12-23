import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abrir, sellar } from "../lib/panel/sello";

// Lo que se manda en "Deshacer" va y vuelve por el navegador: al volver tiene que ser lo mismo que salió.

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "de-prueba");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const datos = { visita: "v1", cita: { antes: null, quedo: { estado: "agendada", notas: "Llevar el plano: «ñ» y 🏡" } } };
const ahora = new Date("2026-11-16T15:00:00Z");
const alCabo = (minutos: number) => new Date(ahora.getTime() + minutos * 60_000);
const firmado = (para: string) => sellar(para, datos, ahora)!;

describe("sellar y abrir", () => {
  it("vuelve igual a quien le toca, durante una hora", () => {
    const sello = firmado("visita:c1");
    expect(abrir("visita:c1", sello, alCabo(59))).toEqual(datos);
    expect(abrir("visita:c1", sello, alCabo(61))).toBeNull();
  });

  it("no abre para otro corredor ni para otra cosa, ni con un sello cambiado o inventado", () => {
    const sello = firmado("visita:c1");
    expect(abrir("visita:c2", sello, ahora)).toBeNull();
    expect(abrir("etapa:c1", sello, ahora)).toBeNull();
    for (const malo of ["", ".", "hola", `${sello}x`, `x${sello}`, sello.slice(0, -1), sello.split(".")[0]!, sello.toUpperCase()]) expect(abrir("visita:c1", malo, ahora), malo).toBeNull();
    // El mismo contenido con otra llave.
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "otra-de-prueba");
    expect(abrir("visita:c1", sello, ahora)).toBeNull();
  });

  it("sin con qué firmar no ofrece deshacer, ni abre lo que venga", () => {
    const sello = firmado("visita:c1");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(sellar("visita:c1", datos, ahora)).toBeNull();
    expect(abrir("visita:c1", sello, ahora)).toBeNull();
  });
});
