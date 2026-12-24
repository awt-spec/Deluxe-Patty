import { describe, expect, it } from "vitest";
import { estadoDe, pasaFiltro, repartirChats, silencioDe, trozoDe, vistaDe, type ChatEnLista, type UltimoMensaje } from "../lib/panel/bandeja-reglas";

const ahora = new Date("2026-12-23T17:00:00Z");
const hace = (min: number) => new Date(ahora.getTime() - min * 60_000).toISOString();
const m = (x: Partial<UltimoMensaje> = {}): UltimoMensaje => ({ contenido: "Hola", direccion: "entrante", autor: "cliente", tipo: "texto", created_at: hace(60), estado_entrega: null, ...x });
const estado = (x: Partial<Parameters<typeof estadoDe>[0]>) => estadoDe({ estado: "abierta", control: "asistente", conBorrador: false, ultimo: m({ direccion: "saliente", autor: "asistente" }), ...x }, ahora);

describe("en qué está cada chat", () => {
  it("de lo más urgente a lo más tranquilo", () => {
    expect(estado({ estado: "cerrada", conBorrador: true })).toBe("cerrado");
    // Pidió hablar con ella: la respuesta que haya es la de "ya le aviso", así que lo que se ve es que quiere hablar.
    expect(estado({ conBorrador: true, estado: "escalada" })).toBe("hablar");
    expect(estado({ conBorrador: true })).toBe("respuesta");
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
  it("de quien escribió hace más de dos semanas ya no se dice que espera: el mismo número que Inicio, la campana y el plan", () => {
    const dias = (n: number) => ({ ultimo: m({ created_at: hace(60 * 24 * n) }), escribio: hace(60 * 24 * n) });
    expect(estado(dias(13))).toBe("sin_contestar");
    expect(estado(dias(15))).toBe("asistente");
    expect(estado({ ...dias(15), control: "corredor" })).toBe("tuyo");
    // Lo último fue nuestro y no le llegó: cuenta desde que él escribió.
    expect(estado({ ultimo: m({ direccion: "saliente", estado_entrega: "fallido" }), sinContestar: { cuantos: 1, desde: hace(60 * 24 * 20) }, escribio: hace(60 * 24 * 20) })).toBe("asistente");
    // Pidió hablar con ella, o hay una respuesta por aprobar: eso no caduca.
    expect(estado({ ...dias(40), estado: "escalada" })).toBe("hablar");
    expect(estado({ ...dias(40), conBorrador: true })).toBe("respuesta");
  });
  it("cuántos días lleva callado", () => {
    expect(silencioDe(m({ direccion: "saliente", created_at: hace(60 * 24 * 4 + 5) }), ahora)).toBe(4);
    expect(silencioDe(m(), ahora)).toBeNull();
    expect(silencioDe(null, ahora)).toBeNull();
    // No contesta porque no le llegó: no está callado.
    expect(silencioDe(m({ direccion: "saliente", estado_entrega: "fallido", created_at: hace(60 * 24 * 4) }), ahora)).toBeNull();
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
    sinContestar: null,
    casa: null,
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
  it("los que esperan van arriba, primero quien lleva más tiempo; los demás, por lo más reciente", () => {
    const lista = [
      chat({ id: "a", cuando: hace(1) }),
      chat({ id: "b", estado: "sin_contestar", cuando: hace(6), sinContestar: { cuantos: 1, desde: hace(6) } }),
      chat({ id: "c", estado: "hablar", cuando: hace(10), sinContestar: { cuantos: 4, desde: hace(300) } }),
      chat({ id: "d", estado: "respuesta", cuando: hace(20) }),
      chat({ id: "e", estado: "tuyo", cuando: hace(0) }),
    ];
    const { esperan, resto } = repartirChats(lista);
    expect(esperan.map((c) => c.id)).toEqual(["c", "d", "b"]);
    expect(resto.map((c) => c.id)).toEqual(["e", "a"]);
  });
});

describe("el pedazo donde está lo que se buscó", () => {
  it("resalta lo que está escrito, con sus tildes, y corta en palabras completas", () => {
    expect(trozoDe("¿Tiene *jardín* grande?", "jardin")).toEqual({ antes: "¿Tiene ", igual: "jardín", despues: " grande?" });
    const largo = `${"palabra ".repeat(20)}la terraza ${"otra ".repeat(40)}`;
    const t = trozoDe(largo, "TERRAZA")!;
    expect(t.igual).toBe("terraza");
    expect(t.antes).toMatch(/^…palabra (palabra )*la $/);
    expect(t.despues).toMatch(/^( otra)+…$/);
  });
  it("con las palabras sueltas resalta la más larga, y si falta una no sirve", () => {
    expect(trozoDe("Una casa con piscina", "piscina casa")).toEqual({ antes: "Una casa con ", igual: "piscina", despues: "" });
    expect(trozoDe("Una casa con piscina", "casa jardín")).toBeNull();
    expect(trozoDe("Una casa", " ")).toBeNull();
  });
  it("aguanta los caracteres dobles", () => {
    expect(trozoDe("👍🏽 Sí, el sábado", "sabado")).toEqual({ antes: "👍🏽 Sí, el ", igual: "sábado", despues: "" });
  });
});
