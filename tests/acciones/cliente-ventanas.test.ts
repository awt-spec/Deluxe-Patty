import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, supabaseFalso } from "./entorno";

// Lo que piden al abrirse las ventanas de cerrar la venta y de unir dos clientes (app/panel/clientes/[id]/para-*/route.ts): solo leen,
// y solo lo del corredor de la sesión.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const cerrar = await import("@/app/panel/clientes/[id]/para-cerrar/route");
const unir = await import("@/app/panel/clientes/[id]/para-unir/route");

const OTRO_MIO = "20000000-0000-4000-8000-000000000009";
const contacto = (id: string, corredor_id: string, nombre: string, extra: Record<string, unknown> = {}) => ({
  id,
  corredor_id,
  nombre,
  telefono: "+50688880001",
  email: null,
  notas: null,
  origen: "whatsapp",
  anuncio_id: null,
  es_corredor: false,
  etapa: "interesado",
  etapa_at: "2026-12-10T15:00:00Z",
  created_at: "2026-12-01T15:00:00Z",
  busca: {},
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: null,
  oferta_monto: null,
  oferta_moneda: "USD",
  propiedad_interes_id: null,
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...extra,
});

beforeEach(() => {
  const db = supabaseFalso({
    contactos: [
      contacto(ID.cliente, ID.deluxe, "Laura Méndez", { email: "laura@ejemplo.com" }),
      contacto(OTRO_MIO, ID.deluxe, "Laura M.", { email: "laura@ejemplo.com" }),
      contacto(ID.clienteAjeno, ID.otro, "Cliente Ajeno", { email: "laura@ejemplo.com" }),
    ],
    propiedades: [],
    citas: [],
    conversaciones: [],
    mensajes: [],
  });
  estado.sesion = { supabase: db, corredor: { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", comision_pct: 5 }, usuario: { id: ID.usuario, email: "demo@ejemplo.test" } };
});

const de = (id: string) => ({ params: Promise.resolve({ id }) });
const pedir = (consulta = "") => new Request(`http://localhost/panel/clientes/x/para-unir${consulta}`);

describe("para cerrar la venta", () => {
  it("trae los datos del suyo, y del de otro corredor nada", async () => {
    const suyo = await cerrar.GET(new Request("http://localhost/x"), de(ID.cliente));
    expect(await suyo.json()).toMatchObject({ cliente: ID.cliente, nombre: "Laura Méndez", comisionPct: 5 });
    const ajeno = await cerrar.GET(new Request("http://localhost/x"), de(ID.clienteAjeno));
    expect(ajeno.status).toBe(404);
    expect(await ajeno.text()).not.toMatch(/Ajeno/);
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
  });
});

describe("para unir dos clientes", () => {
  it("ofrece solo los suyos, con los parecidos por delante", async () => {
    const r = await unir.GET(pedir(), de(ID.cliente));
    expect(await r.json()).toEqual([expect.objectContaining({ id: OTRO_MIO, nombre: "Laura M.", por: "correo" })]);
    expect(r.headers.get("cache-control")).toMatch(/no-store/);
  });
  it("compara dos suyos", async () => {
    const r = await unir.GET(pedir(`?otro=${OTRO_MIO}`), de(ID.cliente));
    const par = await r.json();
    expect(par.fichas.map((f: { id: string }) => f.id).sort()).toEqual([ID.cliente, OTRO_MIO].sort());
  });
  it.each([
    ["el otro es de otro corredor", ID.cliente, `?otro=${ID.clienteAjeno}`],
    ["el de la ficha es de otro corredor", ID.clienteAjeno, `?otro=${ID.cliente}`],
    ["la lista de uno ajeno", ID.clienteAjeno, ""],
    ["consigo mismo", ID.cliente, `?otro=${ID.cliente}`],
    ["un id que no es", ID.cliente, "?otro=1%20or%201=1"],
  ])("%s: 404 y nada escrito", async (_, id, consulta) => {
    const r = await unir.GET(pedir(consulta), de(id));
    expect(r.status).toBe(404);
    expect(await r.text()).not.toMatch(/Ajeno|laura/i);
    expect(estado.sesion!.supabase.escrituras).toEqual([]);
  });
});
