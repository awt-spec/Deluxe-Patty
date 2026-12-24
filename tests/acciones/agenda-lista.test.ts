import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Corredor } from "@/lib/datos/tipos";
import { leerPedido } from "@/lib/panel/agenda-vista";
import { CASA_ESCAZU, CASA_RIO_ORO, agendaDePrueba, corredor as patricia, local, type BaseAgenda } from "./base-agenda";
import { ID } from "./entorno";

// Las visitas de la pestaña Todas y la lista que se baja para Excel, con la sesión del corredor: las dos traen lo mismo. Es lunes 16 de
// noviembre de 2026, 9:00 a. m. en Costa Rica; mañana a las 2 hay una con Marta en Río Oro.

vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
const { casasConVisitas, leerLista } = await import("@/lib/panel/agenda-lista");
const { GET } = await import("@/app/panel/agenda/(vista)/descargar/route");

const HOY = "2026-11-16";
const corredor = patricia as unknown as Corredor;
const deluxe = { corredor_id: ID.deluxe };
const id = (n: number) => `40000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
const visita = (n: number, cuando: string, extra: Record<string, unknown> = {}, minutos = 60) => ({
  id: id(n),
  ...deluxe,
  contacto_id: ID.cliente,
  propiedad_id: CASA_ESCAZU,
  inicio: local(cuando),
  fin: new Date(Date.parse(local(cuando)) + minutos * 60_000).toISOString(),
  ...extra,
});

let db: BaseAgenda;
let foto: string;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(local("2026-11-16T09:00")));
  db = agendaDePrueba();
  db.agregar(
    "citas",
    visita(1, "2026-05-10T10:00", { estado: "realizada" }),
    visita(2, "2026-10-05T10:00", { estado: "no_asistio" }),
    visita(3, "2026-11-10T10:00", { estado: "agendada", propiedad_id: CASA_RIO_ORO }),
    visita(4, "2026-11-12T10:00", { estado: "cancelada" }),
    visita(5, "2026-11-17T23:30", { estado: "confirmada", propiedad_id: null }, 90),
    visita(6, "2027-01-08T10:00"),
  );
  foto = db.foto();
});
afterEach(() => {
  // Solo lee, y siempre con la sesión.
  expect(db.foto()).toBe(foto);
  expect(db.sinCorredor).toEqual([]);
  vi.useRealTimers();
});

const pedir = async (q: Record<string, string>) => {
  const r = await leerLista(db.sesion as never, corredor, leerPedido(q, HOY), HOY);
  return { ...r, ids: r.visitas.map((v) => v.id) };
};

describe("leerLista", () => {
  it("de tres meses atrás a todo lo que viene; con «las de antes», también las viejas; nada de otro corredor", async () => {
    expect(await pedir({ vista: "lista" })).toMatchObject({ ids: [id(2), id(3), id(4), ID.cita, id(5), id(6)], desde: "2026-08-18", casa: null });
    expect((await pedir({ vista: "lista", todo: "si" })).ids[0]).toBe(id(1));
  });
  it("la de una casa trae toda su historia, por vieja que sea, y solo la suya", async () => {
    expect(await pedir({ vista: "lista", casa: CASA_ESCAZU })).toMatchObject({ ids: [id(1), id(2), id(4), id(6)], casa: { id: CASA_ESCAZU, codigo: "DP-1", titulo: "Casa en Escazú" } });
    expect((await pedir({ vista: "lista", casa: CASA_ESCAZU, mes: "2026-10" })).ids).toEqual([id(2)]);
  });
  it("una casa de otro corredor es como si no existiera", async () => {
    db.agregar("citas", { id: id(7), corredor_id: ID.otro, contacto_id: ID.clienteAjeno, propiedad_id: ID.casaAjena, inicio: local("2026-11-18T10:00"), fin: local("2026-11-18T11:00") });
    foto = db.foto();
    const r = await pedir({ vista: "lista", casa: ID.casaAjena });
    expect(r.casa).toBeNull();
    expect(r.ids).toEqual((await pedir({ vista: "lista" })).ids);
  });
  it("una casa sin visitas sale sola y vacía", async () => {
    db.agregar("propiedades", { id: id(8), ...deluxe, codigo: "DP-3", titulo: "Lote en Atenas", estado: "activa" });
    foto = db.foto();
    expect(await pedir({ vista: "lista", casa: id(8) })).toMatchObject({ ids: [], casa: { codigo: "DP-3" } });
  });
  it("la que cruza la medianoche es solo del día en que empezó", async () => {
    expect((await pedir({ vista: "dia", fecha: "2026-11-17" })).ids).toEqual([ID.cita, id(5)]);
    expect((await pedir({ vista: "dia", fecha: "2026-11-18" })).ids).toEqual([]);
  });
  it("si la base falla no se hace pasar por una lista vacía", async () => {
    db.falla["select propiedades"] = { code: "57014" };
    await expect(pedir({ vista: "lista", casa: CASA_ESCAZU })).rejects.toThrow();
    db.falla["select citas"] = { code: "57014" };
    await expect(pedir({ vista: "lista" })).rejects.toThrow();
  });
});

describe("casasConVisitas", () => {
  it("pide solo las del corredor, una visita de cada una, y no enseña más que su nombre", async () => {
    const hecho: unknown[][] = [];
    const consulta: Record<string, unknown> = { then: (ok: (r: unknown) => void) => ok({ data: [{ id: "c", codigo: "DP-1", titulo: "Casa", citas: [{ id: "v" }] }], error: null }) };
    for (const m of ["select", "eq", "limit", "order"]) consulta[m] = (...a: unknown[]) => (hecho.push([m, ...a]), consulta);
    const casas = await casasConVisitas({ from: (t: string) => (hecho.push(["from", t]), consulta) } as never, corredor);
    expect(casas).toEqual([{ id: "c", codigo: "DP-1", titulo: "Casa" }]);
    expect(hecho).toContainEqual(["from", "propiedades"]);
    expect(hecho).toContainEqual(["eq", "corredor_id", ID.deluxe]);
    expect(hecho).toContainEqual(["limit", 1, { referencedTable: "citas" }]);
  });
});

describe("Descargar la lista", () => {
  const bajar = async (q: string) => {
    const r = await GET(new Request(`https://panel.example/panel/agenda/descargar${q}`));
    const [titulos, ...filas] = (await r.text()).trim().split("\r\n");
    return { r, titulos, filas, nombre: decodeURIComponent(/filename\*=UTF-8''(.*)$/.exec(r.headers.get("Content-Disposition")!)![1]!) };
  };
  it("lo mismo que se ve: la vista y el día", async () => {
    const { r, titulos, filas, nombre } = await bajar("?vista=dia&fecha=2026-11-17");
    expect(r.headers.get("Content-Type")).toContain("text/csv");
    expect(r.headers.get("Cache-Control")).toContain("no-store");
    expect(nombre).toBe("Visitas del martes 17 de noviembre.csv");
    expect(titulos).toMatch(/Día;Hora;Termina;Cliente;Teléfono/);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatch(/^17\/11\/2026;.*Marta Ríos;\+506 8888 0004;Casa en Río Oro;DP-2;Río Oro/);
  });
  it("en Todas, con la pestaña, la zona, el resultado y lo escrito en el buscador", async () => {
    expect((await bajar("?vista=lista&ver=pasadas")).filas).toHaveLength(2);
    expect((await bajar("?vista=lista&ver=pasadas&estado=no_asistio")).filas).toHaveLength(1);
    expect((await bajar("?vista=lista&ver=pasadas&zona=R%C3%ADo%20Oro")).filas).toHaveLength(1);
    expect((await bajar("?vista=lista&q=marta")).filas).toHaveLength(1);
    expect((await bajar(`?vista=lista&ver=pasadas&casa=${CASA_ESCAZU}`)).nombre).toBe("Visitas pasadas a DP-1.csv");
  });
  it("sin visitas baja los títulos, y una dirección rara no la tumba", async () => {
    expect((await bajar("?vista=semana&fecha=2026-06-01")).filas).toEqual([]);
    expect((await bajar("?vista=no&fecha=2026-02-31&ver=x&casa=1&mes=2026-99")).nombre).toBe("Visitas del lunes 16 de noviembre.csv");
  });
  it("si la base no contesta lo dice para que se pueda volver, y al registro no va nada de los clientes", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    db.falla["select citas"] = { code: "57014" };
    const r = await GET(new Request("https://panel.example/panel/agenda/descargar?vista=lista"));
    expect(r.status).toBe(500);
    expect(r.headers.get("Content-Type")).toContain("text/plain");
    expect(await r.text()).toContain("Vuelve atrás");
    expect(JSON.stringify(registro.mock.calls)).toContain("error_descargar_agenda");
    registro.mockRestore();
  });
  it("nunca trae las de otro corredor", async () => {
    for (const q of ["?vista=dia&fecha=2026-11-17", "?vista=mes&fecha=2026-11-01", "?vista=lista", `?vista=lista&casa=${ID.casaAjena}`]) expect((await bajar(q)).filas.join(), q).not.toContain("Ajeno");
  });
});
