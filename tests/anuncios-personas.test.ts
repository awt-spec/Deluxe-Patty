import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { anunciosDe } from "@/lib/anuncios/datos";
import { personasDeCifra, visitasACasas } from "@/lib/anuncios/personas";
import type { Corredor } from "@/lib/datos/tipos";
import { BaseMemoria } from "./acciones/base-memoria";

// Quiénes hay detrás de cada cifra de Anuncios, leído como si RLS no estuviera: el corredor_id tiene que ir en cada consulta.

const YO = "corredor-1";
const ahora = new Date("2026-12-23T18:00:00Z");
const corredor = { id: YO, zona_horaria: "America/Costa_Rica" } as Corredor;
type Fila = Record<string, unknown>;
const mio = (x: Fila): Fila => ({ corredor_id: YO, ...x });
const visita = (id: string, x: Fila = {}) => mio({ id, contacto_id: "c1", propiedad_id: "p1", estado: "agendada", inicio: "2026-12-28T16:00:00Z", ...x });
const cliente = (id: string, x: Fila = {}) =>
  mio({ id, nombre: id, telefono: "+50688881234", es_corredor: false, etapa: "interesado", anuncio_id: "a1", created_at: "2026-12-10T15:00:00Z", ultima_actividad_at: null, cierre_comision: null, cierre_moneda: null, cierre_at: null, ...x });

function armar() {
  const base = new BaseMemoria(
    {
      anuncios_e24: [mio({ id: "a1", referencia: "ESC7K2", titulo: "Escazú", url: "https://www.encuentra24.com/x/1", estado: "activo", publicado_en: "2026-11-13", vence_en: "2027-01-12", propiedad_id: "p1" })],
      propiedades: [mio({ id: "p1", codigo: "DLX-1", titulo: "Casa", estado: "activa", operacion: "venta", precio: 1, moneda: "USD", url_e24: null, fotos: null })],
      contactos: [
        cliente("c1"),
        cliente("c2", { etapa: "cerrado", cierre_comision: 3400, cierre_moneda: "USD", cierre_at: "2026-12-20T15:00:00Z" }),
        // De antes: cuenta porque volvió a escribir por el anuncio.
        cliente("c3", { created_at: "2026-01-10T15:00:00Z" }),
        cliente("ajeno", { corredor_id: "otro" }),
      ],
      citas: [visita("v1"), visita("v2", { contacto_id: "c2", estado: "cancelada" }), visita("v3", { contacto_id: "c3", propiedad_id: "p2" }), visita("v4", { corredor_id: "otro" }), visita("v5", { propiedad_id: null })],
      conversaciones: [mio({ id: "conv-3", contacto_id: "c3" })],
      mensajes: [mio({ id: "m1", conversacion_id: "conv-3", direccion: "entrante", contenido: "Hola, me interesa. Ref: ESC7K2", created_at: "2026-12-15T15:00:00Z" })],
    },
    YO,
  );
  return { base, db: base.backend as unknown as SupabaseClient };
}

describe("quiénes hay detrás de cada cifra", () => {
  it("son los que cuenta la cifra, solo del corredor", async () => {
    const { base, db } = armar();
    const datos = await anunciosDe(db, corredor, ahora);
    const de = async (lista: "escribieron" | "visitas" | "cierres") => (await personasDeCifra(db, corredor, datos, lista, ahora)).map((p) => p.cliente.id);
    expect(datos.cifras).toMatchObject({ escribieron: 3, conVisita: 1, cierres: 1 });
    expect(await de("escribieron")).toEqual(["c3", "c1", "c2"]);
    expect(await de("visitas")).toEqual(["c1"]);
    expect(await de("cierres")).toEqual(["c2"]);
    expect(base.sinCorredor).toEqual([]);
  });

  it("las visitas de una casa: en pie o ya hechas, y ninguna de otra ni de otro corredor", async () => {
    const { base, db } = armar();
    expect((await visitasACasas(db, YO, "p1")).map((v) => v.contacto_id)).toEqual(["c1"]);
    expect((await visitasACasas(db, YO)).map((v) => v.propiedad_id)).toEqual(["p1", "p2"]);
    expect(await visitasACasas(db, "otro-mas", "p1")).toEqual([]);
    expect(base.sinCorredor).toEqual([]);
  });
});
