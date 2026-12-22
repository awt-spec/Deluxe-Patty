import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, Redireccion, conAlertasReales, estado, formulario, supabaseFalso } from "../acciones/entorno";

// QA swarm, ronda 2: topes de gasto de IA (día y mes, tope 0 = apagado) y Energía.
// Foco nuevo: el gasto que SÍ se pagó tiene que sumar en uso_diario / uso_mensual (registrarUso), porque los topes
// frenan con lo registrado: lo que no se anota no frena nunca. Claude cobra una respuesta "refusal" (RechazoModelo trae
// su consumo) y un lote que falla a medias ya pagó lo que terminó. Patty (lib/panel/patty.ts), WhatsApp
// (lib/asistente/procesar.ts) y la estratega de redes (app/panel/redes/acciones.ts) lo anotan; otras rutas, no.
// Además: rutas con IA no cubiertas en la ronda 1 (estudio de redes de la casa, estratega de redes, fotos al sitio,
// Gmail) con el tope alcanzado y con tope 0. Nada sale a la red: cerebro, editor de fotos y Google son dobles.

vi.mock("next/navigation", () => import("../acciones/mocks/navegacion"));
vi.mock("next/cache", () => import("../acciones/mocks/cache"));
vi.mock("next/headers", () => import("../acciones/mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("../acciones/mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("../acciones/mocks/admin"));

const CONSUMO = { tokensEntrada: 1000, tokensSalida: 500, costoUsd: 0.05 };
const presupuesto = { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 };
const registrarUso = vi.fn(async () => ({}) as never);
const registrarImagenes = vi.fn(async () => {});
const registrar = vi.fn();
const cerebro = {
  fichaConversada: vi.fn(),
  prepararAnuncio: vi.fn(),
  casaDesdeTexto: vi.fn(),
  mensajesDueno: vi.fn(),
  conversarConCorredor: vi.fn(),
  entenderApartado: vi.fn(),
  clasificarAnuncio: vi.fn(),
  textoRedes: vi.fn(),
  guionVideo: vi.fn(),
  chatRedes: vi.fn(),
  textoRedesPedido: vi.fn(),
  mejorarPostRedes: vi.fn(),
  pautaRedes: vi.fn(),
  estrategiaRedes: vi.fn(),
  analizarFotosRedes: vi.fn(),
  clasificarCorreo: vi.fn(),
  responder: vi.fn(),
};
const fotos = {
  mejorar: vi.fn(async () => ({ imagen: Buffer.from("x"), costoUsd: 0.2 })),
  generar: vi.fn(),
  editarLibre: vi.fn(),
  amueblar: vi.fn(),
  limpiar: vi.fn(),
};
const propiedadPorCodigo = vi.fn();
const repo = {
  presupuestoIA: vi.fn(async () => ({ ...presupuesto })),
  registrarUso,
  registrarImagenes,
  propiedadPorCodigo,
  guardarBorradorAnuncio: vi.fn(async () => "REF-1"),
  subirArchivo: vi.fn(async () => "https://x/y.jpg"),
  propiedadesActivas: vi.fn(async () => []),
  correccionesRecientes: vi.fn(async () => []),
  conocimientoActivo: vi.fn(async () => []),
};
const depsFalsas = () => ({ repo, cerebro, fotos, registrar, whatsapp: {} });
vi.mock("@/lib/asistente/dependencias", () => ({ dependenciasPara: () => depsFalsas(), dependencias: () => depsFalsas() }));

// Gmail: dobles (nunca se llama a Google).
const google = {
  correosNuevos: vi.fn(async () => ["g1", "g2"]),
  leerCorreo: vi.fn(async (_a: string, id: string) => ({
    id,
    hilo: `h-${id}`,
    messageId: `<${id}@x>`,
    correoDe: "cliente@ejemplo.com",
    asunto: "Consulta",
    texto: "Hola, me interesa la casa",
    recibido: Date.now(),
  })),
  crearBorrador: vi.fn(async () => {}),
  armarCorreo: vi.fn(() => "raw"),
};
vi.mock("@/lib/google/google", () => google);

const { RechazoModelo } = await import("@/lib/asistente/cerebro");
const { estadoEnergia, energiaDePresupuesto, subtextoEnergia, textoEnergia } = await import("@/lib/ia/energia");
const { estadoTokens, estadoTokensDia } = await import("@/lib/ia/tokens");
const { dentroDelTope, motivoSinPresupuesto } = await import("@/lib/asistente/limites");
const { entenderPedidoApartado } = await import("@/lib/agenda/entender-apartado");
const { prepararDesdeExtension } = await import("@/lib/encuentra24/llenar");
const { terminarBusqueda } = await import("@/lib/encuentra24/extension");
const { anunciosDePagina } = await import("@/lib/encuentra24/parsear");
const { anuncioE24, paginaE24 } = await import("../fixtures/e24");
const { corredorBase } = await import("../dobles");
const { procesarCorreos } = await import("@/lib/google/correo");
const { ESTILOS } = await import("@/lib/fotos/editor");
const accionesCasa = await import("@/app/panel/propiedades/acciones");
const { armarCasaDesdeTexto } = await import("@/app/panel/patty-casa-sitio-acciones");
const { crearMensajesDueno } = await import("@/app/panel/duenos/acciones");
const estudio = await import("@/app/panel/propiedades/[id]/redes/acciones");
const estratega = await import("@/app/panel/redes/acciones");
const sitioFotos = await import("@/app/panel/patty-sitio-acciones");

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
  provincia: "San José",
  canton: "Escazú",
  distrito: null,
  zona: "Escazú",
  habitaciones: 3,
  banos: 2,
  m2_construccion: 200,
  m2_terreno: null,
  descripcion: "Linda casa",
  amenidades: [],
  url_e24: null,
  estado: "activa",
  fotos: [
    { url: fotoPropia(1), orden: 1 },
    { url: fotoPropia(2), orden: 2 },
  ],
};
const corredor = () => ({
  ...corredorBase(),
  id: ID.deluxe,
  activo: true,
  nombre_asistente: "Patty",
  imagenes_activas: true,
  nombre_contacto: "Patricia",
  whatsapp_numero: "+50688887777",
});
const textoBase = "Casa con piscina en Escazú\n💰 $350.000\n📲 Más información y visitas por WhatsApp: wa.me/50688887777 (código DP-01)";

const FRENOS = {
  "tope del día alcanzado": { gastoDia: 10, gastoMes: 10, topeDia: 10, topeMes: 150 },
  "tope del mes alcanzado": { gastoDia: 1, gastoMes: 150, topeDia: 10, topeMes: 150 },
  "tope del mes en 0 (apagado)": { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 0 },
  "tope del día en 0 (apagado)": { gastoDia: 0, gastoMes: 0, topeDia: 0, topeMes: 150 },
} as const;
const llamadasIA = () =>
  [...Object.values(cerebro), ...Object.values(fotos)].reduce((s, f) => s + (f as ReturnType<typeof vi.fn>).mock.calls.length, 0);
const rechazo = () => new RechazoModelo(CONSUMO);
/** Suma de lo anotado en registrarUso (dólares de Claude). */
const costoAnotado = () => registrarUso.mock.calls.reduce((s, c) => s + (((c as unknown[])[1] as { costoClaudeUsd?: number })?.costoClaudeUsd ?? 0), 0);
/** Lo pagado quedó anotado: lo registrado cubre el costo de la llamada rechazada. */
const anotoElCosto = () => costoAnotado() >= CONSUMO.costoUsd - 1e-9;

beforeEach(() => {
  vi.clearAllMocks();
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
  propiedadPorCodigo.mockResolvedValue({ ...casa, fotos: casa.fotos });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Energía y tokens: bordes no cubiertos en la ronda 1", () => {
  it("14 % que queda es ámbar y 86 % usado", () => {
    expect(estadoEnergia({ gastoMesUsd: 86, topeMesUsd: 100 })).toEqual({ restante: 14, usado: 86, nivel: "poco" });
  });
  it("tope de 1 centavo: gastar 1 centavo es agotado; nada gastado es 100 %", () => {
    expect(estadoEnergia({ gastoMesUsd: 0.01, topeMesUsd: 0.01 }).nivel).toBe("agotado");
    expect(estadoEnergia({ gastoMesUsd: 0, topeMesUsd: 0.01 })).toEqual({ restante: 100, usado: 0, nivel: "bien" });
  });
  it("tope en texto (lo que puede devolver la base numeric) se lee igual", () => {
    expect(estadoEnergia({ gastoMesUsd: 75, topeMesUsd: "150" as unknown as number }).restante).toBe(50);
  });
  it("estadoTokensDia: tope del día en 0 es agotado", () => {
    expect(estadoTokensDia({ gastoDiaUsd: 0, topeDiaUsd: 0 }).nivel).toBe("agotado");
  });
  it("restante + usado = 100 en todo el rango y el ámbar coincide con ≤ 15 % visible", () => {
    for (let g = 0; g <= 150; g += 0.37) {
      const e = estadoEnergia({ gastoMesUsd: g, topeMesUsd: 150 });
      expect(e.restante + e.usado).toBe(100);
      expect(e.restante).toBeGreaterThanOrEqual(0);
      expect(e.restante).toBeLessThanOrEqual(100);
      const t = estadoTokens({ gastoMesUsd: g, topeMesUsd: 150 });
      expect(t.nivel === "poco" || t.nivel === "agotado").toBe(e.restante <= 15);
    }
  });
  it("la barra nunca muestra dinero ni tokens en ningún nivel", () => {
    for (const p of [
      { gastoMes: 0, topeMes: 150 },
      { gastoMes: 140, topeMes: 150 },
      { gastoMes: 150, topeMes: 150 },
      { gastoMes: 0, topeMes: 0 },
    ]) {
      const e = energiaDePresupuesto(p);
      expect(`${textoEnergia(e, "Lola")} ${subtextoEnergia(e, "Lola")}`).not.toMatch(/\$|USD|token|d[oó]lar/i);
    }
  });

  // Regla (CLAUDE.md): tope_ia_dia_usd = 0 es "apagado" por el superadmin. El motivo que se le muestra al corredor
  // promete que "mañana sigue", pero con el tope del día en 0 la IA no vuelve mañana (hasta que soporte lo cambie).
  it("BUG: con el tope del día en 0 (apagado), el motivo promete «Mañana sigue»", () => {
    const m = motivoSinPresupuesto(FRENOS["tope del día en 0 (apagado)"], "Patty");
    expect(m).not.toMatch(/mañana sigue/i);
  });

  // Regla (CLAUDE.md): la Energía es la batería de la asistente; "rojo agotado o tope 0 — Patty se quedó sin energía".
  // Con el tope del día en 0 la IA está apagada todo el tiempo, pero la barra marca 100 % verde.
  it("BUG: con el tope del día en 0 (IA apagada) la Energía marca 100 % y verde", () => {
    const p = FRENOS["tope del día en 0 (apagado)"];
    expect(dentroDelTope(p)).toBe(false);
    const e = energiaDePresupuesto(p as never);
    expect(e.nivel).toBe("agotado");
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Claude cobra una respuesta "refusal": RechazoModelo trae ese consumo y quien llama debe sumarlo (como hacen
// procesar.ts, corredor.ts, patty.ts y la estratega de redes). Si no se suma, ese gasto no cuenta para el tope.
describe("Lo pagado en una respuesta rechazada (RechazoModelo) suma al gasto", () => {
  it("control: apartar con IA (entenderPedidoApartado) lo anota", async () => {
    cerebro.entenderApartado.mockRejectedValueOnce(rechazo());
    const r = await entenderPedidoApartado(
      { repo: { ...repo, datosAgenda: async () => ({ horarios: [], bloqueos: [], citas: [] }) }, cerebro } as never,
      corredor() as never,
      "el martes tengo dentista de 2 a 4 y el viernes no trabajo",
      new Date("2026-12-22T15:00:00Z"),
    );
    expect(r.ok).toBe(true);
    expect(cerebro.entenderApartado).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("control: la estratega de redes (Mejorar un post) lo anota", async () => {
    cerebro.mejorarPostRedes.mockRejectedValueOnce(rechazo());
    const r = await estratega.mejorarPost("", "Hermosa casa en Escazú, escríbeme");
    expect(r.ok).toBe(false);
    expect(cerebro.mejorarPostRedes).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("BUG: mensaje a dueño (crearMensajesDueno) no anota el costo de la respuesta rechazada", async () => {
    cerebro.mensajesDueno.mockRejectedValueOnce(rechazo());
    const r = await crearMensajesDueno(LEAD);
    expect(r.ok).toBe(false);
    expect(cerebro.mensajesDueno).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("BUG: agregar casa conversando (conversarCasa) no anota el costo de la respuesta rechazada", async () => {
    cerebro.fichaConversada.mockRejectedValueOnce(rechazo());
    const r = await accionesCasa.conversarCasa([{ autor: "corredor", texto: "Casa en Escazú de 3 cuartos" }], null);
    expect(r).toHaveProperty("error");
    expect(cerebro.fichaConversada).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("BUG: casa desde texto (armarCasaDesdeTexto) no anota el costo de la respuesta rechazada", async () => {
    cerebro.casaDesdeTexto.mockRejectedValueOnce(rechazo());
    const r = await armarCasaDesdeTexto({ texto: "Casa en Escazú, 3 cuartos, $300.000", modo: "mejorar", mensajes: [], ficha: null, preguntadas: [] });
    expect(r.ok).toBe(false);
    expect(cerebro.casaDesdeTexto).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("BUG: preparar anuncio desde el panel no anota el costo de la respuesta rechazada", async () => {
    cerebro.prepararAnuncio.mockRejectedValueOnce(rechazo());
    await expect(accionesCasa.prepararAnuncioPanel(formulario({ id: ID.casa }))).rejects.toBeInstanceOf(Redireccion);
    expect(cerebro.prepararAnuncio).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("BUG: preparar anuncio desde la extensión no anota el costo de la respuesta rechazada", async () => {
    cerebro.prepararAnuncio.mockRejectedValueOnce(rechazo());
    const db = supabaseFalso({ propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa", estado: "activa" }] });
    const r = await prepararDesdeExtension({ db: db as never, deps: depsFalsas() as never, hayTurno: async () => true }, corredor() as never, ID.casa);
    expect(r.ok).toBe(false);
    expect(cerebro.prepararAnuncio).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("BUG: texto para redes con IA (mejorarTextoRedes) no anota el costo de la respuesta rechazada", async () => {
    cerebro.textoRedes.mockRejectedValueOnce(rechazo());
    const r = await estudio.mejorarTextoRedes(ID.casa, textoBase, "mejorar");
    expect(r.ok).toBe(false);
    expect(cerebro.textoRedes).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });

  it("BUG: guion del video con IA (proponerGuionVideo) no anota el costo de la respuesta rechazada", async () => {
    cerebro.guionVideo.mockRejectedValueOnce(rechazo());
    const r = await estudio.proponerGuionVideo(ID.casa, [fotoPropia(1), fotoPropia(2)]);
    expect(r.ok).toBe(false);
    expect(cerebro.guionVideo).toHaveBeenCalledTimes(1);
    expect(anotoElCosto()).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Búsqueda de dueños (extensión): Haiku revisa cada candidato en paralelo. Si UNA llamada falla (red, 529), el
// Promise.all corta y el consumo de las que ya se pagaron no se anota nunca; si falla guardar los dueños, tampoco.
describe("Búsqueda de dueños: lo ya pagado a Haiku se anota aunque algo falle después", () => {
  function almacenCon(anuncios: ReturnType<typeof anunciosDePagina>, guardarFalla = false) {
    const c = { ...corredor(), zonas_e24: ["escazu"], categoria_busqueda_e24: "x", precio_busqueda_min: null, precio_busqueda_max: null };
    const est = { recorrido: { paginas: 3 }, candidatos: anuncios.length, esperada: null };
    return {
      corredor: async () => c,
      busqueda: async () => JSON.parse(JSON.stringify(est)),
      anuncios: async () => anuncios,
      idsVistos: async () => new Set<string>(),
      bloqueados: async () => [],
      guardarLeads: vi.fn(async () => {
        if (guardarFalla) throw new Error("base caída");
      }),
      marcarBusquedaHecha: vi.fn(async () => {}),
      guardarEstado: vi.fn(async () => {}),
      terminar: vi.fn(async () => {}),
    };
  }
  const leidos = () =>
    anunciosDePagina(
      paginaE24([
        anuncioE24(2, "Propietario", "Ana Mora"),
        anuncioE24(4, "Propietario", "Luis Vargas"),
        anuncioE24(6, "Propietario", "María Jiménez"),
        anuncioE24(7, "Propietario", "Rosa Quesada"),
      ]),
    );
  const ok = { esDueno: true, puntaje: 80, senales: [], consumo: CONSUMO };

  it("control: con todo bien, se anotan las 4 llamadas", async () => {
    cerebro.clasificarAnuncio.mockResolvedValue(ok);
    await terminarBusqueda({ almacen: almacenCon(leidos()) as never, repo: repo as never, cerebro: cerebro as never }, ID.deluxe, "b1");
    expect(registrarUso).toHaveBeenCalledWith(ID.deluxe, expect.objectContaining({ llamadasClaude: 4 }));
  });

  it("BUG: si la última revisión con Haiku falla, las 3 ya pagadas no se anotan", async () => {
    cerebro.clasificarAnuncio
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce(ok)
      .mockImplementationOnce(async () => {
        await new Promise((r) => setTimeout(r, 5));
        throw new Error("529 overloaded");
      });
    const fin = await terminarBusqueda({ almacen: almacenCon(leidos()) as never, repo: repo as never, cerebro: cerebro as never }, ID.deluxe, "b1").catch(
      (e: unknown) => e,
    );
    expect(fin).toBeInstanceOf(Error);
    expect(cerebro.clasificarAnuncio).toHaveBeenCalledTimes(4);
    expect(costoAnotado()).toBeGreaterThanOrEqual(3 * CONSUMO.costoUsd - 1e-9);
  });

  it("BUG: si falla guardar los dueños, lo pagado a Haiku no se anota", async () => {
    cerebro.clasificarAnuncio.mockResolvedValue(ok);
    const fin = await terminarBusqueda({ almacen: almacenCon(leidos(), true) as never, repo: repo as never, cerebro: cerebro as never }, ID.deluxe, "b1").catch(
      (e: unknown) => e,
    );
    expect(fin).toBeInstanceOf(Error);
    expect(cerebro.clasificarAnuncio).toHaveBeenCalledTimes(4);
    expect(costoAnotado()).toBeGreaterThanOrEqual(4 * CONSUMO.costoUsd - 1e-9);
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe.each(Object.entries(FRENOS))("Con %s, rutas con IA no cubiertas en la ronda 1 no llaman a Claude/OpenAI", (_n, freno) => {
  beforeEach(() => Object.assign(presupuesto, freno));

  it("estudio de redes: texto con IA", async () => {
    const r = await estudio.mejorarTextoRedes(ID.casa, textoBase, "mejorar");
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estudio de redes: guion del video", async () => {
    const r = await estudio.proponerGuionVideo(ID.casa, [fotoPropia(1)]);
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estudio de redes: «Pídeselo a…» en Texto", async () => {
    const r = await estudio.pedirTextoRedes(ID.casa, textoBase, "hazlo más corto", []);
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estudio de redes: «Pídeselo a…» en Imagen", async () => {
    const r = await estudio.pedirImagenRedes(ID.casa, fotoPropia(1), "elige la segunda foto", []);
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estudio de redes: mejorar esta foto con IA", async () => {
    const r = await estudio.mejorarFotoRedes(ID.casa, fotoPropia(1));
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estudio de redes: amueblar (después del «¿Hacerlo?»)", async () => {
    const r = await estudio.editarFotoRedes(ID.casa, fotoPropia(1), { tipo: "amueblar", estilo: Object.keys(ESTILOS)[0] });
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estratega de redes: Mejorar un post", async () => {
    const r = await estratega.mejorarPost("", "Hermosa casa en Escazú");
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estratega de redes: Pautas", async () => {
    const r = await estratega.recomendarPauta(ID.casa);
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estratega de redes: Estrategia por casa", async () => {
    const r = await estratega.armarEstrategia(ID.casa);
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("estratega de redes: Analizar fotos", async () => {
    const r = await estratega.analizarFotos(ID.casa);
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });
  it("fotos al sitio desde Patty: mejorar con IA", async () => {
    estado.sesion!.supabase = supabaseFalso({ propiedades: [{ ...casa, codigo: "DP-123456" }] });
    const r = await sitioFotos.mejorarFotoSitio(ID.casa, `${ID.deluxe}/${ID.casa}/al-sitio/1766400000000-abc123-1.jpg`);
    expect(r).toMatchObject({ ok: false, motivo: expect.stringMatching(/límite/) });
    expect(fotos.mejorar).not.toHaveBeenCalled();
  });
  it("Gmail cada 15 min: no clasifica ni redacta correos", async () => {
    const db = supabaseFalso({ correos_procesados: [], google_conexiones: [] });
    const conexion = { acceso: async () => "tok", correoLeidoHasta: null, correo: "patricia@ejemplo.com" };
    const r = await procesarCorreos({ db: db as never, repo: repo as never, cerebro: cerebro as never }, corredor() as never, conexion as never);
    expect(r.revisados).toBe(0);
    expect(cerebro.clasificarCorreo).not.toHaveBeenCalled();
    expect(cerebro.responder).not.toHaveBeenCalled();
  });
});

describe("Controles con energía de sobra (los dobles sí se llaman)", () => {
  it("Gmail clasifica cada correo", async () => {
    cerebro.clasificarCorreo.mockResolvedValue({ esCliente: false, resumen: "x", consumo: CONSUMO });
    const db = supabaseFalso({ correos_procesados: [], google_conexiones: [] });
    const conexion = { acceso: async () => "tok", correoLeidoHasta: null, correo: "patricia@ejemplo.com" };
    const r = await procesarCorreos({ db: db as never, repo: repo as never, cerebro: cerebro as never }, corredor() as never, conexion as never);
    expect(r.revisados).toBe(2);
    expect(cerebro.clasificarCorreo).toHaveBeenCalledTimes(2);
  });
  it("estudio de redes: el texto con IA llama a Claude y anota el uso", async () => {
    cerebro.textoRedes.mockResolvedValueOnce({ texto: textoBase, consumo: CONSUMO });
    await estudio.mejorarTextoRedes(ID.casa, textoBase, "mejorar");
    expect(cerebro.textoRedes).toHaveBeenCalledTimes(1);
    expect(registrarUso).toHaveBeenCalledTimes(1);
  });
});
