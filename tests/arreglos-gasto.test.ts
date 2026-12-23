import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, conAlertasReales, estado, formulario, supabaseFalso } from "./acciones/entorno";

// Regresión del QA de gasto de IA: lo que Claude ya cobró (una respuesta rechazada, un lote de Haiku que falla a medias)
// suma en registrarUso, y la búsqueda de dueños vuelve a mirar el tope antes de llamar a Haiku al terminar.

vi.mock("next/navigation", () => import("./acciones/mocks/navegacion"));
vi.mock("next/cache", () => import("./acciones/mocks/cache"));
vi.mock("next/headers", () => import("./acciones/mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./acciones/mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./acciones/mocks/admin"));

const CONSUMO = { tokensEntrada: 100, tokensSalida: 50, costoUsd: 0.02 };
const presupuesto = { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 };
const registrarUso = vi.fn(async () => ({}) as never);
const cerebro = {
  fichaConversada: vi.fn(),
  prepararAnuncio: vi.fn(),
  casaDesdeTexto: vi.fn(),
  mensajesDueno: vi.fn(),
  clasificarAnuncio: vi.fn(),
  textoRedes: vi.fn(),
  guionVideo: vi.fn(),
  chatRedes: vi.fn(),
  textoRedesPedido: vi.fn(),
};
const repo = {
  presupuestoIA: vi.fn(async () => ({ ...presupuesto })),
  registrarUso,
  propiedadPorCodigo: vi.fn(),
  guardarBorradorAnuncio: vi.fn(async () => "REF-1"),
};
const depsFalsas = () => ({ repo, cerebro, registrar: vi.fn(), whatsapp: {}, fotos: {} });
vi.mock("@/lib/asistente/dependencias", () => ({ dependenciasPara: () => depsFalsas(), dependencias: () => depsFalsas(), alertar: vi.fn(), esperarAlertas: async () => {} }));

const { RechazoModelo } = await import("@/lib/asistente/cerebro");
const { evaluarAnuncios, EvaluacionIncompleta } = await import("@/lib/encuentra24/busqueda");
const { terminarBusqueda } = await import("@/lib/encuentra24/extension");
const { prepararDesdeExtension } = await import("@/lib/encuentra24/llenar");
const { anunciosDePagina } = await import("@/lib/encuentra24/parsear");
const { anuncioE24, paginaE24 } = await import("./fixtures/e24");
const { corredorBase } = await import("./dobles");
const accionesCasa = await import("@/app/panel/propiedades/acciones");
const { prepararAnuncioDeCasa } = await import("@/app/panel/anuncios/preparar-acciones");
const { armarCasaDesdeTexto } = await import("@/app/panel/patty-casa-sitio-acciones");
const { crearMensajesDueno } = await import("@/app/panel/duenos/acciones");
const estudio = await import("@/app/panel/propiedades/[id]/redes/acciones");

const LEAD = "70000000-0000-4000-8000-000000000001";
const BUCKET = "https://sb.test/storage/v1/object/public/fotos";
const fotoPropia = (n: number) => `${BUCKET}/${ID.deluxe}/${ID.casa}/originales/${n}.jpg`;
const casa = {
  id: ID.casa,
  corredor_id: ID.deluxe,
  codigo: "DP-01",
  titulo: "Casa con piscina en Escazú",
  tipo: "casa",
  operacion: "venta",
  precio: 350000,
  moneda: "USD",
  zona: "Escazú",
  habitaciones: 3,
  banos: 2,
  descripcion: "Linda casa",
  amenidades: [],
  estado: "activa",
  fotos: [
    { url: fotoPropia(1), orden: 1 },
    { url: fotoPropia(2), orden: 2 },
  ],
};
const corredor = () => ({ ...corredorBase(), id: ID.deluxe, activo: true, nombre_asistente: "Patty", imagenes_activas: true, whatsapp_numero: "+50688887777" });
const costoAnotado = () => registrarUso.mock.calls.reduce((s, c) => s + (((c as unknown[])[1] as { costoClaudeUsd?: number })?.costoClaudeUsd ?? 0), 0);
const ok = { esDueno: true, puntaje: 80, senales: [], consumo: CONSUMO };

const leidos = () =>
  anunciosDePagina(
    paginaE24([
      anuncioE24(2, "Propietario", "Ana Mora"),
      anuncioE24(4, "Propietario", "Luis Vargas"),
      anuncioE24(6, "Propietario", "María Jiménez"),
      anuncioE24(7, "Propietario", "Rosa Quesada"),
    ]),
  );
function almacenCon(anuncios: ReturnType<typeof leidos>, guardarFalla = false) {
  const c = { ...corredor(), zonas_e24: ["escazu"], categoria_busqueda_e24: "x", precio_busqueda_min: null, precio_busqueda_max: null };
  const est = { recorrido: { paginas: 3 }, candidatos: anuncios.length, esperada: null };
  const orden: string[] = [];
  return {
    orden,
    corredor: async () => c,
    busqueda: async () => JSON.parse(JSON.stringify(est)),
    anuncios: async () => anuncios,
    idsVistos: async () => new Set<string>(),
    bloqueados: async () => [],
    guardarLeads: vi.fn(async () => {
      orden.push("guardarLeads");
      if (guardarFalla) throw new Error("base caída");
    }),
    marcarBusquedaHecha: vi.fn(async () => {}),
    guardarEstado: vi.fn(async () => {}),
    terminar: vi.fn(async () => {}),
  };
}
const paramsVacios = { yaVistos: new Set<string>(), bloqueados: [], precioMin: null, precioMax: null, maxLeads: 30 };

beforeEach(() => {
  vi.clearAllMocks();
  cerebro.clasificarAnuncio.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://sb.test");
  Object.assign(presupuesto, { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 });
  estado.admin = conAlertasReales(supabaseFalso());
  estado.sesion = {
    corredor: corredor() as unknown as Record<string, unknown>,
    usuario: { id: ID.usuario, email: "p@ejemplo.com" },
    supabase: supabaseFalso({
      propiedades: [casa],
      leads_duenos: [{ id: LEAD, corredor_id: ID.deluxe, titulo: "Vendo casa", zona: "Escazú", precio: 300000, moneda: "USD" }],
    }),
  };
  repo.propiedadPorCodigo.mockResolvedValue(casa);
});

describe("evaluarAnuncios: lo pagado viaja aunque una revisión falle", () => {
  it("una falla corta con EvaluacionIncompleta, con el consumo y las llamadas ya cobradas y el error original", async () => {
    const causa = new Error("529 overloaded");
    cerebro.clasificarAnuncio.mockResolvedValueOnce(ok).mockResolvedValueOnce(ok).mockRejectedValueOnce(causa).mockResolvedValue(ok);
    const e = await evaluarAnuncios(leidos(), paramsVacios, cerebro as never, 1).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(EvaluacionIncompleta);
    const inc = e as InstanceType<typeof EvaluacionIncompleta>;
    expect(inc.causa).toBe(causa);
    expect(inc.llamadasClaude).toBe(2);
    expect(inc.consumo.costoUsd).toBeCloseTo(2 * CONSUMO.costoUsd);
    // Con una falla no se piden más revisiones.
    expect(cerebro.clasificarAnuncio).toHaveBeenCalledTimes(3);
  });

  it("un rechazo del modelo también cuenta como pagado", async () => {
    cerebro.clasificarAnuncio.mockResolvedValueOnce(ok).mockRejectedValueOnce(new RechazoModelo(CONSUMO));
    const e = (await evaluarAnuncios(leidos(), paramsVacios, cerebro as never, 1).catch((x: unknown) => x)) as InstanceType<typeof EvaluacionIncompleta>;
    expect(e.llamadasClaude).toBe(2);
    expect(e.consumo.costoUsd).toBeCloseTo(2 * CONSUMO.costoUsd);
  });

  it("sin fallas suma todo, como antes", async () => {
    cerebro.clasificarAnuncio.mockResolvedValue(ok);
    const r = await evaluarAnuncios(leidos(), paramsVacios, cerebro as never);
    expect(r.llamadasClaude).toBe(4);
    expect(r.consumo.costoUsd).toBeCloseTo(4 * CONSUMO.costoUsd);
    expect(r.leads).toHaveLength(4);
  });
});

describe("terminarBusqueda (extensión)", () => {
  const deps = (a: ReturnType<typeof almacenCon>) => ({ almacen: a as never, repo: repo as never, cerebro: cerebro as never });

  it.each([
    ["tope del día alcanzado", { gastoDia: 10, topeDia: 10 }],
    ["tope del mes en 0", { topeMes: 0 }],
  ])("con %s no llama a Haiku, deja «sin_presupuesto» y la semanal no cuenta como hecha", async (_n, freno) => {
    Object.assign(presupuesto, freno);
    const a = almacenCon(leidos());
    const r = await terminarBusqueda(deps(a), ID.deluxe, "b1");
    expect(cerebro.clasificarAnuncio).not.toHaveBeenCalled();
    expect(r).toMatchObject({ motivo: "sin_presupuesto" });
    expect(a.marcarBusquedaHecha).not.toHaveBeenCalled();
    expect(a.guardarLeads).not.toHaveBeenCalled();
    expect(a.terminar).toHaveBeenCalled();
  });

  it("si una revisión falla, anota lo ya pagado y sigue el error original", async () => {
    const causa = new Error("529 overloaded");
    cerebro.clasificarAnuncio.mockResolvedValueOnce(ok).mockResolvedValueOnce(ok).mockResolvedValueOnce(ok).mockRejectedValueOnce(causa);
    const a = almacenCon(leidos());
    const fin = await terminarBusqueda(deps(a), ID.deluxe, "b1").catch((e: unknown) => e);
    expect(fin).toBe(causa);
    expect(costoAnotado()).toBeCloseTo(3 * CONSUMO.costoUsd);
    expect(registrarUso).toHaveBeenCalledWith(ID.deluxe, expect.objectContaining({ llamadasClaude: 3 }));
    expect(a.marcarBusquedaHecha).not.toHaveBeenCalled();
  });

  it("el uso se anota antes de guardar los dueños (si guardar falla, lo pagado queda)", async () => {
    cerebro.clasificarAnuncio.mockResolvedValue(ok);
    const a = almacenCon(leidos(), true);
    registrarUso.mockImplementation(async () => {
      a.orden.push("registrarUso");
      return {} as never;
    });
    const fin = await terminarBusqueda(deps(a), ID.deluxe, "b1").catch((e: unknown) => e);
    expect(fin).toBeInstanceOf(Error);
    expect(a.orden).toEqual(["registrarUso", "guardarLeads"]);
    expect(costoAnotado()).toBeCloseTo(4 * CONSUMO.costoUsd);
  });

  it("con energía y todo bien: revisa, anota una vez y marca la semanal", async () => {
    cerebro.clasificarAnuncio.mockResolvedValue(ok);
    const a = almacenCon(leidos());
    const r = await terminarBusqueda(deps(a), ID.deluxe, "b1");
    expect(r).toHaveProperty("resumen");
    expect(registrarUso).toHaveBeenCalledTimes(1);
    expect(a.marcarBusquedaHecha).toHaveBeenCalledTimes(1);
  });
});

describe("Una respuesta rechazada (RechazoModelo) suma lo pagado", () => {
  const rechazo = () => new RechazoModelo(CONSUMO);

  it("mensaje a dueño", async () => {
    cerebro.mensajesDueno.mockRejectedValueOnce(rechazo());
    const r = await crearMensajesDueno(LEAD);
    expect(r.ok).toBe(false);
    expect(costoAnotado()).toBeCloseTo(CONSUMO.costoUsd);
  });

  it("agregar casa conversando", async () => {
    cerebro.fichaConversada.mockRejectedValueOnce(rechazo());
    const r = await accionesCasa.conversarCasa([{ autor: "corredor", texto: "Casa en Escazú de 3 cuartos" }], null);
    expect(r).toHaveProperty("error");
    expect(costoAnotado()).toBeCloseTo(CONSUMO.costoUsd);
  });

  it("casa desde texto (chat de Patty)", async () => {
    cerebro.casaDesdeTexto.mockRejectedValueOnce(rechazo());
    const r = await armarCasaDesdeTexto({ texto: "Casa en Escazú, 3 cuartos, $300.000", modo: "mejorar", mensajes: [], ficha: null, preguntadas: [] });
    expect(r.ok).toBe(false);
    expect(costoAnotado()).toBeCloseTo(CONSUMO.costoUsd);
  });

  it("preparar anuncio desde el panel (y el aviso sigue siendo el genérico)", async () => {
    cerebro.prepararAnuncio.mockRejectedValueOnce(rechazo());
    estado.admin.tablas.propiedades = [casa];
    expect(await prepararAnuncioDeCasa(formulario({ casa: ID.casa }))).toEqual({ ok: false, error: "No pude preparar el anuncio ahora. Inténtalo de nuevo en un momento." });
    expect(costoAnotado()).toBeCloseTo(CONSUMO.costoUsd);
  });

  it("preparar anuncio desde la extensión", async () => {
    cerebro.prepararAnuncio.mockRejectedValueOnce(rechazo());
    const db = supabaseFalso({ propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa", estado: "activa" }] });
    const r = await prepararDesdeExtension({ db: db as never, deps: depsFalsas() as never, hayTurno: async () => true }, corredor() as never, ID.casa);
    expect(r.ok).toBe(false);
    expect(costoAnotado()).toBeCloseTo(CONSUMO.costoUsd);
  });

  it("estudio de redes: texto, guion, chat de imagen y chat de texto", async () => {
    cerebro.textoRedes.mockRejectedValueOnce(rechazo());
    expect((await estudio.mejorarTextoRedes(ID.casa, "Casa con piscina en Escazú", "mejorar")).ok).toBe(false);
    cerebro.guionVideo.mockRejectedValueOnce(rechazo());
    expect((await estudio.proponerGuionVideo(ID.casa, [fotoPropia(1), fotoPropia(2)])).ok).toBe(false);
    cerebro.chatRedes.mockRejectedValueOnce(rechazo());
    expect((await estudio.pedirImagenRedes(ID.casa, fotoPropia(1), "elige la segunda foto", [])).ok).toBe(false);
    cerebro.textoRedesPedido.mockRejectedValueOnce(rechazo());
    expect((await estudio.pedirTextoRedes(ID.casa, "Casa con piscina en Escazú", "hazlo más corto", [])).ok).toBe(false);
    expect(registrarUso).toHaveBeenCalledTimes(4);
    expect(costoAnotado()).toBeCloseTo(4 * CONSUMO.costoUsd);
  });

  it("un error que no es rechazo no anota nada (no se cobró)", async () => {
    cerebro.mensajesDueno.mockRejectedValueOnce(new Error("red"));
    const r = await crearMensajesDueno(LEAD);
    expect(r.ok).toBe(false);
    expect(registrarUso).not.toHaveBeenCalled();
  });
});
