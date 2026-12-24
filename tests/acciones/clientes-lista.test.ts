import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { armarLista } from "@/lib/crm/lista-clientes";
import { baseFalsa } from "../base-falsa";
import { AHORA, corredor, tablas, YO, type Fila } from "../resultados-ejemplo";
import { estado, Redireccion, type SupabaseFalso } from "./entorno";

// Lo que lee la lista de Clientes, su descarga y la ronda de llamadas: solo leen, y solo lo del corredor de la sesión. La base falsa
// trae también lo de otro corredor y no lo esconde: si una consulta olvidara su `corredor_id`, aquí se vería.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const { GET } = await import("@/app/panel/clientes/(lista)/descargar/route");
const { datosDeLaLista } = await import("@/app/panel/clientes/(lista)/datos");
const { loUltimoQueSeDijo } = await import("@/app/panel/clientes/llamadas/datos");
const bajar = (consulta = "") => GET(new NextRequest(`http://localhost/panel/clientes/descargar${consulta}`));

const chat = (id: string, contacto_id: string, x: Fila = {}): Fila => ({ id, contacto_id, corredor_id: YO, estado: "abierta", control: "asistente", ultimo_mensaje_cliente_at: null, ...x });
const mensaje = (id: string, conversacion_id: string, created_at: string, x: Fila = {}): Fila => ({ id, conversacion_id, corredor_id: YO, created_at, direccion: "entrante", autor: "cliente", tipo: "texto", contenido: "Hola", estado_borrador: null, estado_entrega: null, ...x });
const anoto = (id: string, contacto_id: string, tipo: string, texto: string, created_at: string, x: Fila = {}): Fila => ({ id, contacto_id, corredor_id: YO, tipo, texto, autor: "corredor", created_at, ...x });

/** El negocio de ejemplo con un chat, la Historia de Marco y, al lado, lo mismo de otro corredor. */
function mias(): Record<string, Fila[]> {
  const t = tablas({
    conversaciones: [chat("ch1", "Robert", { ultimo_mensaje_cliente_at: "2026-12-23T16:00:00Z" })],
    mensajes: [
      mensaje("m1", "ch1", "2026-12-22T15:00:00Z", { direccion: "saliente", autor: "asistente", contenido: "Con gusto te ayudo" }),
      mensaje("m2", "ch1", "2026-12-23T16:00:00Z", { contenido: "¿Todavía está disponible?" }),
      // Esto no ha salido: espera el visto bueno.
      mensaje("m3", "ch1", "2026-12-23T16:01:00Z", { direccion: "saliente", autor: "asistente", contenido: "Sí, sigue disponible", estado_borrador: "pendiente" }),
    ],
    actividades: [
      anoto("h1", "Marco", "llamada", "Dice que lo piensa", "2026-12-20T15:00:00Z"),
      anoto("h2", "Marco", "visita", "Visita agendada para el jueves", "2026-12-21T15:00:00Z"),
      anoto("h3", "Marco", "nota", "Prefiere que lo llamen en la tarde", "2026-12-22T15:00:00Z"),
      anoto("h4", "Marco", "etapa", "Pasó a Negociando", "2026-12-22T16:00:00Z"),
      anoto("h5", "Marco", "nota", "Escrito por la asistente", "2026-12-22T17:00:00Z", { autor: "asistente" }),
    ],
  });
  t.contactos = t.contactos!.map((c) => ({ email: null, notas: null, ...c }));
  t.propiedades = t.propiedades!.map((p) => ({ tipo: "casa", canton: null, habitaciones: 3, ...p }));
  return t;
}
function conAjeno(): Record<string, Fila[]> {
  const juntas = mias();
  for (const [tabla, filas] of Object.entries(mias()))
    juntas[tabla] = [
      ...filas,
      ...filas.map((f) => ({
        ...f,
        id: `ajeno-${String(f.id)}`,
        corredor_id: "otro",
        // Como en la base: un mensaje o una anotación nunca cuelga del cliente de otro (la llave lleva el corredor).
        ...("contacto_id" in f && { contacto_id: `ajeno-${String(f.contacto_id)}` }),
        ...("conversacion_id" in f && { conversacion_id: `ajeno-${String(f.conversacion_id)}` }),
        ...("nombre" in f && { nombre: `${String(f.nombre)} Ajeno` }),
        ...("titulo" in f && { titulo: `${String(f.titulo)} Ajena` }),
        ...("texto" in f && { texto: `${String(f.texto)} Ajeno` }),
        ...("contenido" in f && { contenido: `${String(f.contenido)} Ajeno` }),
      })),
    ];
  return juntas;
}

let base: ReturnType<typeof baseFalsa>;
const entrar = (opciones: Parameters<typeof baseFalsa>[1] = {}, filas = conAjeno()) => {
  base = baseFalsa(filas, opciones);
  estado.sesion = { supabase: base.supabase as unknown as SupabaseFalso, corredor: { ...corredor }, usuario: { id: "u1", email: "demo@ejemplo.test" } };
};
const nombres = async (consulta = "") => (await (await bajar(consulta)).text()).trim().split("\r\n").slice(1).map((f) => f.split(";")[0]);

beforeEach(() => {
  vi.useFakeTimers({ now: AHORA, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  entrar();
  return () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  };
});

describe("lo que lee la lista", () => {
  const filas = async () => armarLista(await datosDeLaLista(base.supabase, corredor, AHORA));

  it("solo lo del corredor de la sesión: cada consulta lleva su corredor_id y ninguna escribe", async () => {
    const lista = await filas();
    expect(lista).toHaveLength(12);
    expect(JSON.stringify(lista)).not.toContain("Ajen");
    expect(base.consultas.length).toBeGreaterThan(4);
    for (const c of base.consultas) expect(c.filtros).toContain(`corredor_id eq ${YO}`);
    expect(base.escrituras()).toEqual([]);
  });

  it("el último contacto es el último mensaje que de verdad salió o llegó", async () => {
    const robert = (await filas()).find((f) => f.c.id === "Robert")!;
    expect(robert.contacto).toMatchObject({ texto: "Te escribió", hace: "hace 2 h" });
  });

  it("quien llegó por el sitio web dice «Tu sitio web», igual que en su ficha y en Resultados; «Recomendado» no se le cambia", async () => {
    const t = conAjeno();
    for (const c of t.contactos!) if (["Robert", "Marco", "Andrea"].includes(String(c.id))) c.origen = c.id === "Andrea" ? "referido" : "whatsapp";
    for (const quien of ["Marco", "Andrea"]) t.actividades!.push(anoto(`s-${quien}`, quien, "otro", "Pidió la visita desde el sitio web.", "2026-12-01T18:00:00Z", { autor: "asistente" }));
    t.mensajes!.push(mensaje("m0", "ch1", "2026-12-01T16:00:00Z", { contenido: "Hola, me interesa la propiedad DP-000001 (Casa) que vi en su sitio web." }));
    entrar({}, t);
    const lista = await filas();
    expect(["Robert", "Marco", "Andrea"].map((id) => lista.find((f) => f.c.id === id)!.origen)).toEqual(["Tu sitio web", "Tu sitio web", "Recomendado"]);
  });

  it("lo que la agenda anota sola, una nota o un cambio de etapa no son hablar con él", async () => {
    const marco = (await filas()).find((f) => f.c.id === "Marco")!;
    expect(marco.contacto).toMatchObject({ texto: "Llamaste", hace: "hace 3 días" });
  });
});

describe("descargar la lista", () => {
  it("trae los que se están viendo, con el día en el nombre, y ninguno de otro corredor", async () => {
    const r = await bajar();
    expect(r.headers.get("content-type")).toContain("text/csv");
    expect(decodeURIComponent(r.headers.get("content-disposition")!)).toContain("Clientes 2026-12-23.csv");
    const texto = await r.text();
    expect(texto).toContain("Robert");
    expect(texto).not.toContain("Ajen");
    // Los activos: ni los que cerraron ni los que se perdieron.
    expect(texto).not.toContain("Valeria");
    expect(texto).not.toContain("Lucía");
    expect(base.escrituras()).toEqual([]);
  });

  it("respeta el filtro, el tipo y la búsqueda de la dirección, también las direcciones de antes", async () => {
    expect((await nombres("?ver=negociando")).sort()).toEqual(["Andrea", "Marco", "Robert", "Sofía"]);
    expect((await nombres("?etapa=negociando")).sort()).toEqual(["Andrea", "Marco", "Robert", "Sofía"]);
    expect(await nombres("?ver=negociando&tipo=alquileres")).toEqual(["Sofía"]);
    expect(await nombres("?ver=perdidos&q=lucia")).toEqual(["Lucía"]);
    // Al buscar sin filtro se mira en todas las etapas.
    expect(await nombres("?q=paola")).toEqual(["Paola"]);
  });

  it("un filtro que no existe es el de siempre, y uno sin nadie deja solo los títulos", async () => {
    expect(await nombres("?ver=castillos&tipo=x")).toEqual(await nombres());
    expect(await nombres("?q=nadie se llama asi")).toEqual([]);
  });

  it("si la base no contesta lo dice; nunca entrega una lista vacía", async () => {
    entrar({ errorEn: ["contactos"] });
    const r = await bajar();
    expect(r.status).toBe(500);
    expect(await r.text()).toContain("Vuelve atrás");
  });

  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    await expect(bajar()).rejects.toThrow(Redireccion);
  });
});

describe("lo último que se dijeron, para la ronda de llamadas", () => {
  const dichos = (ids: string[]) => loUltimoQueSeDijo(base.supabase, corredor, ids, AHORA);

  it("los dos últimos mensajes, en orden y sin lo que todavía no ha salido", async () => {
    expect((await dichos(["Robert"])).get("Robert")).toEqual([
      { quien: "Patty le escribió", hace: "ayer", texto: "Con gusto te ayudo" },
      { quien: "Te escribió", hace: "hace 2 h", texto: "¿Todavía está disponible?" },
    ]);
  });

  it("lo último que ella anotó: ni lo que anota la agenda o la asistente ni los cambios de etapa", async () => {
    expect((await dichos(["Marco"])).get("Marco")).toEqual([{ quien: "Anotaste", hace: "ayer", texto: "Prefiere que lo llamen en la tarde" }]);
  });

  it("a quien no se le ha dicho nada no le inventa nada", async () => {
    expect((await dichos(["Sofía"])).get("Sofía")).toEqual([]);
    expect((await dichos([])).size).toBe(0);
  });

  it("con clientes de otro corredor no trae nada", async () => {
    const r = await dichos(["ajeno-Robert", "ajeno-Marco"]);
    expect([...r.values()].flat()).toEqual([]);
    for (const c of base.consultas) expect(c.filtros).toContain(`corredor_id eq ${YO}`);
  });
});
