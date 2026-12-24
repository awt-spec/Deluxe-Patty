import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatosPdfInforme } from "@/lib/fichas/informe-dueno";
import { hace } from "../casas-base";
import { AHORA, ANA, CASA, casasDePrueba, MARCO, type BaseCasas } from "./base-casas";
import { ID, estado } from "./entorno";

// Preparar el informe para el dueño, armar su PDF y el mensaje para su WhatsApp. Lo que llega del navegador es solo lo que ella eligió o escribió: las cifras se
// vuelven a sacar de la base y el texto se vuelve a limpiar. No guarda ni manda nada.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const dibujo = vi.hoisted(() => ({
  pdf: vi.fn(async (_datos: unknown) => Buffer.from("%PDF-de-prueba")),
  foto: vi.fn(async (_url: string) => ({ ok: true, src: "data:image/jpeg;base64,AAAA" }) as { ok: true; src: string } | { ok: false; motivo: string; error: string }),
}));
vi.mock("@/lib/fichas/informe-dueno", () => ({ pdfInforme: dibujo.pdf }));
vi.mock("@/lib/redes/foto-imagen", () => ({ fotoParaDibujar: dibujo.foto, logoParaDibujar: async () => null }));

const { prepararInforme, pdfDelInforme, textoDelInforme } = await import("@/app/panel/propiedades/informe-acciones");

const BUCKET = "https://base.ejemplo.test/storage/v1/object/public/fotos";
const nota = (contacto_id: string, texto: string, tipo = "nota") => ({ id: `n-${contacto_id}-${texto.length}`, corredor_id: ID.deluxe, contacto_id, tipo, texto, created_at: hace(6) });
const NADA = { comentarios: [], hecho: [], sigue: [], comparacion: true };

let db: BaseCasas;
function base(fotos: { url: string; orden?: number; mejorada_url?: string }[] = []) {
  db = casasDePrueba({
    tablas: {
      actividades: [nota(ANA, "Fue a ver la casa Casa en Escazú", "visita"), nota(ANA, "Cómo fue la visita: a Ana le encantó, dice que con $450.000 se la deja")],
      leads_duenos: [{ id: "80000000-0000-4000-8000-000000000001", corredor_id: ID.deluxe, propiedad_id: CASA, nombre_anunciante: "Carlos Rojas", telefono: "+50688887777", notas: "Pide llamar en la tarde", url: "https://www.encuentra24.com/1", estado_contacto: "firmo", created_at: hace(90) }],
    },
  });
  db.de("propiedades", CASA)!.fotos = fotos;
}
beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "de-prueba");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://base.ejemplo.test");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  vi.clearAllMocks();
  base();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
const pdf = () => dibujo.pdf.mock.calls.at(-1)![0] as DatosPdfInforme;
const QUITE = "Quité un nombre, un teléfono o una cifra que podía decir quién es un comprador.";
const LISTO = { ok: true, datos: Buffer.from("%PDF-de-prueba").toString("base64"), nombre: "Cómo va Casa en Escazú.pdf" };

describe("preparar el informe", () => {
  it("trae lo que se puede contar y a quién", async () => {
    const r = await prepararInforme(CASA);
    if (!r.ok) throw new Error(r.error);
    expect(r.informe.periodo).toBe("Del 24 de noviembre al 23 de diciembre de 2026");
    expect(r.informe.cifras.find((c) => c.id === "visitas")).toMatchObject({ valor: "1" });
    expect(r.dueno).toEqual({ nombre: "Carlos Rojas", telefono: "+50688887777" });
    // Habla de dinero: se lo enseña a ella con el motivo.
    expect(r.informe.comentarios).toMatchObject([{ texto: "A quien la vio le encantó, dice que con cierta cifra se la deja", revisar: "Habla de dinero." }]);
    expect(JSON.stringify(r)).not.toMatch(/Marco|Ana|Luis|Sol[ií]s|Mora|470|450\.000|888800|tarde/);
  });

  it("de otro periodo, y con uno que no existe, los últimos 30 días", async () => {
    const pasado = await prepararInforme(CASA, "mes_pasado");
    expect(pasado).toMatchObject({ ok: true, informe: { periodo: "Del 1 al 30 de noviembre de 2026" } });
    expect(await prepararInforme(CASA, "siempre")).toMatchObject({ ok: true, informe: { periodo: "Del 24 de noviembre al 23 de diciembre de 2026" } });
  });

  it("de una casa sin dueño anotado no se inventa a quién", async () => {
    db.tablas.leads_duenos = [];
    expect(await prepararInforme(CASA)).toMatchObject({ ok: true, dueno: null });
    expect(await textoDelInforme({ id: CASA, periodo: "30", ...NADA })).toMatchObject({ ok: true, texto: expect.stringMatching(/^Hola\. Le cuento/) });
  });

  it("si la base no contesta, lo dice", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    db.falla["select propiedades"] = { code: "57014" };
    expect(await prepararInforme(CASA)).toEqual({ ok: false, error: "No pude preparar el informe. Vuelve a intentarlo." });
    expect(registro.mock.calls.flat().join(" ")).toMatch(/error_informe_dueno/);
  });
});

describe("el PDF", () => {
  it("lleva lo que ella dejó, con las cifras de la base y sin compradores", async () => {
    const pedido = { id: CASA, periodo: "30", comentarios: ["A Ana Mora le gustó, ofrece $450.000", "Le gustó la cocina"], hecho: ["La mandamos a Marco"], sigue: ["Le propongo bajarla a $480.000"], comparacion: true, informe: { cifras: [{ id: "visitas", valor: "99" }] } };
    const r = await pdfDelInforme(pedido);
    expect(r).toEqual({ ...LISTO, aviso: QUITE });
    expect(pdf().elegido).toEqual({ comentarios: ["A quien la vio le gustó, ofrece cierta cifra", "Le gustó la cocina"], hecho: ["La mandamos a quien la vio"], sigue: ["Le propongo bajarla a $480.000"], comparacion: true });
    expect(pdf().informe.cifras.find((c) => c.id === "visitas")).toMatchObject({ valor: "1" });
    expect(pdf()).toMatchObject({ corredor: estado.sesion!.corredor.nombre, dueno: "Carlos Rojas", fecha: "miércoles 23 de diciembre de 2026", foto: null });
    expect(await pdfDelInforme({ id: CASA, periodo: "30", ...NADA })).toEqual(LISTO);
  });

  it("la portada es la primera foto propia, mejorada si la tiene; una de otra parte ni se pide", async () => {
    const mia = `${BUCKET}/${ID.deluxe}/${CASA}/a.jpg`;
    base([{ url: "http://169.254.169.254/latest", orden: 0 }, { url: `${BUCKET}/${ID.otro}/x/b.jpg`, orden: 1 }, { url: mia, orden: 2, mejorada_url: `${BUCKET}/${ID.deluxe}/${CASA}/a-mejorada.jpg` }]);
    expect(await pdfDelInforme({ id: CASA, periodo: "30", ...NADA })).toEqual(LISTO);
    expect(dibujo.foto.mock.calls.map((c) => c[0])).toEqual([`${BUCKET}/${ID.deluxe}/${CASA}/a-mejorada.jpg`]);
    expect(pdf().foto).toBe("data:image/jpeg;base64,AAAA");

    vi.spyOn(console, "error").mockImplementation(() => {});
    dibujo.foto.mockResolvedValueOnce({ ok: false, motivo: "no_se_pudo_bajar", error: "estado 404" });
    expect(await pdfDelInforme({ id: CASA, periodo: "30", ...NADA })).toEqual({ ...LISTO, aviso: "Salió sin la foto: no se pudo bajar." });
  });

  it("más de seis en un minuto se frenan", async () => {
    for (let i = 0; i < 6; i++) expect(await pdfDelInforme({ id: CASA, periodo: "30", ...NADA })).toMatchObject({ ok: true });
    expect(await pdfDelInforme({ id: CASA, periodo: "30", ...NADA })).toEqual({ ok: false, error: "Muchos informes seguidos. Espera un minuto." });
    expect(dibujo.pdf).toHaveBeenCalledTimes(6);
  });

  it("si no se puede armar, lo dice sin contar por qué", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    dibujo.pdf.mockRejectedValueOnce(new Error("Ana Mora +50688880011"));
    expect(await pdfDelInforme({ id: CASA, periodo: "30", ...NADA })).toEqual({ ok: false, error: "No pude armar el PDF. Vuelve a intentarlo." });
    expect(registro.mock.calls.flat().join(" ")).not.toMatch(/Ana|0011/);
  });
});

describe("el mensaje para su WhatsApp", () => {
  it("dice lo que ella dejó, con las cifras de la base", async () => {
    const r = await textoDelInforme({ id: CASA, periodo: "30", comentarios: ["Le gustó la cocina"], hecho: ["Le tomamos fotos nuevas"], sigue: ["Le propongo bajarla a $480.000"], comparacion: false });
    if (!r.ok) throw new Error(r.error);
    expect(r).not.toHaveProperty("aviso");
    expect(r.texto).toMatch(/^Hola, Carlos\. Le cuento cómo va \*Casa en Escazú\*\./);
    for (const parte of ["Del 24 de noviembre al 23 de diciembre de 2026", "• 1 visita hecha", "• Le gustó la cocina", "• Le tomamos fotos nuevas", "• Le propongo bajarla a $480.000"]) expect(r.texto, parte).toContain(parte);
  });

  it("sin nombres, teléfonos ni ofertas aunque ella los haya escrito, y se lo dice", async () => {
    const r = await textoDelInforme({ id: CASA, periodo: "30", comentarios: ["A Ana Mora (8888-0011) le gustó, ofrece $450.000"], hecho: ["La mandamos a Marco"], sigue: [], comparacion: false });
    if (!r.ok) throw new Error(r.error);
    expect(r.aviso).toBe(QUITE);
    expect(r.texto).toMatch(/• A quien la vio .*le gustó, ofrece cierta cifra/);
    expect(r.texto).not.toMatch(/Ana|Mora|Marco|8888|0011|450/);
  });

  it("si la base no contesta, lo dice sin contar por qué", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    db.falla["select propiedades"] = { code: "57014" };
    expect(await textoDelInforme({ id: CASA, periodo: "30", ...NADA })).toEqual({ ok: false, error: "No pude armar el mensaje. Vuelve a intentarlo." });
    expect(registro.mock.calls.flat().join(" ")).toMatch(/error_informe_dueno/);
  });
});

it("con la casa de otro corredor, o algo que no es una casa, no hace nada", async () => {
  const antes = db.foto();
  for (const id of [ID.casaAjena, "", "no-es-un-id", MARCO, null as unknown as string]) {
    expect(await prepararInforme(id)).toEqual({ ok: false, error: "No encontré esa casa. Vuelve a Mis casas y ábrela otra vez." });
    expect(await pdfDelInforme({ id, periodo: "30", ...NADA })).toEqual({ ok: false, error: "No encontré esa casa. Vuelve a Mis casas y ábrela otra vez." });
    expect(await textoDelInforme({ id, periodo: "30", ...NADA })).toEqual({ ok: false, error: "No encontré esa casa. Vuelve a Mis casas y ábrela otra vez." });
  }
  expect(await pdfDelInforme(null as never)).toMatchObject({ ok: false });
  expect(await textoDelInforme(null as never)).toMatchObject({ ok: false });
  expect(dibujo.pdf).not.toHaveBeenCalled();
  expect(dibujo.foto).not.toHaveBeenCalled();
  expect(db.foto()).toBe(antes);
});
