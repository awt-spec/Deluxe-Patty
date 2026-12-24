import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sincronizarVisitas } from "../lib/google/calendario";
import type { ConexionGoogle } from "../lib/google/conexion";
import { idEvento } from "../lib/google/google";
import { noExisten, noExistenEnSelect } from "./acciones/columnas";

// Las visitas en Google Calendar. La base de mentira rechaza lo que rechaza la de verdad (una columna que no existe): así se
// descubrió que esto nunca había funcionado desde que se quitó `citas.calendario_evento_id`.

const AHORA = new Date("2026-12-23T18:00:00Z");
const ID = "0fd3a1c2-9b7e-4c11-8a55-0123456789ab";
const conexion: ConexionGoogle = { corredorId: "c1", correo: "ana@ejemplo.test", calendario: "primary", correoLeidoHasta: null, acceso: async () => "tok" };
const corredor = { id: "c1", nombre_contacto: "Ana" };

const visita = (x: Record<string, unknown> = {}) => ({
  id: ID,
  inicio: "2026-12-24T16:00:00Z",
  fin: "2026-12-24T17:00:00Z",
  estado: "agendada",
  calendario_sincronizado_at: null as string | null,
  updated_at: "2026-12-23T17:00:00Z",
  contactos: { nombre: "Laura", telefono: "+50688000001", email: "laura@ejemplo.test" },
  propiedades: { titulo: "Casa en Escazú", zona: "Escazú", canton: "Escazú" },
  ...x,
});

function base(filas: ReturnType<typeof visita>[]) {
  const anotadas: Record<string, unknown>[] = [];
  const db = {
    from: (tabla: string) => ({
      select: (pedido: string) => {
        const malas = noExistenEnSelect(tabla, pedido);
        const fin = Promise.resolve(malas.length ? { data: null, error: { code: "42703" } } : { data: filas, error: null });
        const cadena = { eq: () => cadena, gte: () => cadena, limit: () => fin };
        return cadena;
      },
      update: (cambios: Record<string, unknown>) => {
        const malas = noExisten(tabla, Object.keys(cambios));
        if (!malas.length) anotadas.push(cambios);
        const fin = { eq: () => fin, then: (sigue: (r: { error: { code: string } | null }) => void) => sigue({ error: malas.length ? { code: "42703" } : null }) };
        return fin;
      },
    }),
  } as unknown as SupabaseClient;
  return { db, anotadas };
}

describe("visitas en Google Calendar", () => {
  const pedidos: { metodo: string; url: string; cuerpo: Record<string, unknown> | null }[] = [];
  let contesta: number[] = [];
  beforeEach(() => {
    vi.useFakeTimers({ now: AHORA });
    pedidos.length = 0;
    contesta = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      pedidos.push({ metodo: init.method!, url, cuerpo: init.body ? JSON.parse(init.body as string) : null });
      return new Response("{}", { status: contesta.shift() ?? 200 });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("el id sale de la visita y solo lleva lo que Google acepta", () => {
    expect(idEvento(ID)).toBe("visita0fd3a1c29b7e4c118a550123456789ab");
    expect(idEvento(ID)).toMatch(/^[0-9a-v]{5,1024}$/);
  });

  it("una visita nueva se crea con su id, invita al cliente y queda anotada", async () => {
    const { db, anotadas } = base([visita()]);
    expect(await sincronizarVisitas(db, conexion, corredor)).toEqual({ creados: 1, actualizados: 0, borrados: 0, fallidos: 0 });
    expect(pedidos).toMatchObject([{ metodo: "POST", cuerpo: { id: idEvento(ID), status: "confirmed", summary: "Visita: Casa en Escazú · Laura", attendees: [{ email: "laura@ejemplo.test" }] } }]);
    expect(anotadas).toEqual([{ calendario_sincronizado_at: AHORA.toISOString() }]);
  });

  it("dice con quién es; sin nombre, el teléfono una sola vez y con espacios", async () => {
    const { db } = base([visita(), visita({ id: ID.replace("0f", "1f"), contactos: { nombre: null, telefono: "+50688000005", email: null } })]);
    await sincronizarVisitas(db, conexion, corredor);
    expect(pedidos[0]!.cuerpo!.description).toContain("Visita con Laura (+506 8800 0001).");
    expect(pedidos[1]!.cuerpo).toMatchObject({ summary: "Visita: Casa en Escazú · +506 8800 0005" });
    expect(pedidos[1]!.cuerpo!.description).toContain("Visita con +506 8800 0005.\n");
  });

  it("si ya estaba allá y no había quedado anotada, se pone al día en vez de duplicarla", async () => {
    contesta = [409];
    const { db } = base([visita()]);
    expect(await sincronizarVisitas(db, conexion, corredor)).toMatchObject({ creados: 1, fallidos: 0 });
    expect(pedidos.map((p) => p.metodo)).toEqual(["POST", "PATCH"]);
  });

  it("la que cambió se actualiza; si allá ya no está, se crea otra vez; la que sigue igual no se toca", async () => {
    contesta = [200, 404];
    const { db } = base([
      visita({ calendario_sincronizado_at: "2026-12-23T10:00:00Z" }),
      visita({ id: ID.replace("0f", "1f"), calendario_sincronizado_at: "2026-12-23T10:00:00Z" }),
      visita({ id: ID.replace("0f", "2f"), calendario_sincronizado_at: "2026-12-23T17:00:05Z" }),
    ]);
    expect(await sincronizarVisitas(db, conexion, corredor)).toMatchObject({ creados: 0, actualizados: 2, fallidos: 0 });
    expect(pedidos.map((p) => p.metodo)).toEqual(["PATCH", "PATCH", "POST"]);
  });

  it("la cancelada se borra solo si estaba; una que ya pasó sin estar en Google no manda una invitación vieja", async () => {
    const { db } = base([
      visita({ estado: "cancelada", calendario_sincronizado_at: "2026-12-23T10:00:00Z" }),
      visita({ id: ID.replace("0f", "1f"), estado: "cancelada" }),
      visita({ id: ID.replace("0f", "2f"), inicio: "2026-12-23T14:00:00Z", fin: "2026-12-23T15:00:00Z" }),
    ]);
    expect(await sincronizarVisitas(db, conexion, corredor)).toEqual({ creados: 0, actualizados: 0, borrados: 1, fallidos: 0 });
    expect(pedidos.map((p) => p.metodo)).toEqual(["DELETE"]);
  });
});
