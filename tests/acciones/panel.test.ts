import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario, redirigeA, supabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
/** Lo que las acciones guardan con el repositorio del backend. */
const cambios = vi.hoisted((): unknown[][] => []);
vi.mock("@/lib/asistente/dependencias", async () => {
  const anotar = (que: string) => async (...a: unknown[]) => void cambios.push([que, ...a]);
  return {
    ...(await import("./mocks/dependencias")),
    dependenciasPara: () => ({ repo: { resolverBorrador: anotar("resolverBorrador"), actualizarConversacion: anotar("actualizarConversacion") }, whatsapp: {} }),
  };
});
vi.mock("@/lib/panel/acciones", async (orig) => ({
  ...(await orig<typeof import("@/lib/panel/acciones")>()),
  aprobarBorrador: vi.fn(async () => ({ ok: true })),
  descartarBorrador: vi.fn(async () => ({ ok: true })),
  tomarControl: vi.fn(async () => ({ ok: true })),
  devolverControl: vi.fn(async () => ({ ok: true })),
  escribirComoCorredor: vi.fn(async () => ({ ok: true })),
}));

const acciones = {
  ...(await import("@/app/panel/acciones")),
  ...(await import("@/app/panel/ajustes/acciones")),
  ...(await import("@/app/panel/conversaciones/acciones")),
  ...(await import("@/app/panel/duenos/acciones")),
};
const backend = await import("@/lib/panel/acciones");

const corredor = { id: ID.deluxe, activo: true, whatsapp_phone_number_id: "1351409154732533", nombre: "Deluxe" };

beforeEach(() => {
  vi.clearAllMocks();
  cambios.length = 0;
  vi.unstubAllEnvs();
  // La sesión del corredor ve filas de los dos corredores: cada acción tiene que filtrar por el suyo.
  estado.sesion = {
    corredor,
    usuario: { id: ID.usuario, email: "patricia@ejemplo.com" },
    supabase: supabaseFalso({
      mensajes: [
        { id: ID.mensaje, corredor_id: ID.deluxe, conversacion_id: ID.conversacion, estado_borrador: "pendiente", contenido: "Hola" },
        { id: ID.mensajeAjeno, corredor_id: ID.otro, conversacion_id: ID.conversacionAjena, estado_borrador: "pendiente", contenido: "Hola" },
      ],
      conversaciones: [
        { id: ID.conversacion, corredor_id: ID.deluxe, estado: "abierta", control: "asistente", contactos: { id: ID.cliente, nombre: "Laura Soto", telefono: "+506 8888-0001" } },
        { id: ID.conversacionAjena, corredor_id: ID.otro, estado: "abierta", control: "asistente", contactos: { id: ID.clienteAjeno, nombre: "Ajena", telefono: "+506 8888-0002" } },
      ],
    }),
  };
  estado.admin = supabaseFalso();
});

// Las acciones contestan con `Resultado` y no redirigen: el aviso sale en la misma pantalla y lo escrito se queda (app/panel/ui/formulario.tsx).
// Lo que cada una dice y guarda está en chats.test.ts; aquí, que solo toquen lo del propio corredor.
describe("Respuestas propuestas: solo las del propio corredor", () => {
  it("aprobar una respuesta de otro corredor no hace nada", async () => {
    expect(await acciones.aprobar(formulario({ mensaje: ID.mensajeAjeno, texto: "hola" }))).toEqual({ ok: false, error: "No encontré el mensaje." });
    expect(backend.aprobarBorrador).not.toHaveBeenCalled();
  });

  it("aprobar la propia la manda con el texto corregido y dice a quién", async () => {
    const r = await acciones.aprobar(formulario({ mensaje: ID.mensaje, texto: "Hola, sí está disponible" }));
    expect(backend.aprobarBorrador).toHaveBeenCalledWith(expect.anything(), corredor, ID.mensaje, "Hola, sí está disponible", { sinVisita: false });
    expect(r).toEqual({ ok: true, aviso: "Enviado a Laura." });
  });

  it("no lleva a otra pantalla aunque el formulario traiga una dirección (nada de redirigir afuera)", async () => {
    for (const volver of ["/panel/revisar", "https://malo.example"]) {
      expect(await acciones.aprobar(formulario({ mensaje: ID.mensaje, volver }))).not.toHaveProperty("ir");
    }
  });

  it("descartar una ajena tampoco hace nada", async () => {
    expect(await acciones.descartar(formulario({ mensaje: ID.mensajeAjeno }))).toEqual({ ok: false, error: "No encontré el mensaje." });
    expect(backend.descartarBorrador).not.toHaveBeenCalled();
  });

  it("sin sesión, a la entrada", async () => {
    estado.sesion = null;
    expect(await redirigeA(acciones.aprobar(formulario({ mensaje: ID.mensaje })))).toBe("/entrar");
    expect(backend.aprobarBorrador).not.toHaveBeenCalled();
  });
});

describe("Chats: tomar, devolver y escribir solo en los propios", () => {
  it("con un chat de otro corredor no se toma, no se devuelve ni se escribe", async () => {
    for (const accion of [acciones.tomar, acciones.devolver, acciones.escribir]) {
      expect(await accion(formulario({ conversacion: ID.conversacionAjena, texto: "hola" }))).toEqual({ ok: false, error: "No encontré la conversación." });
    }
    expect(backend.tomarControl).not.toHaveBeenCalled();
    expect(backend.devolverControl).not.toHaveBeenCalled();
    expect(backend.escribirComoCorredor).not.toHaveBeenCalled();
  });

  it("escribir en el propio manda el texto como el corredor", async () => {
    await acciones.escribir(formulario({ conversacion: ID.conversacion, texto: "Paso a las 3" }));
    expect(backend.escribirComoCorredor).toHaveBeenCalledWith(expect.anything(), corredor, ID.conversacion, "Paso a las 3");
  });

  it("«Le escribo yo» en un chat ajeno no descarta ni toma nada", async () => {
    expect(await acciones.yoLeEscribo(formulario({ conversacion: ID.conversacionAjena }))).toEqual({ ok: false, error: "No encontré la conversación." });
    expect(cambios).toEqual([]);
  });

  it("«Le escribo yo» en el propio descarta lo pendiente de ese chat, lo toma y da la dirección de WhatsApp del cliente", async () => {
    const r = await acciones.yoLeEscribo(formulario({ conversacion: ID.conversacion }));
    expect(cambios).toEqual([
      ["resolverBorrador", ID.deluxe, ID.mensaje, { estado_borrador: "descartado" }],
      ["actualizarConversacion", ID.deluxe, ID.conversacion, { estado: "abierta", control: "corredor" }],
    ]);
    expect(r).toMatchObject({ ok: true, whatsapp: "https://wa.me/50688880001?text=Hola" });
  });
});
