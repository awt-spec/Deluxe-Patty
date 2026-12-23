import { describe, expect, it } from "vitest";
import {
  chatAbierto,
  cuantosPorFiltro,
  direccionDeChat,
  direccionDeLista,
  enUnaFila,
  filtroDe,
  filtrosALaVista,
  hallarAqui,
  juntarHallados,
  nombreChico,
  quienLoDijo,
  resumenDeChats,
} from "../app/panel/conversaciones/lista-reglas";
import type { ChatEncontrado } from "../lib/panel/bandeja";
import type { ChatEnLista, UltimoMensaje } from "../lib/panel/bandeja-reglas";

const id = (n: number) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, "0")}`;
const ultimo = (o: Partial<UltimoMensaje> = {}): UltimoMensaje => ({
  contenido: "Hola",
  direccion: "entrante",
  autor: "cliente",
  tipo: "texto",
  created_at: "2026-12-23T18:00:00Z",
  estado_entrega: null,
  ...o,
});
const chat = (n: number, o: Partial<ChatEnLista> = {}): ChatEnLista => ({
  id: id(n),
  contacto: { id: id(n), nombre: `Cliente ${n}`, telefono: `+5068800${String(n).padStart(4, "0")}`, etapa: "interesado" },
  estado: "asistente",
  ultimo: ultimo(),
  vista: "Hola",
  cuando: `2026-12-23T1${n % 10}:00:00Z`,
  abierto: true,
  silencio: null,
  sinContestar: null,
  casa: null,
  ...o,
});

describe("las direcciones de Chats", () => {
  it("reconoce el chat abierto y la lista sola", () => {
    expect(chatAbierto(`/panel/conversaciones/${id(1)}`)).toBe(id(1));
    expect(chatAbierto("/panel/conversaciones")).toBeNull();
    expect(chatAbierto("/panel/conversaciones/buscar")).toBeNull();
  });

  it("lleva el filtro, y lo de siempre no se escribe", () => {
    expect(direccionDeLista()).toBe("/panel/conversaciones");
    expect(direccionDeLista("esperan")).toBe("/panel/conversaciones?ver=esperan");
    expect(direccionDeChat(id(1), { ver: "todos" })).toBe(`/panel/conversaciones/${id(1)}`);
    expect(direccionDeChat(id(1), { ver: "tuyos", mensaje: id(9) })).toBe(`/panel/conversaciones/${id(1)}?ver=tuyos&mensaje=${id(9)}`);
  });

  it("un filtro que no existe es «Todos»", () => {
    expect(filtroDe("cerrados")).toBe("cerrados");
    expect(filtroDe("otro")).toBe("todos");
    expect(filtroDe(null)).toBe("todos");
  });
});

describe("los filtros", () => {
  const chats = [chat(1, { estado: "hablar" }), chat(2, { estado: "tuyo", silencio: 4 }), chat(3, { estado: "cerrado" }), chat(4)];

  it("cuenta cada uno; los archivados solo en el suyo", () => {
    expect(cuantosPorFiltro(chats)).toEqual({ todos: 3, esperan: 1, tuyos: 1, callados: 1, cerrados: 1 });
  });

  it("los vacíos no ocupan lugar, salvo los de siempre y el que está puesto", () => {
    const nadie = cuantosPorFiltro([chat(4)]);
    expect(filtrosALaVista(nadie, "todos").map((f) => f.valor)).toEqual(["todos", "esperan"]);
    expect(filtrosALaVista(nadie, "cerrados").map((f) => f.valor)).toEqual(["todos", "esperan", "cerrados"]);
  });

  it("resume cuántos hay y cuántos esperan", () => {
    expect(resumenDeChats(chats)).toBe("3 chats · 1 te espera");
    expect(resumenDeChats([chat(4)])).toBe("1 chat · nadie te espera");
    expect(resumenDeChats([chat(1, { estado: "respuesta" }), chat(2, { estado: "sin_contestar" })])).toBe("2 chats · 2 te esperan");
  });
});

describe("quién dijo lo último", () => {
  it("lo del cliente va solo; lo demás dice de quién es", () => {
    const de = (o: Partial<UltimoMensaje>) => quienLoDijo(ultimo({ direccion: "saliente", ...o }), "Sofía");
    expect(quienLoDijo(null, "Sofía")).toBeNull();
    expect(quienLoDijo(ultimo(), "Sofía")).toBeNull();
    expect([de({ autor: "corredor" }), de({ autor: "asistente" }), de({ autor: "sistema" })]).toEqual(["Tú", "Sofía", "Aviso"]);
  });

  it("un nombre larguísimo de la asistente no se come el mensaje", () => {
    expect(quienLoDijo(ultimo({ direccion: "saliente", autor: "asistente" }), "Valentina Guadalupe Asistente de Deluxe")).toBe("Valentina");
    expect(["Patty", "Ana Sofía", "Asistente Ana", "Patty de Deluxe"].map(nombreChico)).toEqual(["Patty", "Ana Sofía", "Asistente Ana", "Patty"]);
  });
});

describe("buscar en la lista", () => {
  const laura = chat(1, { contacto: { id: id(1), nombre: "Laura Méndez", telefono: "+50688001122", etapa: "nuevo" }, vista: "¿Tiene piscina?" });
  const carlos = chat(2, { vista: "La de Laura me gustó", casa: { titulo: "Casa moderna", codigo: "DP-1" } });

  it("primero por quién es y después por lo último que se dijo", () => {
    expect(hallarAqui([laura, carlos], "laura").map((h) => [h.chat.id, h.donde])).toEqual([
      [id(1), "cliente"],
      [id(2), "dicho"],
    ]);
    expect(hallarAqui([laura, carlos], "piscina")).toMatchObject([{ donde: "dicho", trozo: { igual: "piscina" } }]);
    expect(hallarAqui([laura, carlos], "8800-1122").map((h) => h.chat.id)).toEqual([id(1)]);
    expect(hallarAqui([laura, carlos], "dp-1").map((h) => h.chat.id)).toEqual([id(2)]);
    expect(hallarAqui([laura, carlos], "zapatos")).toEqual([]);
  });

  it("lo que trae el servidor manda, sin repetir a nadie, y dice en qué mensaje está", () => {
    const encontrado = (c: ChatEnLista, e: ChatEncontrado["encontrado"]): ChatEncontrado => ({ ...c, encontrado: e });
    const trozo = { antes: "La de ", igual: "Laura", despues: " me gustó" };
    const r = juntarHallados(hallarAqui([laura, carlos], "laura"), [
      encontrado(carlos, { en: "mensaje", trozo, cuando: "2026-12-20T10:00:00Z", mensaje: id(77) }),
      encontrado(chat(3), { en: "casa", trozo, cuando: null, mensaje: null }),
    ]);
    expect(r.clientes.map((h) => h.chat.id)).toEqual([id(3), id(1)]);
    expect(r.dichos).toMatchObject([{ chat: { id: id(2) }, mensaje: id(77), cuando: "2026-12-20T10:00:00Z" }]);
  });

  it("en la fila se ve entera la palabra encontrada, aunque venga al final de una frase larga", () => {
    const trozo = { antes: "…si el dueño deja la refri y la ", igual: "lavadora", despues: " podemos subir un poquito" };
    expect(enUnaFila(trozo)).toEqual({ ...trozo, antes: "…la refri y la " });
    expect(enUnaFila({ ...trozo, antes: "La de " }).antes).toBe("La de ");
    // Sin espacios donde cortar, y sin partir un emoji.
    expect(enUnaFila({ ...trozo, antes: "👍".repeat(20) }).antes).toBe(`…${"👍".repeat(16)}`);
  });
});
