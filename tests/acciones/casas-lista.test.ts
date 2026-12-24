import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, estado, formulario, supabaseFalso, type SupabaseFalso } from "./entorno";

// Lo que Mis casas pide o guarda sin salir de la pantalla: sus clientes para anotar una venta y «¿Dónde queda esta casa?», con su
// Deshacer. La base falsa trae también lo de otro corredor: aquí se ve que nunca se toca.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));

const { clientesParaAnotar, confirmarDondeQueda, deshacerDondeQueda } = await import("@/app/panel/propiedades/(lista)/acciones");

const corredor = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica" };
const TEMA = "Ubicación DP-LHD6L0: ¿dónde queda «Casa La Escondida»? El sitio dice «Santa Ana Centro». Opciones: Lindora | Santa Ana";
const OTRA_CASA = "60000000-0000-4000-8000-000000000003";
const ANTES = { zona: "Escazú", provincia: "San José", canton: "Escazú", distrito: "San Rafael" };

const cliente = (id: string, corredor_id: string, nombre: string) => ({ id, corredor_id, es_corredor: false, nombre, telefono: "+50688887777", etapa: "interesado", busca: {}, propiedad_interes_id: null, conversaciones: [] });

let db: SupabaseFalso;
beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave de mentira para la prueba");
  vi.spyOn(console, "error").mockImplementation(() => {});
  db = supabaseFalso({
    propiedades: [
      { id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-LHD6L0", titulo: "Casa La Escondida", ...ANTES },
      { id: OTRA_CASA, corredor_id: ID.deluxe, codigo: "P-002", titulo: "Casa sin pregunta", ...ANTES },
      { id: ID.casaAjena, corredor_id: ID.otro, codigo: "DP-OTRA01", titulo: "Ajena", ...ANTES },
    ],
    conocimiento: [
      { id: "k1", corredor_id: ID.deluxe, tema: TEMA, respuesta: null, estado: "pendiente", updated_at: "2026-12-01T00:00:00Z" },
      { id: "k2", corredor_id: ID.otro, tema: "Ubicación DP-OTRA01: ¿dónde queda «Ajena»? El sitio dice «Escazú».", respuesta: null, estado: "pendiente", updated_at: "2026-12-01T00:00:00Z" },
    ],
    contactos: [cliente(ID.cliente, ID.deluxe, "Laura Méndez"), cliente(ID.clienteAjeno, ID.otro, "Ajena Ajena")],
  });
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: db };
  estado.admin = supabaseFalso();
  return () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  };
});

const casa = (id = ID.casa) => db.tablas.propiedades!.find((p) => p.id === id)!;
const pregunta = (id = "k1") => db.tablas.conocimiento!.find((k) => k.id === id)!;
const confirmar = (zona: string, id = ID.casa) => confirmarDondeQueda(formulario({ casa: id, zona }));
/** Lo que pide el aviso para deshacer. */
const conVuelta = async (zona = "Lindora") => {
  const r = await confirmar(zona);
  if (!r.ok || !r.deshacer) throw new Error("no ofreció deshacer");
  return r.deshacer;
};
const todoConCorredor = () => db.escrituras.every((e) => e.filtros.some(([c, v]) => c === "corredor_id" && v === ID.deluxe));

describe("a quién se le vendió: sus clientes, para buscarlos", () => {
  it("solo salen los del corredor, y no se escribe nada", async () => {
    const r = await clientesParaAnotar();
    expect(r.ok && r.opciones.map((o) => [o.valor, o.nombre])).toEqual([[ID.cliente, "Laura Méndez"]]);
    expect(db.escrituras).toEqual([]);
  });

  it("si la base no contesta se dice, en vez de una lista vacía", async () => {
    db.from = () => {
      throw new Error("sin base");
    };
    expect(await clientesParaAnotar()).toEqual({ ok: false });
  });
});

describe("¿Dónde queda esta casa?, sin salir de la lista", () => {
  it("con la casa de otro corredor, un id inventado o sin zona no hace nada", async () => {
    expect(await confirmar("Lindora", ID.casaAjena)).toMatchObject({ ok: false, error: expect.stringMatching(/No encontré esa casa/) });
    expect(await confirmar("Lindora", "1 or 1=1")).toMatchObject({ ok: false });
    expect(await confirmar("   ")).toEqual({ ok: false, error: "Elige la zona.", campo: "zona" });
    expect(db.escrituras).toEqual([]);
    expect(casa(ID.casaAjena)).toMatchObject(ANTES);
  });

  it("guarda la zona con su cantón y su distrito, y la pregunta queda contestada", async () => {
    expect(await confirmar("lindora")).toMatchObject({ ok: true, aviso: "DP-LHD6L0 queda en Lindora." });
    expect(casa()).toMatchObject({ zona: "Lindora", canton: "Santa Ana", distrito: "Pozos", provincia: "San José" });
    expect(pregunta()).toMatchObject({ estado: "activo", respuesta: "Lindora" });
    expect(pregunta("k2")).toMatchObject({ estado: "pendiente", respuesta: null });
    expect(todoConCorredor()).toBe(true);
  });

  it("una zona que no está en la lista se guarda, pero primero se avisa qué se pierde", async () => {
    expect(await confirmar("orotina")).toEqual({ ok: false, error: expect.stringMatching(/^«Orotina» no está en la lista de zonas/), campo: "zona", seguir: "Guardarla así" });
    expect(db.escrituras).toEqual([]);
    expect(await confirmarDondeQueda(formulario({ casa: ID.casa, zona: "orotina", seguro: "si" }))).toMatchObject({ ok: true, aviso: "DP-LHD6L0 queda en Orotina." });
    expect(casa().zona).toBe("Orotina");
    expect(pregunta()).toMatchObject({ estado: "activo", respuesta: "Orotina" });
    expect(todoConCorredor()).toBe(true);
  });

  it("si tocó «¿Quisiste decir Escazú?», vale eso y no lo que dejó escrito", async () => {
    const f = formulario({ casa: ID.casa, zona: "escasu" });
    f.append("zona", "Lindora");
    expect(await confirmarDondeQueda(f)).toMatchObject({ ok: true, aviso: "DP-LHD6L0 queda en Lindora." });
  });

  it("si no se pudo guardar, lo dice y la casa sigue igual", async () => {
    db.errorEn.conocimiento = { code: "XX000" };
    expect(await confirmar("Lindora")).toEqual({ ok: false, error: "No se pudo guardar la zona. Inténtalo de nuevo." });
    expect(casa()).toMatchObject(ANTES);
  });

  it("sin una pregunta de por medio la guarda igual, pero no ofrece deshacer", async () => {
    const r = await confirmar("Lindora", OTRA_CASA);
    expect(r).toMatchObject({ ok: true, aviso: "P-002 queda en Lindora." });
    expect(r.ok && r.deshacer).toBeFalsy();
    expect(casa(OTRA_CASA).zona).toBe("Lindora");
  });
});

describe("deshacer la zona elegida", () => {
  it("la casa vuelve a donde estaba y la pregunta queda otra vez por contestar", async () => {
    const vuelta = await conVuelta();
    db.escrituras.length = 0;
    expect(await deshacerDondeQueda(formulario(vuelta))).toEqual({ ok: true, aviso: "Quedó como estaba." });
    expect(casa()).toMatchObject(ANTES);
    expect(pregunta()).toMatchObject({ estado: "pendiente", respuesta: null, tema: TEMA });
    expect(todoConCorredor()).toBe(true);
    // Un segundo toque no hace daño.
    expect(await deshacerDondeQueda(formulario(vuelta))).toMatchObject({ ok: true });
    expect(casa()).toMatchObject(ANTES);
  });

  it("si la casa cambió después, no la pisa", async () => {
    const vuelta = await conVuelta();
    Object.assign(casa(), { zona: "Curridabat" });
    db.escrituras.length = 0;
    expect(await deshacerDondeQueda(formulario(vuelta))).toEqual({ ok: false, error: "Esa casa cambió después: no deshice nada." });
    expect(db.escrituras).toEqual([]);
  });

  it("un código armado a mano, el de otra casa o el de otro corredor no abren", async () => {
    const vuelta = await conVuelta();
    db.escrituras.length = 0;
    const malos = [
      { casa: ID.casa, vuelta: "" },
      { casa: ID.casa, vuelta: `${vuelta.vuelta}x` },
      { casa: OTRA_CASA, vuelta: vuelta.vuelta! },
    ];
    for (const f of malos) expect(await deshacerDondeQueda(formulario(f))).toMatchObject({ ok: false, error: expect.stringMatching(/Ya no se puede deshacer/) });
    estado.sesion!.corredor = { ...corredor, id: ID.otro };
    expect(await deshacerDondeQueda(formulario(vuelta))).toMatchObject({ ok: false });
    expect(db.escrituras).toEqual([]);
  });
});
