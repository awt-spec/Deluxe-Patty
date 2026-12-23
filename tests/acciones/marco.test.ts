import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, Redireccion, estado, supabaseFalso } from "./entorno";

// Lo que se abre desde la barra de arriba: el buscador (app/panel/buscador-acciones.ts) y los avisos
// (app/panel/avisos-acciones.ts). Solo leen, y solo lo del corredor de la sesión.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const { indiceDelPanel } = await import("@/app/panel/buscador-acciones");
const { avisosDelPanel } = await import("@/app/panel/avisos-acciones");

const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", nombre_asistente: "Patty" };
const manana = new Date(Date.now() + 26 * 3600_000).toISOString();
const deAmbos = (mio: Record<string, unknown>, ajeno: Record<string, unknown>) => [
  { corredor_id: ID.deluxe, ...mio },
  { corredor_id: ID.otro, ...mio, ...ajeno },
];

beforeEach(() => {
  const db = supabaseFalso({
    contactos: deAmbos(
      { id: ID.cliente, nombre: "Laura Méndez", telefono: "+50688000004", email: null, etapa: "negociando", busca: {}, es_corredor: false, seguimiento_fecha: "2020-01-01", seguimiento_nota: null },
      { id: ID.clienteAjeno, nombre: "Cliente Ajeno" },
    ),
    propiedades: deAmbos(
      { id: ID.casa, codigo: "DP-1", titulo: "Casa Laurel", tipo: "casa", operacion: "venta", precio: 480000, moneda: "USD", zona: "Escazú", canton: "Escazú", estado: "activa" },
      { id: ID.casaAjena, titulo: "Casa Ajena" },
    ),
    citas: deAmbos(
      { id: ID.cita, inicio: manana, fin: manana, estado: "agendada", contactos: { nombre: "Laura Méndez", telefono: "+50688000004" }, propiedades: { titulo: "Casa Laurel", codigo: "DP-1", zona: "Escazú" } },
      { id: ID.citaAjena, contactos: { nombre: "Cliente Ajeno", telefono: "+50688000005" } },
    ),
    leads_duenos: deAmbos({ id: "d1", titulo: "Dueño vende", zona: "Santa Ana", nombre_anunciante: "Marta", estado_contacto: "nuevo", precio: null }, { id: "d2", titulo: "Dueño Ajeno" }),
    conocimiento: deAmbos({ id: "k1", tema: "¿Acepta mascotas?", estado: "pendiente" }, { id: "k2", tema: "Duda Ajena" }),
  });
  estado.sesion = { supabase: db, corredor, usuario: { id: ID.usuario, email: "demo@ejemplo.test" } };
});

describe("buscador del panel", () => {
  it("trae clientes, casas, visitas y dueños del corredor, y nada del otro", async () => {
    const r = await indiceDelPanel();
    if (!r.ok) throw new Error("no cargó");
    expect(r.entradas.map((e) => e.tipo)).toEqual(["cliente", "casa", "visita", "dueno"]);
    expect(JSON.stringify(r)).not.toMatch(/Ajen/);
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
  });
  it("los colegas no salen como clientes", async () => {
    estado.sesion!.supabase.tablas.contactos![0]!.es_corredor = true;
    const r = await indiceDelPanel();
    expect(r.ok && r.entradas.some((e) => e.tipo === "cliente")).toBe(false);
  });
  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    await expect(indiceDelPanel()).rejects.toBeInstanceOf(Redireccion);
  });
});

describe("avisos del panel", () => {
  it("solo lo del corredor de la sesión", async () => {
    const r = await avisosDelPanel();
    if (!r.ok) throw new Error("no cargó");
    expect(r.avisos.length).toBeGreaterThan(2);
    expect(r.avisos.map((a) => a.tipo)).toEqual(expect.arrayContaining(["visita_sin_confirmar", "seguimiento", "duda", "duenos"]));
    expect(JSON.stringify(r)).not.toMatch(/Ajen/);
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
  });
  it("si no se pudo leer, no dice que está al día", async () => {
    const db = estado.sesion!.supabase;
    const normal = db.from;
    const espia = vi.spyOn(console, "error").mockImplementation(() => {});
    db.from = (tabla) => {
      const q = normal(tabla);
      if (tabla === "citas") (q as unknown as { then: unknown }).then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: "57014", message: "Laura Méndez" } }).then(ok);
      return q;
    };
    expect(await avisosDelPanel()).toEqual({ ok: false });
    // Al registro va el código, nunca el mensaje.
    expect(JSON.stringify(espia.mock.calls)).not.toMatch(/Laura/);
    espia.mockRestore();
  });
  it("sin sesión manda a entrar", async () => {
    estado.sesion = null;
    await expect(avisosDelPanel()).rejects.toBeInstanceOf(Redireccion);
  });
});
