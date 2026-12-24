import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { anunciosDe, textoDeAnuncio } from "@/lib/anuncios/datos";
import { crearRepositorioSupabase } from "@/lib/datos/repositorio";
import type { Corredor } from "@/lib/datos/tipos";
import { BaseMemoria } from "./acciones/base-memoria";

// Lo que leen la pantalla de Anuncios (con la sesión) y el comando «reporte» de WhatsApp (con el backend): las mismas cuentas.

const YO = "corredor-1";
const ahora = new Date("2026-12-23T18:00:00Z");
const corredor = { id: YO, zona_horaria: "America/Costa_Rica" } as Corredor;
type Fila = Record<string, unknown>;
const mio = (x: Fila): Fila => ({ corredor_id: YO, ...x });
const anuncio = (id: string, x: Fila = {}) =>
  mio({ id, referencia: `REF${id.toUpperCase()}`, titulo: `Anuncio ${id}`, e24_id: id, url: `https://www.encuentra24.com/${id}`, estado: "activo", publicado_en: "2026-11-13", vence_en: "2027-01-12", propiedad_id: `p-${id}`, ...x });
const casa = (id: string, x: Fila = {}) => mio({ id, codigo: id, titulo: `Casa ${id}`, estado: "activa", operacion: "venta", precio: 100, moneda: "USD", url_e24: null, fotos: null, ...x });
const cliente = (id: string, x: Fila = {}) =>
  mio({ id, nombre: `Cliente ${id}`, telefono: "+50688881234", es_corredor: false, etapa: "interesado", anuncio_id: "a1a1", created_at: "2026-12-10T15:00:00Z", ultima_actividad_at: null, cierre_comision: null, cierre_moneda: null, cierre_at: null, ...x });
const mensaje = (id: string, contenido: string, x: Fila = {}) => mio({ id, conversacion_id: "conv-1", direccion: "entrante", contenido, created_at: "2026-12-15T15:00:00Z", ...x });

function armar(x: Record<string, Fila[]> = {}) {
  const base = new BaseMemoria(
    { anuncios_e24: [anuncio("a1a1")], propiedades: [casa("p-a1a1")], contactos: [], citas: [], mensajes: [], conversaciones: [mio({ id: "conv-1", contacto_id: "viejo" })], ...x },
    YO,
  );
  // Como si RLS no estuviera: el corredor_id tiene que ir en cada consulta.
  const db = base.backend as unknown as SupabaseClient;
  const repo = () => crearRepositorioSupabase(db);
  const texto = (id: string, whatsapp_numero: string | null = "+50660000000") => textoDeAnuncio(db, { id: YO, whatsapp_numero }, id);
  return { base, repo, texto, panel: (x: Partial<Corredor> = {}) => anunciosDe(db, { ...corredor, ...x }, ahora), reporte: () => repo().reporteAnuncios(YO, new Date("2026-11-23T18:00:00Z")) };
}

describe("lo que se lee de los anuncios", () => {
  it("solo lo del corredor, con la casa, los clientes y las visitas de cada uno", async () => {
    const { base, panel } = armar({
      anuncios_e24: [anuncio("a1a1"), anuncio("a2a2", { estado: "eliminado" }), anuncio("ajeno", { corredor_id: "otro" })],
      propiedades: [casa("p-a1a1", { estado: "vendida" }), casa("sola"), casa("ajena", { corredor_id: "otro" })],
      contactos: [cliente("c1"), cliente("c2", { es_corredor: true }), cliente("c3", { corredor_id: "otro" })],
      citas: [mio({ id: "v1", contacto_id: "c1", propiedad_id: "p-a1a1", estado: "agendada" }), mio({ id: "v2", contacto_id: "c1", propiedad_id: "p-a1a1", estado: "cancelada" })],
    });
    const d = await panel();
    expect(d.anuncios).toHaveLength(1);
    expect(d.anuncios[0]).toMatchObject({ id: "a1a1", dias: 40, escribieron: 1, conVisita: 1, casa: { estado: "vendida" }, clientes: [{ id: "c1", nombre: "Cliente c1", telefono: "+50688881234" }] });
    expect(d.quitados.map((a) => a.id)).toEqual(["a2a2"]);
    expect(d.queHacer.map((x) => [x.tipo, x.anuncioId ?? x.casaId])).toEqual([["quitar", "a1a1"], ["sin_anuncio", "sola"]]);
    expect(base.sinCorredor).toEqual([]);
  });

  it("todas sus casas vienen para elegir de cuál preparar un anuncio, con su portada y sin el resto de las fotos", async () => {
    const fotos = [{ url: "https://x/sala.jpg", orden: 2 }, { url: "https://x/fachada.jpg", mejorada_url: "https://x/fachada-mejorada.jpg", orden: 1 }];
    const { panel } = armar({ propiedades: [casa("p-a1a1", { fotos }), casa("vendida", { estado: "vendida" }), casa("ajena", { corredor_id: "otro" })] });
    const d = await panel({ activo: false });
    expect(d.casas.map((c) => [c.id, c.portada])).toEqual([["p-a1a1", "https://x/fachada-mejorada.jpg"], ["vendida", null]]);
    expect(d.anuncios[0].casa?.portada).toBe("https://x/fachada-mejorada.jpg");
    expect(d.casas[0]).not.toHaveProperty("fotos");
    // Fuera de la demo, una foto que no es de su carpeta no se muestra.
    expect((await panel({ activo: true })).casas[0].portada).toBeNull();
  });

  it("los últimos 30 días son días del corredor: no cambian a media tarde", async () => {
    // 23 de noviembre a las 12:35 en Costa Rica: a las 12:00 del 23 de diciembre todavía son 30 días, y a las 13:00 también.
    const { panel } = armar({ contactos: [cliente("c1", { created_at: "2026-11-23T06:00:00Z" }), cliente("c2", { created_at: "2026-11-23T05:59:59Z" })] });
    expect((await panel()).anuncios[0]).toMatchObject({ escribieron: 2, escribieron30: 1 });
  });

  it("el que ya era cliente y escribe por el enlace cuenta en el mes, igual en el panel y en WhatsApp", async () => {
    const { base, panel, reporte } = armar({
      contactos: [cliente("viejo", { created_at: "2026-01-10T15:00:00Z" })],
      mensajes: [
        mensaje("m1", "Hola, me interesa la propiedad del anuncio ref. REFA1A1"),
        mensaje("m2", "Mándeme las referencias"),
        mensaje("m3", "La ref. REFA1A1 sigue disponible", { direccion: "saliente" }),
      ],
    });
    expect((await panel()).anuncios[0]).toMatchObject({ escribieron: 1, escribieron30: 1 });
    expect(await reporte()).toMatchObject([{ id: "a1a1", contactos_periodo: 1, contactos_total: 1, publicado_en: "2026-11-13", casa_estado: "activa" }]);
    base.tablas.mensajes[0].created_at = "2026-10-15T15:00:00Z";
    expect((await panel()).anuncios[0]).toMatchObject({ escribieron: 1, escribieron30: 0 });
    expect(await reporte()).toMatchObject([{ contactos_periodo: 0, contactos_total: 1 }]);
    expect(base.sinCorredor).toEqual([]);
  });

  it("con más de mil clientes no se pierde ninguno", async () => {
    const { panel, reporte } = armar({ contactos: Array.from({ length: 1200 }, (_, i) => cliente(`c${i}`)) });
    expect((await panel()).anuncios[0].escribieron).toBe(1200);
    expect((await reporte())[0].contactos_total).toBe(1200);
  });

  it("a los tres días de vencer solo se avisa de las casas que siguen en oferta: a la vendida no se le renueva el anuncio", async () => {
    const { base, repo } = armar({
      anuncios_e24: ["a1a1", "a2a2", "a3a3", "a4a4"].map((id) => anuncio(id, { vence_en: "2026-12-25", aviso_vencimiento_enviado_at: null, ...(id === "a4a4" ? { propiedad_id: null } : {}) })),
      propiedades: [casa("p-a1a1"), casa("p-a2a2", { estado: "vendida" }), casa("p-a3a3", { estado: "alquilada" })],
    });
    const r = await repo().anunciosPorVencer(YO, "2026-12-23", "2026-12-26");
    expect(r).toEqual([
      { id: "a1a1", titulo: "Anuncio a1a1", referencia: "REFA1A1", vence_en: "2026-12-25" },
      { id: "a4a4", titulo: "Anuncio a4a4", referencia: "REFA4A4", vence_en: "2026-12-25" },
    ]);
    expect(base.sinCorredor).toEqual([]);
  });

  it("si la base falla, lo dice: no muestra cero clientes", async () => {
    for (const tabla of ["anuncios_e24", "propiedades", "contactos", "citas", "mensajes"]) {
      const { base, panel } = armar();
      base.falla[`select ${tabla}`] = { code: "57014", message: "timeout" };
      await expect(panel(), tabla).rejects.toThrow();
    }
  });
});

describe("el texto de un anuncio", () => {
  const texto_preparado = {
    es: { titulo: "Casa en Escazú", descripcion: "Amplia y clara." },
    en: { titulo: "House in Escazú", descripcion: "Bright." },
    orden_fotos: [{ foto: 2, muestra: "la fachada" }, { foto: 9, muestra: "una que ya no está" }],
    sugerencias: ["Agrega la cuota", 5, " "],
  };
  const fotos = [{ url: "https://x/fachada.jpg", orden: 2 }, { url: "https://x/sala.jpg", orden: 1 }];

  it("viene como se publica: con su enlace, el orden de las fotos y nada que falte", async () => {
    const { base, texto } = armar({ anuncios_e24: [anuncio("a1a1", { estado: "borrador", texto_preparado })], propiedades: [casa("p-a1a1", { fotos })] });
    const t = (await texto("a1a1"))!;
    expect(t.enlace).toBe("https://wa.me/50660000000?text=Hola%2C%20me%20interesa%20la%20propiedad%20del%20anuncio%20ref.%20REFA1A1");
    expect(t.es).toEqual({ titulo: "Casa en Escazú", descripcion: `Amplia y clara.\n\nEscríbeme por WhatsApp: ${t.enlace}` });
    expect(t.en?.descripcion).toBe(`Bright.\n\nMessage me on WhatsApp: ${t.enlace}`);
    expect(t.fotos).toEqual([{ numero: 2, muestra: "la fachada", url: "https://x/fachada.jpg" }, { numero: 9, muestra: "una que ya no está", url: null }]);
    expect(t.sugerencias).toEqual(["Agrega la cuota"]);
    expect(t.falta).toEqual([]);
    expect(base.sinCorredor).toEqual([]);
  });

  it("sin el número de la asistente no hay enlace, y lo dice en lo que falta", async () => {
    const { texto } = armar({ anuncios_e24: [anuncio("a1a1", { estado: "borrador", texto_preparado })], propiedades: [casa("p-a1a1", { fotos })] });
    const t = (await texto("a1a1", null))!;
    expect(t).toMatchObject({ enlace: null, es: { descripcion: "Amplia y clara." } });
    expect(t.falta.map((x) => x.clave)).toEqual(["whatsapp"]);
  });

  it("de uno ya publicado no falta nada; sin preparar, no hay texto; uno ajeno o un id raro, nada", async () => {
    const { base, texto } = armar({ anuncios_e24: [anuncio("a1a1", { texto_preparado: null }), anuncio("b1b1", { estado: "borrador", propiedad_id: null }), anuncio("ajeno", { corredor_id: "otro" })] });
    expect(await texto("a1a1")).toMatchObject({ es: null, en: null, fotos: [], sugerencias: [], falta: [] });
    expect((await texto("b1b1"))!.falta.map((x) => x.clave)).toEqual(["casa"]);
    expect(await texto("ajeno")).toBeNull();
    base.falla["select anuncios_e24"] = { code: "22P02", message: "invalid input syntax for type uuid" };
    expect(await texto("no-es-un-id")).toBeNull();
    base.falla["select anuncios_e24"] = { code: "57014", message: "timeout" };
    await expect(texto("a1a1")).rejects.toThrow();
  });
});
