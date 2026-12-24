import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claveMarca } from "../lib/crm/casas-marcas";
import { clavePropuesta } from "../lib/crm/propuestas";
import type { Corredor, Foto } from "../lib/datos/tipos";
import { baseFalsa, type BaseFalsa } from "./base-falsa";
import { AHORA, dia, hace } from "./casas-base";

// La lectura de las casas: qué se le pide a la base, con qué corredor, y qué pasa cuando algo no contesta. Las cuentas están probadas
// en casas-cartera, casas-reglas y casas-detalle; aquí solo importa que lleguen los datos.

const admin = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("../lib/supabase/admin", () => ({
  createAdminClient: () => {
    if (!admin.db) throw new Error("Faltan las variables");
    return admin.db;
  },
}));
const { casasDe, casaCompleta } = await import("../lib/panel/casas-datos");

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [MIO, OTRO] = [uuid(1), uuid(2)];
const [CASA, CASA2, AJENA] = [uuid(11), uuid(12), uuid(13)];
const [ANA, LUIS, EVA] = [uuid(21), uuid(22), uuid(23)];
const corredor = { id: MIO, slug: "deluxe", activo: true, zona_horaria: "America/Costa_Rica", comision_pct: 5 } as unknown as Corredor;
const BUCKET = "https://base.ejemplo.test";
const foto = (n: number, x: Partial<Foto> = {}): Foto => ({ url: `${BUCKET}/storage/v1/object/public/fotos/${MIO}/${n}.jpg`, orden: n, ...x });

type Fila = Record<string, unknown>;
const propiedad = (id: string, x: Fila = {}): Fila => ({
  id,
  corredor_id: MIO,
  codigo: "P-001",
  titulo: "Casa en Escazú",
  tipo: "casa",
  operacion: "venta",
  estado: "activa",
  provincia: "San José",
  canton: "Escazú",
  distrito: "San Rafael",
  zona: "Escazú",
  precio: 500_000,
  moneda: "USD",
  habitaciones: 3,
  banos: 2.5,
  m2_construccion: 250,
  m2_terreno: 400,
  descripcion: "Casa amplia con jardín, terraza techada, cocina equipada y dos parqueos bajo techo, cerca de todo.",
  amenidades: ["Piscina"],
  url_e24: null,
  created_at: hace(100),
  updated_at: hace(1),
  fotos: [foto(2), foto(1, { mejorada_url: `${BUCKET}/storage/v1/object/public/fotos/${MIO}/1-m.jpg` }), { url: "https://otro.ejemplo.test/x.jpg", orden: 3 }],
  ...x,
});
const contacto = (id: string, nombre: string, x: Fila = {}): Fila => ({
  id,
  corredor_id: MIO,
  nombre,
  telefono: `+5068888${id.slice(-4)}`,
  etapa: "interesado",
  etapa_at: hace(20),
  created_at: hace(40),
  updated_at: hace(1),
  busca: {},
  origen: "whatsapp",
  es_corredor: false,
  anuncio_id: null,
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: hace(1),
  oferta_monto: null,
  oferta_moneda: "USD",
  propiedad_interes_id: null,
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...x,
});
let numero = 100;
const actividad = (contacto_id: string, tipo: string, texto: string, created_at: string, x: Fila = {}): Fila => ({ id: uuid(numero++), corredor_id: MIO, contacto_id, tipo, texto, created_at, autor: "corredor", ...x });

function tablas(): Record<string, Fila[]> {
  return {
    propiedades: [propiedad(CASA), propiedad(CASA2, { codigo: "P-002", titulo: "Casa en Belén", zona: "Belén", estado: "inactiva" }), propiedad(AJENA, { corredor_id: OTRO, codigo: "X-009", titulo: "Casa ajena" })],
    contactos: [
      contacto(ANA, "Ana Mora", { propiedad_interes_id: CASA, oferta_monto: 460_000, etapa: "negociando", anuncio_id: uuid(31) }),
      contacto(LUIS, "Luis Solano", { busca: { operacion: "venta", zonas: ["Escazú"] } }),
      contacto(EVA, "Eva Ajena", { corredor_id: OTRO, propiedad_interes_id: AJENA, busca: { operacion: "venta", zonas: ["Escazú"] } }),
    ],
    citas: [{ id: uuid(41), corredor_id: MIO, contacto_id: ANA, propiedad_id: CASA, inicio: hace(5), fin: hace(5, -1), estado: "realizada" }],
    conversaciones: [],
    mensajes: [],
    anuncios_e24: [{ id: uuid(31), corredor_id: MIO, propiedad_id: CASA, estado: "activo", url: "https://www.encuentra24.com/costa-rica-es/1", referencia: "REF-1", publicado_en: dia(20), vence_en: dia(-10), created_at: hace(20) }],
    leads_duenos: [{ id: uuid(51), corredor_id: MIO, propiedad_id: CASA, nombre_anunciante: "Dueña Uno", telefono: "+50688887777", notas: null, url: "https://www.encuentra24.com/costa-rica-es/9", descripcion: null, estado_contacto: "publicada", created_at: hace(120) }],
    actividades: [
      actividad(ANA, "oferta", "Oferta de $460.000,00 por Casa en Escazú", hace(2)),
      actividad(ANA, "nota", "Reservó Casa en Escazú (P-001)", hace(1)),
      actividad(ANA, "nota", "Le gustó la terraza", hace(4)),
      actividad(LUIS, "mensaje", "Le propuse Casa en Escazú (P-001)", hace(3)),
      actividad(LUIS, "nota", "Tiene dos perros", hace(3)),
    ],
    alertas: [],
  };
}

/** La base falsa no trae `range` ni anota los `or`: aquí se completan. */
function conRango(base: BaseFalsa): SupabaseClient {
  return {
    from: (t: string) => {
      const q = base.supabase.from(t) as unknown as { limit: (n: number) => PromiseLike<{ data: Fila[] | null }>; or: (texto: string) => unknown; range: unknown };
      const consulta = base.consultas.at(-1)!;
      const or = q.or;
      q.or = (texto) => (consulta.filtros.push(texto), or(texto));
      q.range = (desde: number, hasta: number) => {
        const filas = q.limit(hasta + 1);
        return { then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => filas.then((r) => ok({ ...r, data: r.data?.slice(desde, hasta + 1) ?? null }), mal) };
      };
      return q;
    },
  } as unknown as SupabaseClient;
}
function montar(t = tablas(), { errorEn = [] as string[], sinMarcas = false } = {}) {
  const sesion = baseFalsa(t, { sesion: MIO, errorEn });
  const backend = baseFalsa(t, { errorEn: sinMarcas ? ["alertas"] : [] });
  admin.db = conRango(backend);
  return { sesion, backend, supabase: conRango(sesion) };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", BUCKET);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("casasDe", () => {
  it("trae las casas del corredor con sus clientes, visitas, anuncio, dueño y ofertas, y nada de otro", async () => {
    const { supabase } = montar();
    const { casas, totales } = await casasDe(supabase, corredor, AHORA);
    expect(casas.map((c) => c.codigo).sort()).toEqual(["P-001", "P-002"]);
    const c = casas.find((x) => x.id === CASA)!;
    expect(c).toMatchObject({ fotos: 2, mejoradas: 1, portada: `${BUCKET}/storage/v1/object/public/fotos/${MIO}/1-m.jpg` });
    expect(c.interesados.map((i) => i.nombre)).toEqual(["Ana Mora"]);
    expect(c.ofertas[0]).toMatchObject({ monto: 460_000, desde: hace(2) });
    expect(c.visitas.hechas).toBe(1);
    expect(c.anuncio.situacion).toBe("publicado");
    expect(c.contactos.total).toBe(1);
    expect(c.dueno?.nombre).toBe("Dueña Uno");
    expect(totales).toMatchObject({ total: 2, activas: 1, pausadas: 1 });
  });
  it("cada consulta lleva su corredor, también las del backend", async () => {
    const { supabase, sesion, backend } = montar();
    await casasDe(supabase, corredor, AHORA);
    for (const c of sesion.consultas) expect(c.filtros, c.tabla).toContain(`corredor_id eq ${MIO}`);
    expect(backend.consultas.map((c) => c.tabla)).toEqual(expect.arrayContaining(["alertas"]));
    for (const c of backend.consultas) expect(c.filtros.join(" "), c.tabla).toContain(MIO);
    expect([...sesion.escrituras(), ...backend.escrituras()]).toEqual([]);
  });
  it("con las marcas sabe a quién ya se la propuso y por qué se pausó", async () => {
    const t = tablas();
    t.alertas = [
      { clave: clavePropuesta("enviada", MIO, LUIS, CASA), enviada_at: hace(3) },
      { clave: claveMarca(MIO, CASA2, "pausa.arreglos"), enviada_at: hace(6) },
      { clave: claveMarca(OTRO, AJENA, "pausa.dueno"), enviada_at: hace(6) },
    ];
    const { supabase } = montar(t);
    const { casas } = await casasDe(supabase, corredor, AHORA);
    expect(casas.find((c) => c.id === CASA)!.sirve).toEqual({ total: 1, sinProponer: 0 });
    expect(casas.find((c) => c.id === CASA2)!.pausa).toMatchObject({ motivo: "Está en arreglos" });
  });
  it("sin poder leer las marcas, las casas salen igual y no se inventa a quién falta proponerla", async () => {
    const { supabase } = montar(tablas(), { sinMarcas: true });
    const { casas } = await casasDe(supabase, corredor, AHORA);
    expect(casas.find((c) => c.id === CASA)!.sirve).toEqual({ total: 1, sinProponer: null });
    admin.db = null;
    expect((await casasDe(supabase, corredor, AHORA)).casas).toHaveLength(2);
    // Lo que queda en el registro dice qué falló, nunca de quién.
    const registros = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(registros).toContain("error_casas_marcas");
    expect(registros).not.toMatch(/Ana|Luis|8888/);
  });
  it("si la base no contesta, lo dice en vez de mostrar una cartera vacía", async () => {
    for (const tabla of ["propiedades", "contactos", "anuncios_e24", "leads_duenos", "actividades"]) {
      const { supabase } = montar(tablas(), { errorEn: [tabla] });
      await expect(casasDe(supabase, corredor, AHORA), tabla).rejects.toBeTruthy();
    }
  });
  it("con más de mil ofertas pide la tanda que sigue, en vez de quedarse con las primeras", async () => {
    const t = tablas();
    t.actividades = Array.from({ length: 1_050 }, (_, i) => actividad(LUIS, "oferta", "Oferta de $1.000,00 por Otra casa", hace(1, i / 100)));
    const { supabase, sesion } = montar(t);
    await casasDe(supabase, corredor, AHORA);
    expect(sesion.consultas.filter((c) => c.tabla === "actividades")).toHaveLength(2);
  });
  it("en la demo cuentan las fotos de ejemplo; en una cuenta de verdad, solo las suyas", async () => {
    const t = tablas();
    t.propiedades![0]!.fotos = [{ url: "https://images.unsplash.com/a.jpg", orden: 1 }];
    const { supabase } = montar(t);
    expect((await casasDe(supabase, corredor, AHORA)).casas.find((c) => c.id === CASA)).toMatchObject({ fotos: 0, portada: null });
    expect((await casasDe(supabase, { ...corredor, activo: false }, AHORA)).casas.find((c) => c.id === CASA)).toMatchObject({ fotos: 1, portada: "https://images.unsplash.com/a.jpg" });
  });
});

describe("casaCompleta", () => {
  it("trae la ficha, el dueño y lo que dijo cada quien después de la visita", async () => {
    const { supabase } = montar();
    const d = (await casaCompleta(supabase, corredor, CASA, AHORA))!;
    expect(d.ficha).toMatchObject({ codigo: "P-001", distrito: "San Rafael", amenidades: ["Piscina"] });
    expect(d.ficha.fotos.map((f) => f.orden)).toEqual([1, 2, 3]);
    expect(d.dueno?.texto).toContain("Dueña Uno");
    expect(d.casa.id).toBe(CASA);
    expect(d.interesados.map((i) => i.nombre)).toEqual(["Ana Mora"]);
    expect(d.visitas[0]!.dijeron.map((x) => x.texto)).toEqual(["Le gustó la terraza"]);
    expect(d.llegaron.map((l) => l.nombre)).toEqual(["Ana Mora"]);
    expect(d.sirve).toEqual([expect.objectContaining({ id: LUIS, propuesta: hace(3) })]);
  });
  it("un renglón que sale en las dos lecturas cuenta una vez", async () => {
    const { supabase } = montar();
    const d = (await casaCompleta(supabase, corredor, CASA, AHORA))!;
    expect(d.movimientos.filter((m) => m.que === "reserva")).toHaveLength(1);
    expect(d.movimientos.filter((m) => m.que === "oferta")).toHaveLength(1);
  });
  it("la casa de otro corredor, una que no existe o un código cualquiera no son de nadie", async () => {
    const { supabase, sesion } = montar();
    expect(await casaCompleta(supabase, corredor, AJENA, AHORA)).toBeNull();
    expect(await casaCompleta(supabase, corredor, uuid(99), AHORA)).toBeNull();
    const antes = sesion.consultas.length;
    expect(await casaCompleta(supabase, corredor, "../otra", AHORA)).toBeNull();
    expect(sesion.consultas.length).toBe(antes);
  });
  it("todas sus consultas llevan el corredor", async () => {
    const { supabase, sesion } = montar();
    await casaCompleta(supabase, corredor, CASA, AHORA);
    for (const c of sesion.consultas) expect(c.filtros, c.tabla).toContain(`corredor_id eq ${MIO}`);
  });
});
