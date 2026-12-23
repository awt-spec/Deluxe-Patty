import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clavePropuesta } from "@/lib/crm/propuestas";
import type { AccionPendiente, Foto } from "@/lib/datos/tipos";
import type { Resultado } from "@/lib/panel/resultado";
import { MOTIVO_FOTOS_DEL_SITIO } from "@/lib/sitio/casa-del-sitio";
import { baseFalsa } from "../base-falsa";
import { AHORA, MIO, OTRO, casa, conChat, corredor, hace, id, msj, propuesta, renglon, tablas, type Tablas } from "../filas-chat";
import { estado, formulario } from "./entorno";

// Lo que se hace desde la ficha de la casa: el orden de las fotos, quitarlas y reponerlas, y mandarle a un cliente la ficha o el enlace.
// La sesión solo ve lo suyo y no escribe; el backend lo ve todo. De mentira, solo WhatsApp, el sitio web y el PDF.

const { envios, refrescar, sitio, pdf, enlaceDelSitio } = vi.hoisted(() => ({
  envios: { texto: vi.fn(), imagen: vi.fn(), documento: vi.fn() },
  refrescar: vi.fn(),
  sitio: { dice: null as string | null },
  pdf: vi.fn(),
  enlaceDelSitio: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: refrescar }));
vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/sitio/estado-portal", () => ({ estadoEnElSitio: async () => sitio.dice }));
vi.mock("@/lib/sitio/modo-corredor", () => ({ enlaceModoCorredorDeCasa: enlaceDelSitio }));
vi.mock("@/lib/fichas/comando", () => ({ fichaDePropiedad: pdf }));
vi.mock("@/lib/asistente/dependencias", async () => {
  const { crearRepositorioSupabase } = await import("@/lib/datos/repositorio");
  const { estado: e } = await import("./entorno");
  return { dependenciasPara: () => ({ repo: crearRepositorioSupabase(e.admin as never), whatsapp: envios, ahora: () => new Date() }) };
});

const { ordenarFotosCasa, quitarFotosCasa, reponerFotosCasa, quitarIlustrativa, reponerIlustrativa, mandarFichaOEnlace } = await import("@/app/panel/propiedades/[id]/acciones");
const paraMandar = await import("@/app/panel/propiedades/[id]/para-mandar/route");
const enlaces = await import("@/app/panel/propiedades/[id]/enlaces/route");

const CASA = id(5, 1);
const AJENA = id(5, 9);
const LAURA = id(2, 1);
const ENVIO = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";
const TEXTO = "Hola Laura, aquí la puedes ver: https://www.encuentra24.com/x";
const foto = (n: number, x: Partial<Foto> = {}): Foto => ({ url: `https://fotos.ejemplo/${n}.jpg`, orden: n, ...x });
const url = (n: number) => foto(n).url;
const SALA = { url: "https://fotos.ejemplo/2-amueblada.jpg", tipo: "amueblada", creada_en: hace(60) };
const FOTOS = [foto(1), foto(2, { mejorada_url: "https://fotos.ejemplo/2-mejorada.jpg", variantes: [SALA] as never }), foto(3)];

let t: Tablas;
let registro: ReturnType<typeof vi.spyOn>;
/** Las de la base de mentira, no una copia: lo que se le agregue queda guardado. */
function fotos(casaId = CASA) {
  const suya = t.propiedades.find((p) => p.id === casaId);
  if (!suya) throw new Error("No está esa casa");
  return suya.fotos as Foto[];
}
const orden = (casaId = CASA) => [...fotos(casaId)].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)).map((f) => Number(/(\d+)\.jpg$/.exec(f.url)![1]));
const historia = () => t.actividades.map((a) => a.texto);
const mandados = () => Object.values(envios).flatMap((f) => f.mock.calls).length;
async function sale(r: Promise<Resultado>) {
  const dado = await r;
  if (!dado.ok) throw new Error(`No salió: ${dado.error}`);
  return dado;
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "de-prueba");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  registro = vi.spyOn(console, "error").mockImplementation(() => {});
  for (const f of Object.values(envios)) f.mockReset().mockResolvedValue("wamid-1");
  pdf.mockReset().mockResolvedValue({ tipo: "pdf", url: "https://fichas.ejemplo/c-1.pdf", nombreArchivo: "Casa 1.pdf" });
  enlaceDelSitio.mockReset().mockResolvedValue("https://misitio.ejemplo/share/casa-1");
  refrescar.mockReset();
  sitio.dice = null;
  t = tablas();
  t.propiedades.push(casa(1, { fotos: structuredClone(FOTOS) }), casa(2, { estado: "inactiva" }), casa(9, { corredor_id: OTRO, fotos: structuredClone(FOTOS) }));
  conChat(t, 1, [msj(30)], { cliente: { nombre: "Laura Mora", telefono: "+50688000001", busca: { zonas: ["Escazú"] } } });
  conChat(t, 2, [msj(60 * 30)], { cliente: { nombre: "Diego Rojas" } });
  conChat(t, 9, [msj(30)], { chat: { corredor_id: OTRO }, cliente: { nombre: "Ajeno Solís" } });
  estado.admin = baseFalsa(t).supabase as never;
  estado.sesion = { supabase: baseFalsa(t, { sesion: MIO }).supabase as never, corredor: corredor({ nombre_contacto: "Patricia Vargas" }) as never, usuario: { id: id(1, 7), email: "patricia@ejemplo.com" } };
});
afterEach(() => {
  registro.mockRestore();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("con una casa de otro corredor no pasa nada", () => {
  it.each([
    ["ordenar", ordenarFotosCasa, { id: AJENA, orden: JSON.stringify([url(3), url(1)]) }],
    ["quitar", quitarFotosCasa, { id: AJENA, urls: JSON.stringify([url(1)]) }],
    ["reponer", reponerFotosCasa, { id: AJENA, sello: "x.y" }],
    ["quitar una ilustrativa", quitarIlustrativa, { id: AJENA, url: url(2), variante: SALA.url }],
    ["reponer una ilustrativa", reponerIlustrativa, { id: AJENA, sello: "x.y" }],
    ["mandarla", mandarFichaOEnlace, { casa: AJENA, contacto: LAURA, forma: "ficha", envio: ENVIO }],
    ["un código que no es", quitarFotosCasa, { id: "1 or 1=1", urls: JSON.stringify([url(1)]) }],
  ] as const)("%s", async (_, accion, campos) => {
    const antes = JSON.stringify(t);
    expect(await accion(formulario(campos))).toMatchObject({ ok: false, error: "No encontré esa casa." });
    expect(JSON.stringify(t)).toBe(antes);
    expect(mandados()).toBe(0);
    expect(pdf).not.toHaveBeenCalled();
  });
});

describe("el orden de las fotos", () => {
  const ordenar = (urls: string[], casaId = CASA) => ordenarFotosCasa(formulario({ id: casaId, orden: JSON.stringify(urls) }));

  it("guarda el orden, avisa si cambió la principal y se deshace con lo mismo", async () => {
    const r = await sale(ordenar([url(3), url(1), url(2)]));
    expect(r.aviso).toBe("Listo, cambió la foto principal.");
    expect(orden()).toEqual([3, 1, 2]);
    // La mejorada y las ilustrativas viajan con su foto.
    expect(fotos().find((f) => f.url === url(2))).toMatchObject({ mejorada_url: FOTOS[1].mejorada_url, variantes: [SALA] });
    expect(await sale(ordenarFotosCasa(formulario(r.deshacer ?? {})))).toEqual({ ok: true, aviso: "Listo, quedaron como estaban." });
    expect(orden()).toEqual([1, 2, 3]);
  });
  it("una foto que llegó mientras tanto no se pierde", async () => {
    fotos().push(foto(4));
    await sale(ordenar([url(2), url(1), url(3)]));
    expect(orden()).toEqual([2, 1, 3, 4]);
  });
  it("sin cambios no escribe, y con direcciones ajenas no hace nada", async () => {
    await sale(ordenar([url(1), url(2), url(3)]));
    expect(refrescar).not.toHaveBeenCalled();
    expect(await ordenar(["https://otra.ejemplo/1.jpg"])).toMatchObject({ ok: false });
    expect(await ordenarFotosCasa(formulario({ id: CASA, orden: "{roto" }))).toMatchObject({ ok: false });
    expect(orden()).toEqual([1, 2, 3]);
  });
});

describe("si el sitio web manda sobre la casa", () => {
  const delSitio = () => {
    const c = t.propiedades[0];
    c.codigo = "DP-AB12CD";
    c.fotos = [foto(1, { fuente: "https://sitio.ejemplo/1.jpg" } as never), foto(2, { fuente: "https://sitio.ejemplo/2.jpg" } as never), foto(3)];
    sitio.dice = "disponible";
  };
  it("las suyas no se mueven ni se quitan, y se dice por qué", async () => {
    delSitio();
    expect(await ordenarFotosCasa(formulario({ id: CASA, orden: JSON.stringify([url(2), url(1), url(3)]) }))).toMatchObject({ ok: false, error: MOTIVO_FOTOS_DEL_SITIO });
    expect(await quitarFotosCasa(formulario({ id: CASA, urls: JSON.stringify([url(1)]) }))).toMatchObject({ ok: false, error: MOTIVO_FOTOS_DEL_SITIO });
    expect(orden()).toEqual([1, 2, 3]);
  });
  it("las que se agregaron aquí, sí", async () => {
    delSitio();
    await sale(quitarFotosCasa(formulario({ id: CASA, urls: JSON.stringify([url(3)]) })));
    expect(orden()).toEqual([1, 2]);
  });
});

describe("quitar fotos", () => {
  const quitar = (...n: number[]) => quitarFotosCasa(formulario({ id: CASA, urls: JSON.stringify(n.map(url)) }));

  it("deshacer las devuelve enteras y en su lugar", async () => {
    const r = await sale(quitar(1, 2));
    expect(r.aviso).toBe("Quité 2 fotos.");
    expect(orden()).toEqual([3]);
    expect((await sale(reponerFotosCasa(formulario(r.deshacer ?? {})))).aviso).toBe("Listo, volvieron a su lugar.");
    expect(orden()).toEqual([1, 2, 3]);
    expect(fotos()[1]).toMatchObject({ mejorada_url: FOTOS[1].mejorada_url, variantes: [SALA] });
  });
  it("dos veces no falla ni cambia nada", async () => {
    await sale(quitar(1));
    expect(await sale(quitar(1))).toMatchObject({ aviso: "Esa foto ya no estaba." });
    expect(orden()).toEqual([2, 3]);
  });
  it("el sello de otra casa, cambiado o viejo no repone nada", async () => {
    t.propiedades.push(casa(3, { fotos: [foto(7)] }));
    const { deshacer } = await sale(quitar(1));
    expect(deshacer?.sello).toBeTruthy();
    for (const [casaId, sello] of [[id(5, 3), deshacer?.sello ?? ""], [CASA, `${deshacer?.sello}x`], [CASA, "x"]] as const)
      expect(await reponerFotosCasa(formulario({ id: casaId, sello }))).toMatchObject({ ok: false });
    vi.setSystemTime(new Date(AHORA.getTime() + 2 * 3_600_000));
    expect(await reponerFotosCasa(formulario(deshacer ?? {}))).toMatchObject({ ok: false, error: "Ya pasó mucho tiempo para deshacerlo." });
    expect([orden(), orden(id(5, 3))]).toEqual([[2, 3], [7]]);
  });
  it("una ilustrativa se quita y vuelve; la original y la mejorada no se tocan", async () => {
    const r = await sale(quitarIlustrativa(formulario({ id: CASA, url: url(2), variante: SALA.url })));
    expect(fotos()[1]).toMatchObject({ url: url(2), mejorada_url: FOTOS[1].mejorada_url });
    expect(fotos()[1].variantes ?? []).toEqual([]);
    await sale(reponerIlustrativa(formulario(r.deshacer ?? {})));
    expect(fotos()).toEqual(FOTOS);
    expect(await sale(quitarIlustrativa(formulario({ id: CASA, url: url(1), variante: SALA.url })))).toMatchObject({ aviso: "Esa imagen ya no estaba." });
  });
});

describe("mandarle la ficha o el enlace a un cliente", () => {
  const mandar = (x: Record<string, string> = {}) => mandarFichaOEnlace(formulario({ casa: CASA, contacto: LAURA, forma: "enlace", texto: TEXTO, envio: ENVIO, ...x }));
  const chat = () => t.conversaciones[0];

  it("el enlace sale como mensaje, queda en su Historia y no le quita el chat a la asistente", async () => {
    expect((await sale(mandar())).aviso).toMatch(/Laura/);
    expect(envios.texto.mock.calls.map((c) => [c[1], c[2]])).toEqual([["+50688000001", TEXTO]]);
    expect(historia()).toEqual(["Le propuse Casa 1 (C-1)"]);
    expect(t.alertas.map((a) => a.clave)).toContain(clavePropuesta("enviada", MIO, LAURA, CASA));
    expect(chat().control).toBe("asistente");
  });
  it("la ficha sale como documento, con su texto al pie", async () => {
    expect((await sale(mandar({ forma: "ficha", texto: "Te paso la ficha." }))).aviso).toMatch(/^Le mandé la ficha a Laura/);
    expect(envios.documento.mock.calls.map((c) => c.slice(1, 5))).toEqual([["+50688000001", "https://fichas.ejemplo/c-1.pdf", "Casa 1.pdf", "Te paso la ficha."]]);
    expect(envios.texto).not.toHaveBeenCalled();
    expect(historia()).toHaveLength(1);
  });
  it("el doble toque no se la manda dos veces", async () => {
    await sale(mandar());
    await sale(mandar());
    expect(mandados()).toBe(1);
    expect(historia()).toHaveLength(1);
  });
  it("si no salió, se puede volver a intentar con el mismo formulario", async () => {
    envios.texto.mockRejectedValueOnce(new Error("no"));
    expect(await mandar()).toMatchObject({ ok: false });
    expect(historia()).toEqual([]);
    await sale(mandar());
    expect(historia()).toHaveLength(1);
  });
  it.each([
    ["un cliente de otro corredor", { contacto: id(2, 9) }, /No encontré ese cliente/],
    ["una casa pausada", { casa: id(5, 2) }, /ya no está entre tus casas activas/],
    ["sin texto", { texto: "  " }, /./],
    ["quien hace más de 24 horas que no escribe", { contacto: id(2, 2) }, /hace más de un día/],
  ])("%s: no sale nada", async (_, x, error) => {
    const r = await mandar(x);
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(error) });
    expect(mandados()).toBe(0);
    expect(historia()).toEqual([]);
  });
  it("si la ficha no se pudo armar, dice por qué y no manda nada", async () => {
    pdf.mockResolvedValue({ tipo: "texto", texto: "A esta casa le falta el precio." });
    expect(await mandar({ forma: "ficha" })).toMatchObject({ ok: false, error: "A esta casa le falta el precio." });
    expect(mandados()).toBe(0);
  });
  it("con una visita sin aprobar pregunta antes, y con el sí la manda", async () => {
    const visita: AccionPendiente = { tipo: "crear_cita", inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z", propiedad_id: CASA, reemplaza_cita_id: null };
    t.mensajes.push({ ...propuesta(5, { accion: visita }), corredor_id: MIO, conversacion_id: id(3, 1) });
    expect(await mandar()).toMatchObject({ ok: false, seguir: "Mandar la casa" });
    expect(mandados()).toBe(0);
    await sale(mandar({ seguro: "si" }));
    expect(mandados()).toBe(1);
  });
});

const de = (casaId: string) => ({ params: Promise.resolve({ id: casaId }) });
const pedir = (consulta = "") => new Request(`http://localhost/panel/propiedades/x/enlaces${consulta}`);

describe("a quién mandársela", () => {
  it("solo sus clientes, con su mensaje y si WhatsApp deja escribirles", async () => {
    const r = await paraMandar.GET(pedir(), de(CASA));
    const { fotos: n, clientes } = await r.json();
    expect(n).toBe(3);
    expect(clientes.map((c: { nombre: string }) => c.nombre).sort()).toEqual(["Diego Rojas", "Laura Mora"]);
    const [laura, diego] = ["Laura Mora", "Diego Rojas"].map((x) => clientes.find((c: { nombre: string }) => c.nombre === x));
    expect(laura).toMatchObject({ leSirve: true, ya: null, ventana: { abierta: true }, mensaje: expect.stringMatching(/Laura/) });
    expect(diego.ventana.abierta).toBe(false);
    expect(r.headers.get("cache-control")).toMatch(/no-store/);
  });
  it.each([AJENA, id(5, 77), "no-es"])("%s: 404 y ningún nombre", async (casaId) => {
    const r = await paraMandar.GET(pedir(), de(casaId));
    expect(r.status).toBe(404);
    expect(await r.text()).not.toMatch(/Laura|Ajeno/);
  });

  it("a quien ya ofreció por ella no le dice que acaba de entrar, aunque hoy mire otra", async () => {
    t.actividades.push(
      renglon(1, { contacto_id: LAURA, tipo: "oferta", texto: "Oferta de $280.000,00 por Casa 1" }),
      renglon(2, { contacto_id: id(2, 2), tipo: "nota", texto: "Le hablé de una oferta por Casa 1" }),
    );
    const { clientes } = await (await paraMandar.GET(pedir(), de(CASA))).json();
    expect(clientes.map((c: { id: string; ya: string | null }) => [c.id, c.ya])).toEqual([
      [LAURA, "interes"],
      [id(2, 2), null],
    ]);
  });
});

describe("los enlaces de la casa", () => {
  it("el de Modo corredor se pide solo para una casa suya", async () => {
    expect(await (await enlaces.GET(pedir(), de(CASA))).json()).toEqual({ corredor: "https://misitio.ejemplo/share/casa-1" });
    enlaceDelSitio.mockClear();
    for (const x of [AJENA, "no-es"]) expect((await enlaces.GET(pedir(), de(x))).status).toBe(404);
    expect(enlaceDelSitio).not.toHaveBeenCalled();
  });
  it("«Ver en tu sitio» lleva allá, o de vuelta a la ficha con el motivo", async () => {
    expect((await enlaces.GET(pedir("?abrir=sitio"), de(CASA))).headers.get("location")).toBe("https://misitio.ejemplo/share/casa-1");
    enlaceDelSitio.mockResolvedValue(null);
    const vuelta = new URL((await enlaces.GET(pedir("?abrir=sitio"), de(CASA))).headers.get("location")!);
    expect([vuelta.host, vuelta.pathname]).toEqual(["localhost", `/panel/propiedades/${CASA}`]);
    expect(vuelta.searchParams.get("aviso")).toMatch(/No encontré esta casa en tu sitio web/);
  });
});
