import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, Redireccion, estado, supabaseFalso } from "./entorno";

// Las dos rutas del chat con la asistente: preguntarle (app/panel/patty/preguntar) y la línea de hoy (app/panel/patty/hoy).

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));
vi.mock("@/lib/panel/patty", () => ({ hablarConPatty: vi.fn(async () => ({ ok: true, texto: "Listo" })) }));
const atencionDe = vi.fn();
vi.mock("@/lib/panel/atencion", () => ({ atencionDe }));

const { hablarConPatty } = await import("@/lib/panel/patty");
const { POST } = await import("@/app/panel/patty/preguntar/route");
const { GET } = await import("@/app/panel/patty/hoy/route");
const { contadoresDe } = await import("@/lib/panel/secciones");

const corredor = { id: ID.deluxe, activo: true, nombre_asistente: "Patty", zona_horaria: "America/Costa_Rica" };
const pedir = (cuerpo: unknown, cabeceras: Record<string, string> = { "content-type": "application/json" }) =>
  POST(new Request("http://panel.test/panel/patty/preguntar", { method: "POST", headers: cabeceras, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }) as never);
/** Lo que recibió la asistente: historial, mensaje, ruta y adjuntos. */
const recibido = () => (vi.mocked(hablarConPatty).mock.calls[0] as unknown[] | undefined)?.slice(3, 7);

beforeEach(() => {
  vi.clearAllMocks();
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.test" }, supabase: supabaseFalso() };
  estado.admin = supabaseFalso();
});

describe("preguntarle desde el chat del panel", () => {
  it("le llega la conversación, el mensaje, la pantalla y los archivos; la respuesta no se guarda en ningún lado", async () => {
    const r = await pedir({
      historial: [{ autor: "corredor", texto: "Hola" }],
      mensaje: "¿Cómo va el mes?",
      ruta: "/panel/negocio?periodo=30",
      adjuntos: [{ mediaType: "image/jpeg", datos: "QUJD", nombre: "sala.jpg" }],
    });
    expect(await r.json()).toEqual({ ok: true, texto: "Listo" });
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(recibido()).toEqual([
      [{ autor: "corredor", texto: "Hola" }],
      "¿Cómo va el mes?",
      "/panel/negocio?periodo=30",
      [{ tipo: "imagen", mediaType: "image/jpeg", datos: "QUJD", nombre: "sala.jpg" }],
    ]);
  });

  it("lo que no es del panel (otro sitio no puede mandar JSON sin permiso) o no se entiende no llega a la IA", async () => {
    expect((await pedir({ mensaje: "hola" }, { "content-type": "text/plain" })).status).toBe(415);
    for (const malo of ["{mal", "null", "[]", '"hola"']) expect((await pedir(malo)).status).toBe(400);
    expect(hablarConPatty).not.toHaveBeenCalled();
  });

  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    await expect(pedir({ mensaje: "hola" })).rejects.toBeInstanceOf(Redireccion);
    expect(hablarConPatty).not.toHaveBeenCalled();
  });
});

describe("la línea de hoy", () => {
  it("dice lo pendiente, cada parte con su enlace", async () => {
    atencionDe.mockResolvedValue([
      { clave: "r1", tipo: "respuesta", urgencia: "ya", titulo: "x", href: "/panel/conversaciones/a", accion: "Ver" },
      { clave: "r2", tipo: "hablar", urgencia: "ya", titulo: "x", href: "/panel/conversaciones/b", accion: "Ver" },
      { clave: "s1", tipo: "seguimiento", urgencia: "hoy", titulo: "x", href: "/panel/clientes/c", accion: "Llamar" },
    ]);
    const r = await GET();
    expect(await r.json()).toEqual({
      ok: true,
      partes: [
        { texto: "2 clientes te esperan", href: "/panel/conversaciones?ver=esperan", urgente: true },
        { texto: "1 recordatorio", href: "/panel/clientes/c" },
      ],
      // Los del menú, leídos en el mismo momento: así el chat se da cuenta si el menú quedó atrás.
      numeros: contadoresDe(await atencionDe.mock.results[0]!.value),
    });
    expect(atencionDe).toHaveBeenCalledWith(estado.sesion!.supabase, corredor);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
  });

  it("si no se pudo leer lo dice: nunca parece que no hay nada", async () => {
    atencionDe.mockRejectedValue(new Error("base caída +50688880001"));
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await GET();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false });
    expect(JSON.stringify(registro.mock.calls)).not.toContain("50688880001");
    registro.mockRestore();
  });
});
