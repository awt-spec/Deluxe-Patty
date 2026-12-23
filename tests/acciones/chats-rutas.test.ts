import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatDe } from "@/lib/panel/chat";
import { baseFalsa, type BaseFalsa } from "../base-falsa";
import { AHORA, MIO, OTRO, conChat, corredor, deElla, hace, id, msj, propuesta, tablas, type Tablas } from "../filas-chat";
import { Redireccion, estado } from "./entorno";

// Lo que la pantalla de Chats pide desde el navegador (`pedir.ts`) contra las rutas de verdad, con un `fetch` que se las pasa: así se
// prueba también que los dos lados usan los mismos nombres. La sesión solo ve lo suyo.

vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("next/navigation", () => import("./mocks/navegacion"));

const RUTAS: Record<string, Partial<Record<"GET" | "POST", (r: NextRequest) => Promise<Response>>>> = {
  "/panel/conversaciones/nuevo": await import("@/app/panel/conversaciones/nuevo/route"),
  "/panel/conversaciones/anteriores": await import("@/app/panel/conversaciones/anteriores/route"),
  "/panel/conversaciones/buscar": await import("@/app/panel/conversaciones/buscar/route"),
};
const { buscarEnChats, refrescarChat, verAnteriores } = await import("@/app/panel/conversaciones/pedir");
const { EnlaceWhatsApp } = await import("@/app/panel/conversaciones/enlace-whatsapp");

let t: Tablas;
let base: BaseFalsa;
let caidas: string[];
let pedidas: string[];
let respuestas: Response[];

/** Como el navegador: con la sesión vencida el servidor contesta «vete a la entrada» y, si no se le dice otra cosa, va y la carga. */
async function comoNavegador(ruta: string, opciones: RequestInit = {}): Promise<Response> {
  const url = new URL(ruta, "http://localhost:3000");
  pedidas.push(url.pathname + url.search);
  const manejar = RUTAS[url.pathname]?.[(opciones.method ?? "GET") as "GET" | "POST"];
  if (!manejar) return new Response("no existe", { status: 404 });
  try {
    const r = await manejar(new NextRequest(url, opciones as never));
    respuestas.push(r);
    return r;
  } catch (e) {
    if (!(e instanceof Redireccion)) return new Response("se cayó", { status: 500 });
    if (opciones.redirect === "manual") return Response.error();
    pedidas.push(e.url);
    return Object.defineProperty(new Response("<html>Entrar</html>"), "redirected", { value: true });
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  vi.stubGlobal("fetch", comoNavegador);
  [pedidas, respuestas, caidas] = [[], [], []];
  t = tablas();
  conChat(t, 1, Array.from({ length: 60 }, (_, i) => msj(600 - i, { contenido: `Mensaje ${i + 1}` })), { cliente: { nombre: "Laura Mora" } });
  conChat(t, 2, [msj(50), deElla(40)], { cliente: { nombre: "Jorge Soto" } });
  conChat(t, 9, [msj(30, { contenido: "Un secreto de otro" })], { chat: { corredor_id: OTRO }, cliente: { nombre: "Laura Ajena" } });
  base = baseFalsa(t, { sesion: MIO, errorEn: caidas });
  estado.sesion = { supabase: base.supabase as never, corredor: corredor() as never, usuario: { id: id(1, 7), email: "patricia@ejemplo.com" } };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const llega = (n: number, m = msj(0)) => {
  t.mensajes.push({ ...m, corredor_id: MIO, conversacion_id: id(3, n) });
  Object.assign(t.conversaciones.find((c) => c.id === id(3, n))!, { ultimo_mensaje_cliente_at: hace(0), updated_at: hace(0) });
};

describe("¿Hay algo nuevo? (refrescarChat)", () => {
  it("contesta lo mismo que trajo la página mientras no cambie nada", async () => {
    const antes = await refrescarChat(id(3, 1));
    expect(antes).toEqual({ chat: (await chatDe(base.supabase, corredor(), id(3, 1)))!.huella, lista: expect.any(String) });
    expect(await refrescarChat(id(3, 1))).toEqual(antes);
  });

  it("un mensaje en este chat cambia las dos; en otro, solo la lista", async () => {
    const antes = (await refrescarChat(id(3, 1)))!;
    llega(2);
    const otro = (await refrescarChat(id(3, 1)))!;
    expect(otro.chat).toBe(antes.chat);
    expect(otro.lista).not.toBe(antes.lista);
    llega(1);
    const este = (await refrescarChat(id(3, 1)))!;
    expect(este.chat).not.toBe(otro.chat);
    expect(este.lista).not.toBe(otro.lista);
  });

  it("también cambia si llega una respuesta por aprobar o si el mensaje se entrega", async () => {
    const huella = async () => (await refrescarChat(id(3, 2)))!.chat;
    const antes = await huella();
    llega(2, propuesta(0));
    const conRespuesta = await huella();
    expect(conRespuesta).not.toBe(antes);
    t.mensajes.find((m) => m.conversacion_id === id(3, 2) && m.estado_entrega === "enviado")!.estado_entrega = "leido";
    expect(await huella()).not.toBe(conRespuesta);
  });

  it("sin chat abierto, o con el de otro corredor, solo la lista", async () => {
    const lista = (await refrescarChat(null))!;
    expect(lista).toEqual({ chat: null, lista: expect.any(String) });
    expect(await refrescarChat(id(3, 9))).toEqual(lista);
    expect(await refrescarChat("no-es-un-id")).toEqual(lista);
  });

  it("si no se puede saber contesta null, para preguntar después", async () => {
    caidas.push("conversaciones");
    expect(await refrescarChat(id(3, 1))).toBeNull();
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("sin conexión")));
    expect(await refrescarChat(id(3, 1))).toBeNull();
  });
});

describe("Ver anteriores", () => {
  it("con lo que trajo el chat llega a los más viejos, en orden y sin repetir", async () => {
    const chat = (await chatDe(base.supabase, corredor(), id(3, 1)))!;
    const tanda = await verAnteriores(chat.id, chat.antes!);
    const todos = [...tanda.mensajes, ...chat.mensajes].map((m) => (m.cuerpo.tipo === "texto" ? m.cuerpo.texto : ""));
    expect(todos).toEqual(Array.from({ length: 60 }, (_, i) => `Mensaje ${i + 1}`));
    expect(tanda).toMatchObject({ hayMas: false, antes: null });
  });

  it("con el chat de otro corredor, o un pedido raro, no trae nada", async () => {
    const nada = { mensajes: [], hayMas: false, antes: null };
    const desde = `${AHORA.toISOString()}|${id(4, 1)}`;
    expect(await verAnteriores(id(3, 9), desde)).toEqual(nada);
    expect(await verAnteriores(id(3, 1), "x")).toEqual(nada);
    expect(await verAnteriores("", "")).toEqual(nada);
  });

  it("si no se pudo, lo dice con un error", async () => {
    caidas.push("mensajes");
    await expect(verAnteriores(id(3, 1), `${AHORA.toISOString()}|${id(4, 1)}`)).rejects.toThrow("500");
  });
});

describe("Buscar en todos los chats", () => {
  it("encuentra los suyos y dice dónde; lo buscado no va en la dirección", async () => {
    const r = await buscarEnChats("laura");
    expect(r.chats.map((c) => [c.contacto.nombre, c.encontrado.en])).toEqual([["Laura Mora", "nombre"]]);
    expect(pedidas).toEqual(["/panel/conversaciones/buscar"]);
  });

  it("lo de otro corredor no sale", async () => {
    expect(await buscarEnChats("secreto")).toEqual({ chats: [], hayMas: false });
    expect(await buscarEnChats("ajena")).toEqual({ chats: [], hayMas: false });
  });

  it("un pedido que no se entiende es no buscar nada", async () => {
    for (const body of ["{", "[]", '{"q":5}', "null"]) {
      const r = await comoNavegador("/panel/conversaciones/buscar", { method: "POST", body });
      expect(await r.json()).toEqual({ chats: [], hayMas: false });
    }
  });

  it("al escribir otra letra, la búsqueda de antes se puede cancelar", async () => {
    const senales: unknown[] = [];
    vi.stubGlobal("fetch", async (_: string, o: RequestInit) => (senales.push(o.signal), Response.json({ chats: [], hayMas: false })));
    const c = new AbortController();
    await buscarEnChats("laura", c.signal);
    expect(senales).toEqual([c.signal]);
  });
});

describe("Las tres", () => {
  const pedirTodo = () => Promise.allSettled([refrescarChat(id(3, 1)), verAnteriores(id(3, 1), `${AHORA.toISOString()}|${id(4, 1)}`), buscarEnChats("laura")]);

  it("nadie guarda copia de lo que contestan, y solo leen lo del corredor", async () => {
    await pedirTodo();
    expect(respuestas.map((r) => r.headers.get("Cache-Control"))).toEqual(Array(3).fill("private, no-store"));
    expect(base.escrituras()).toEqual([]);
    for (const c of base.consultas) expect(c.filtros).toContain(`corredor_id eq ${MIO}`);
  });

  it("con la sesión vencida no cuentan nada ni cargan la página de entrada cada 12 segundos", async () => {
    estado.sesion = null;
    const [nuevo, anteriores, buscar] = await pedirTodo();
    expect(nuevo).toEqual({ status: "fulfilled", value: null });
    expect([anteriores.status, buscar.status]).toEqual(["rejected", "rejected"]);
    expect(pedidas.filter((p) => p.startsWith("/entrar"))).toEqual([]);
  });
});

describe("El enlace que abre su WhatsApp", () => {
  const dibujar = (x: object) => renderToStaticMarkup(createElement(EnlaceWhatsApp, { telefono: "8800-0001", ...x } as Parameters<typeof EnlaceWhatsApp>[0], "Abrir"));

  it("es un enlace de verdad a otra pestaña: el navegador no lo bloquea y sirve sin JavaScript", () => {
    expect(dibujar({ texto: "Hola Laura, ¿la vemos?", className: "u-boton" })).toBe(
      `<a href="https://wa.me/50688000001?text=Hola%20Laura%2C%20%C2%BFla%20vemos%3F" target="_blank" rel="noreferrer" class="u-boton">Abrir</a>`,
    );
    expect(dibujar({})).toContain('href="https://wa.me/50688000001"');
  });
});
