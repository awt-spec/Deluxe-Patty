import { describe, expect, it } from "vitest";
import { estadoDe, pasaFiltro, silencioDe, textoDelChat, vistaDe, type ChatEnLista, type UltimoMensaje } from "../lib/panel/bandeja-reglas";
import { coincide } from "../lib/panel/formato-panel";

const ahora = new Date("2026-12-23T17:00:00Z");
const hace = (min: number) => new Date(ahora.getTime() - min * 60_000).toISOString();
const m = (x: Partial<UltimoMensaje> = {}): UltimoMensaje => ({ contenido: "Hola", direccion: "entrante", autor: "cliente", tipo: "texto", created_at: hace(60), estado_entrega: null, ...x });
const estado = (x: Partial<Parameters<typeof estadoDe>[0]>) => estadoDe({ estado: "abierta", control: "asistente", conBorrador: false, ultimo: m({ direccion: "saliente", autor: "asistente" }), ...x }, ahora);

describe("en qué está cada chat", () => {
  it("de lo más urgente a lo más tranquilo", () => {
    expect(estado({ estado: "cerrada", conBorrador: true })).toBe("cerrado");
    expect(estado({ conBorrador: true, estado: "escalada" })).toBe("respuesta");
    expect(estado({ estado: "escalada" })).toBe("hablar");
    expect(estado({ ultimo: m() })).toBe("sin_contestar");
    expect(estado({ ultimo: m(), control: "corredor" })).toBe("sin_contestar");
    expect(estado({ control: "corredor" })).toBe("tuyo");
    expect(estado({})).toBe("asistente");
    expect(estado({ ultimo: null })).toBe("asistente");
  });
  it("recién escrito no está sin contestar: la asistente puede estar respondiendo", () => {
    expect(estado({ ultimo: m({ created_at: hace(2) }) })).toBe("asistente");
  });
  it("cuántos días lleva callado", () => {
    expect(silencioDe(m({ direccion: "saliente", created_at: hace(60 * 24 * 4 + 5) }), ahora)).toBe(4);
    expect(silencioDe(m(), ahora)).toBeNull();
    expect(silencioDe(null, ahora)).toBeNull();
  });
});

describe("lo que se lee en la lista", () => {
  it("una línea, sin saltos ni asteriscos; los archivos con su nombre", () => {
    expect(vistaDe(m({ contenido: "*Casa en Escazú*\n• Precio: $480.000\n_Con jardín_" }))).toBe("Casa en Escazú • Precio: $480.000 Con jardín");
    expect(vistaDe(m({ contenido: null, tipo: "imagen" }))).toBe("Foto");
    expect(vistaDe(m({ contenido: "  ", tipo: "audio" }))).toBe("Nota de voz");
    expect(vistaDe(m({ contenido: null, tipo: "otro" }))).toBe("Archivo");
    expect(vistaDe(m({ contenido: "2 * 3 * 4 = 24" }))).toBe("2 * 3 * 4 = 24");
    expect(vistaDe(null)).toBe("Todavía no hay mensajes");
  });
});

describe("filtros", () => {
  const chat = (x: Partial<ChatEnLista>): ChatEnLista => ({
    id: "1",
    contacto: { id: "c", nombre: "Ana Solís", telefono: "+50688000001", etapa: "interesado" },
    estado: "asistente",
    ultimo: m(),
    vista: "¿Tiene piscina?",
    cuando: hace(1),
    abierto: true,
    silencio: null,
    ...x,
  });
  it("te esperan: pidió hablar, respuesta lista o nadie contestó", () => {
    expect((["hablar", "respuesta", "sin_contestar", "tuyo", "asistente", "cerrado"] as const).map((e) => pasaFiltro(chat({ estado: e }), "esperan"))).toEqual([true, true, true, false, false, false]);
  });
  it("no contestan: 3 días o más, y no los cerrados ni perdidos", () => {
    expect(pasaFiltro(chat({ silencio: 3 }), "callados")).toBe(true);
    expect(pasaFiltro(chat({ silencio: 2 }), "callados")).toBe(false);
    expect(pasaFiltro(chat({ silencio: 9, contacto: { id: "c", nombre: null, telefono: "1", etapa: "perdido" } }), "callados")).toBe(false);
  });
  it("los archivados solo salen en su filtro", () => {
    expect(pasaFiltro(chat({ estado: "cerrado" }), "todos")).toBe(false);
    expect(pasaFiltro(chat({ estado: "cerrado" }), "cerrados")).toBe(true);
  });
  it("se busca por nombre, teléfono o lo último que se dijo", () => {
    const t = textoDelChat(chat({}));
    expect(coincide(t, "solis")).toBe(true);
    expect(coincide(t, "8800 0001")).toBe(true);
    expect(coincide(t, "piscina")).toBe(true);
  });
});
