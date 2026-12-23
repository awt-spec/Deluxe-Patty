import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Corredor } from "@/lib/datos/tipos";
import { idsVistos } from "@/lib/encuentra24/datos";
import { duenosDe } from "@/lib/panel/duenos-datos";
import { BaseMemoria } from "./acciones/base-memoria";

// Lo que lee la pantalla de Dueños directos, con la sesión del corredor.

const YO = "corredor-1";
const ahora = new Date("2026-12-23T18:00:00Z");
const corredor = { id: YO, nombre: "Deluxe Properties", nombre_contacto: "Patricia", zona_horaria: "America/Costa_Rica" } as Corredor;
const lead = (id: string, estado_contacto: string, x: Record<string, unknown> = {}) => ({
  id,
  corredor_id: YO,
  e24_id: id,
  estado_contacto,
  es_dueno: true,
  estado_at: "2026-12-10T12:00:00Z",
  created_at: "2026-12-10T12:00:00Z",
  url: "https://www.encuentra24.com/costa-rica-es/bienes-raices-venta-de-propiedades-casas/x/1",
  titulo: "Casa",
  zona: "San José provincia, Escazú, San Rafael",
  precio: 350000,
  moneda: "USD",
  nombre_anunciante: "Ana Mora",
  telefono: "+50688881234",
  puntaje: 80,
  senales: [],
  notas: null,
  propiedad_id: null,
  ...x,
});
const cliente = (x: Record<string, unknown> = {}) => ({ id: "c1", corredor_id: YO, es_corredor: false, etapa: "interesado", busca: { operacion: "venta", zonas: ["Escazú"] }, ...x });
// Como si RLS no estuviera: el corredor_id tiene que ir en cada consulta.
const db = (base: BaseMemoria) => base.backend as unknown as SupabaseClient;
const leer = (leads_duenos: Record<string, unknown>[], mas: Record<string, Record<string, unknown>[]> = {}) => {
  const base = new BaseMemoria({ leads_duenos, contactos: [], propiedades: [], ...mas }, YO);
  return { base, datos: duenosDe(db(base), corredor, ahora) };
};

describe("dueños del corredor", () => {
  it("los vivos por puntaje, los descartados aparte y las cuentas sobre todos", async () => {
    const { base, datos } = leer([
      lead("a", "nuevo", { puntaje: 70 }),
      lead("b", "nuevo", { puntaje: 90 }),
      lead("sin", "nuevo", { puntaje: null }),
      lead("c", "descartado", { senales: [{ tipo: "caida", etapa: "contactado" }] }),
      lead("d", "descartado", { es_dueno: false }),
      lead("e", "nuevo", { es_dueno: false }),
      lead("z", "nuevo", { corredor_id: "otro" }),
    ]);
    const d = await datos;
    expect(d.duenos.map((x) => x.id)).toEqual(["b", "a", "sin"]);
    // También el que se marcó como corredor, para poder devolverlo; los que la revisión nunca mostró, no.
    expect(d.descartados.map((x) => x.id).sort()).toEqual(["c", "d"]);
    expect(d.embudo.slice(0, 2)).toMatchObject([{ ahora: 3, llegaron: 4 }, { ahora: 0, llegaron: 1, cayeron: 1 }]);
    expect(d.cifras).toMatchObject({ total: 4, porEscribir: 3, cayeron: 1 });
    expect(base.sinCorredor).toEqual([]);
  });

  it("trae el lugar corto, el mensaje que toca y la casa enlazada", async () => {
    const d = await leer([lead("a", "publicada", { propiedad_id: "p1" }), lead("b", "respondio")], {
      propiedades: [
        { id: "p1", corredor_id: YO, titulo: "Casa Moravia", estado: "inactiva" },
        { id: "p2", corredor_id: YO, titulo: "Otra", estado: "activa" },
      ],
    }).datos;
    expect(d.duenos.find((x) => x.id === "a")).toMatchObject({ lugar: "San Rafael de Escazú", casa: { id: "p1", titulo: "Casa Moravia", estado: "inactiva" } });
    expect(d.duenos.find((x) => x.id === "b")).toMatchObject({ casa: null });
    expect(d.duenos.find((x) => x.id === "b")?.mensaje).toContain("Gracias por contestarme");
  });

  it("a quién llamar mira a los clientes propios que no son corredores", async () => {
    const d = await leer([lead("a", "nuevo")], { contactos: [cliente(), cliente({ id: "c2", es_corredor: true }), cliente({ id: "c3", corredor_id: "otro" })] }).datos;
    expect(d.llamar.map((x) => x.motivo)).toEqual(["Muy probable que sea el dueño · 1 cliente tuyo busca en Escazú"]);
  });

  it("cada dueño dice qué clientes suyos buscan ahí, con la misma operación", async () => {
    const enSantaAna = { zona: "San José provincia, Santa Ana, Santa Ana" };
    const d = await leer([lead("a", "contactado", { habitaciones: 3, m2_construccion: 220 }), lead("b", "nuevo", enSantaAna), lead("c", "descartado")], {
      contactos: [
        cliente({ nombre: "Laura" }),
        cliente({ id: "c2", nombre: "Diego", busca: { operacion: "venta", zonas: ["Santa Ana", "San Rafael de Escazú"] } }),
        cliente({ id: "c3", nombre: "Quiere alquilar", busca: { operacion: "alquiler", zonas: ["Escazú"] } }),
        cliente({ id: "c4", nombre: "Ya compró", etapa: "cerrado" }),
        cliente({ id: "c5", nombre: "Sin zona", busca: { operacion: "venta" } }),
        cliente({ id: "c6", nombre: "De otro", corredor_id: "otro" }),
      ],
    }).datos;
    expect(d.duenos.map((x) => [x.id, x.buscan.map((c) => c.nombre)])).toEqual([["a", ["Laura", "Diego"]], ["b", ["Diego"]]]);
    expect(d.duenos[0]).toMatchObject({ habitaciones: 3, m2_construccion: 220, buscan: [{ id: "c1", busca: { zonas: ["Escazú"] } }, { id: "c2" }] });
  });

  it("con más de mil dueños no se pierde ninguno (Supabase entrega hasta mil por consulta)", async () => {
    const muchos = Array.from({ length: 2300 }, (_, i) => lead(`l${String(i).padStart(4, "0")}`, "descartado"));
    const { base, datos } = leer(muchos);
    expect((await datos).cifras.cayeron).toBe(2300);
    // La búsqueda semanal usa la misma lectura para no volver a revisar (y pagar) un anuncio ya visto.
    expect((await idsVistos(db(base), YO)).size).toBe(2300);
  });

  it("si la base falla, lo dice: no muestra una lista vacía", async () => {
    const base = new BaseMemoria({ leads_duenos: [lead("a", "nuevo")], contactos: [], propiedades: [] }, YO);
    base.falla["select leads_duenos"] = { code: "57014", message: "timeout" };
    await expect(duenosDe(db(base), corredor, ahora)).rejects.toThrow("duenosDe");
  });
});
