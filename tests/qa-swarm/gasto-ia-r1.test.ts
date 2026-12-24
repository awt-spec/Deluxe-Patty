import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, conAlertasReales, estado, formulario, supabaseFalso } from "../acciones/entorno";

// QA swarm, ronda 1: topes de gasto de IA (día y mes, tope 0 = apagado, imagenes_activas) y Energía.
// Regla (CLAUDE.md): "Los topes frenan, no solo avisan": al tope de gasto de IA del día o del mes la IA no se llama.
// Cada función con IA se prueba con el tope alcanzado y con tope 0: el doble de Claude/OpenAI no debe recibir ninguna
// llamada. Nada sale a la red: cerebro, editor de fotos y transcriptor son dobles.

vi.mock("next/navigation", () => import("../acciones/mocks/navegacion"));
vi.mock("next/cache", () => import("../acciones/mocks/cache"));
vi.mock("next/headers", () => import("../acciones/mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("../acciones/mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("../acciones/mocks/admin"));

const CONSUMO = { tokensEntrada: 10, tokensSalida: 5, costoUsd: 0.01 };
const presupuesto = { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 };
const registrarUso = vi.fn(async () => ({}) as never);
const registrarAudio = vi.fn(async () => {});
const registrarImagenes = vi.fn(async () => {});
const registrar = vi.fn();
const cerebro = {
  fichaConversada: vi.fn(async () => ({ ficha: {}, mensaje: "ok", consumo: CONSUMO })),
  prepararAnuncio: vi.fn(),
  casaDesdeTexto: vi.fn(),
  mensajesDueno: vi.fn(async () => ({ mensajes: { whatsapp: "Hola", formulario: "Hola", seguimiento: "Hola" }, consumo: CONSUMO })),
  conversarConCorredor: vi.fn(async () => ({ texto: "Hola", consumo: CONSUMO })),
  entenderApartado: vi.fn(async () => ({ operaciones: [], consumo: CONSUMO })),
  clasificarAnuncio: vi.fn(async () => ({ esDueno: true, puntaje: 80, senales: [], consumo: CONSUMO })),
};
const fotos = {
  mejorar: vi.fn(async () => ({ imagen: Buffer.from("x"), costoUsd: 0.2 })),
  generar: vi.fn(async () => ({ imagen: Buffer.from("x"), costoUsd: 0.2 })),
  editarLibre: vi.fn(async () => ({ imagen: Buffer.from("x"), costoUsd: 0.2 })),
  amueblar: vi.fn(),
  limpiar: vi.fn(),
};
const propiedadPorCodigo = vi.fn();
const repo = {
  presupuestoIA: vi.fn(async () => ({ ...presupuesto })),
  registrarUso,
  registrarAudio,
  registrarImagenes,
  propiedadPorCodigo,
  subirArchivo: vi.fn(async () => "https://x/y.jpg"),
  datosAgenda: vi.fn(async () => ({ horarios: [], bloqueos: [], citas: [] })),
};
const depsFalsas = () => ({ repo, cerebro, fotos, registrar, whatsapp: {} });
vi.mock("@/lib/asistente/dependencias", () => ({ dependenciasPara: () => depsFalsas(), dependencias: () => depsFalsas(), alertar: vi.fn(), esperarAlertas: async () => {} }));
const transcriptor = vi.fn(async () => ({ texto: "hola", segundos: 3, costoUsd: 0.001 }));
vi.mock("@/lib/medios/transcribir", () => ({ crearTranscriptor: () => transcriptor }));

const { estadoEnergia, energiaDePresupuesto, textoEnergia, subtextoEnergia } = await import("@/lib/ia/energia");
const { estadoTokens, topeEfectivo, aTokens } = await import("@/lib/ia/tokens");
const { dentroDelTope, hayPresupuestoHoy, motivoSinPresupuesto, frenoCliente } = await import("@/lib/asistente/limites");
const { preguntarComoCorredor } = await import("@/lib/panel/patty-preguntar");
const { puedeUsarImagenes } = await import("@/lib/fotos/variantes");
const { mejorarFotos } = await import("@/lib/fotos/mejorar");
const { entenderPedidoApartado } = await import("@/lib/agenda/entender-apartado");
const { prepararDesdeExtension } = await import("@/lib/encuentra24/llenar");
const { iniciarBusqueda, terminarBusqueda } = await import("@/lib/encuentra24/extension");
const { anunciosDePagina } = await import("@/lib/encuentra24/parsear");
const { anuncioE24, paginaE24 } = await import("../fixtures/e24");
const { corredorBase } = await import("../dobles");
const accionesCasa = await import("@/app/panel/propiedades/acciones");
const { prepararAnuncioDeCasa } = await import("@/app/panel/anuncios/preparar-acciones");
const { mejorarFotoRedes } = await import("@/app/panel/propiedades/[id]/redes/acciones");
const { transcribirNota } = await import("@/app/panel/patty-acciones");
const { armarCasaDesdeTexto } = await import("@/app/panel/patty-casa-sitio-acciones");
const { crearMensajesDueno } = await import("@/app/panel/duenos/acciones");

const corredor = () => ({ ...corredorBase(), id: ID.deluxe, activo: true, nombre_asistente: "Patty", imagenes_activas: true });

/** Los dos escenarios de freno: gasto en el tope y tope 0 (apagado por el superadmin). */
const FRENOS = {
  "tope del día alcanzado": { gastoDia: 10, gastoMes: 10, topeDia: 10, topeMes: 150 },
  "tope del mes alcanzado": { gastoDia: 1, gastoMes: 150, topeDia: 10, topeMes: 150 },
  "tope del mes en 0 (apagado)": { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 0 },
  "tope del día en 0 (apagado)": { gastoDia: 0, gastoMes: 0, topeDia: 0, topeMes: 150 },
} as const;
const llamadasIA = () =>
  [...Object.values(cerebro), ...Object.values(fotos), transcriptor].reduce((s, f) => s + (f as ReturnType<typeof vi.fn>).mock.calls.length, 0);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(presupuesto, { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 });
  estado.admin = conAlertasReales(supabaseFalso());
  estado.sesion = {
    corredor: corredor() as unknown as Record<string, unknown>,
    usuario: { id: ID.usuario, email: "p@ejemplo.com" },
    supabase: supabaseFalso({
      propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa", estado: "activa", fotos: [] }],
      leads_duenos: [{ id: "70000000-0000-4000-8000-000000000001", corredor_id: ID.deluxe, titulo: "Vendo casa", zona: "Escazú", precio: 300000, moneda: "USD" }],
    }),
  };
});

// ---------------------------------------------------------------------------------------------------------------
describe("Energía (estadoEnergia) en los bordes", () => {
  it("15 % exacto que queda es ámbar (poco)", () => {
    expect(estadoEnergia({ gastoMesUsd: 127.5, topeMesUsd: 150 })).toEqual({ restante: 15, usado: 85, nivel: "poco" });
  });
  it("16 % que queda es verde (bien)", () => {
    expect(estadoEnergia({ gastoMesUsd: 84, topeMesUsd: 100 }).nivel).toBe("bien");
  });
  it("15,01 % que queda se muestra como 15 % y va en ámbar (mismo número que se ve)", () => {
    const e = estadoEnergia({ gastoMesUsd: 84.99, topeMesUsd: 100 });
    expect(e.restante).toBe(15);
    expect(e.nivel).toBe("poco");
    expect(e.restante + e.usado).toBe(100);
  });
  it("0 % (gasto igual al tope) es agotado", () => {
    expect(estadoEnergia({ gastoMesUsd: 150, topeMesUsd: 150 })).toEqual({ restante: 0, usado: 100, nivel: "agotado" });
  });
  it("sobre el 100 % (gasto mayor que el tope) queda en 0 % agotado, nunca negativo", () => {
    expect(estadoEnergia({ gastoMesUsd: 300, topeMesUsd: 150 })).toEqual({ restante: 0, usado: 100, nivel: "agotado" });
  });
  it("tope 0 es agotado aunque no haya gasto", () => {
    expect(estadoEnergia({ gastoMesUsd: 0, topeMesUsd: 0 })).toEqual({ restante: 0, usado: 100, nivel: "agotado" });
    expect(subtextoEnergia(estadoEnergia({ gastoMesUsd: 0, topeMesUsd: 0 }), "Patty")).toContain("se quedó sin energía");
  });
  it("tope negativo (dato malo) no da energía: agotado", () => {
    expect(estadoEnergia({ gastoMesUsd: 0, topeMesUsd: -5 }).nivel).toBe("agotado");
  });
  it("sin tope (null/undefined) no muestra porcentaje", () => {
    expect(estadoEnergia({ gastoMesUsd: 50, topeMesUsd: null })).toEqual({ restante: 100, usado: 0, nivel: "sin_tope" });
    expect(estadoEnergia({ gastoMesUsd: 50, topeMesUsd: undefined }).nivel).toBe("sin_tope");
    expect(subtextoEnergia(estadoEnergia({ gastoMesUsd: 1, topeMesUsd: null }))).toBe("");
  });
  it("centavo por debajo del tope: 0 % visible, la IA todavía puede (freno compara dólares)", () => {
    const e = estadoEnergia({ gastoMesUsd: 149.99, topeMesUsd: 150 });
    expect(e.restante).toBe(0);
    expect(e.nivel).toBe("poco");
    expect(dentroDelTope({ gastoDia: 0, gastoMes: 149.99, topeDia: 10, topeMes: 150 })).toBe(true);
  });
  it("gasto negativo no sube la energía sobre 100 %", () => {
    const e = estadoEnergia({ gastoMesUsd: -20, topeMesUsd: 150 });
    expect(e.restante).toBe(100);
    expect(e.nivel).toBe("bien");
  });
  it("texto de la barra con el nombre de la asistente, sin dinero", () => {
    const e = energiaDePresupuesto({ gastoMes: 57, topeMes: 150 });
    expect(textoEnergia(e, "Lola")).toBe("Energía de Lola: 62 %");
    expect(textoEnergia(e, "Lola")).not.toMatch(/\$|USD|token/i);
  });
  it("tokens: usado + restantes = total y el 15 % va en ámbar también en estadoTokens", () => {
    const t = estadoTokens({ gastoMesUsd: 127.5, topeMesUsd: 150 });
    expect(t.usados + t.restantes).toBe(t.total);
    expect(t.nivel).toBe("poco");
    expect(aTokens(0.29)).toBe(29);
  });
  it("topeEfectivo: vacío usa la plataforma, 0 propio apaga aunque la plataforma tenga tope", () => {
    expect(topeEfectivo(null, 150)).toBe(150);
    expect(topeEfectivo(undefined, 150)).toBe(150);
    expect(topeEfectivo(0, 150)).toBe(0);
    expect(topeEfectivo(20, 150)).toBe(20);
    expect(topeEfectivo(null, null)).toBeNull();
  });
});

describe("dentroDelTope / motivo", () => {
  it("gasto igual al tope del día frena; un centavo menos deja", () => {
    expect(dentroDelTope({ gastoDia: 10, gastoMes: 10, topeDia: 10, topeMes: 150 })).toBe(false);
    expect(dentroDelTope({ gastoDia: 9.99, gastoMes: 10, topeDia: 10, topeMes: 150 })).toBe(true);
  });
  it.each(Object.entries(FRENOS))("%s → fuera del tope", (_n, p) => {
    expect(dentroDelTope(p)).toBe(false);
  });
  it("motivo: tope del mes o tope 0 dice 'sin energía este mes'; el del día, 'mañana sigue'", () => {
    expect(motivoSinPresupuesto(FRENOS["tope del mes en 0 (apagado)"], "Lola")).toContain("Lola se quedó sin energía este mes");
    expect(motivoSinPresupuesto(FRENOS["tope del día alcanzado"], "Lola")).toContain("energía de hoy");
  });
  it("frenoCliente (WhatsApp) con tope del día en 0 frena antes de mirar ráfagas", async () => {
    const r = {
      presupuestoIA: async () => FRENOS["tope del día en 0 (apagado)"],
      entrantesDesde: vi.fn(async () => 0),
    };
    const c = corredor();
    expect(await frenoCliente(r as never, c, { mensajes_total: 0 } as never, "conv", new Date())).toBe("tope_dia");
    expect(r.entrantesDesde).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe.each(Object.entries(FRENOS))("Con %s, ninguna función con IA llama a Claude/OpenAI", (_nombre, freno) => {
  beforeEach(() => Object.assign(presupuesto, freno));

  it("Patty en el panel (preguntarComoCorredor) no llama a Claude y dice el motivo", async () => {
    const r = await preguntarComoCorredor(depsFalsas() as never, supabaseFalso() as never, corredor() as never, [], "¿Cómo va el mes?", { ruta: "/panel" });
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
    expect(registrarUso).not.toHaveBeenCalled();
  });

  it("Patty en la extensión (ruta null) no llama a Claude", async () => {
    const r = await preguntarComoCorredor(depsFalsas() as never, supabaseFalso() as never, corredor() as never, [], "Revisa mis casas", { ruta: null });
    expect(r.ok).toBe(false);
    expect(llamadasIA()).toBe(0);
  });

  it("imagen desde el chat de Patty («hazme una imagen…») no llama a OpenAI", async () => {
    const r = await preguntarComoCorredor(depsFalsas() as never, supabaseFalso() as never, corredor() as never, [], "Hazme una imagen de una sala moderna", { ruta: "/panel/patty" });
    expect(r.ok).toBe(false);
    expect(fotos.generar).not.toHaveBeenCalled();
    expect(registrarImagenes).not.toHaveBeenCalled();
  });

  it("puedeUsarImagenes bloquea (amueblar / quitar objetos / mejorar)", async () => {
    expect(await puedeUsarImagenes(depsFalsas() as never, corredor() as never)).toMatch(/límite/);
  });

  it("mejorarFotos (lote) no llama a OpenAI ni sube nada", async () => {
    propiedadPorCodigo.mockResolvedValue({
      id: ID.casa,
      titulo: "Casa",
      fotos: [{ url: `https://sb.test/storage/v1/object/public/fotos/${ID.deluxe}/${ID.casa}/originales/1.jpg`, orden: 1 }],
    });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://sb.test");
    const r = await mejorarFotos(depsFalsas() as never, corredor() as never, "DP-01", async () => {});
    expect(r.mejoradas).toEqual([]);
    expect(fotos.mejorar).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("apartar con IA (texto que el código no entiende) cae a lo simple sin Haiku", async () => {
    const r = await entenderPedidoApartado(depsFalsas() as never, corredor() as never, "el martes tengo dentista de 2 a 4 y el viernes no trabajo", new Date("2026-12-22T15:00:00Z"));
    expect(r.ok).toBe(true);
    expect(cerebro.entenderApartado).not.toHaveBeenCalled();
  });

  it("preparar-anuncio desde la extensión no llama a Claude", async () => {
    const db = supabaseFalso({ propiedades: [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa", estado: "activa" }] });
    const r = await prepararDesdeExtension({ db: db as never, deps: depsFalsas() as never, hayTurno: async () => true }, corredor() as never, ID.casa);
    expect(r).toMatchObject({ ok: false, motivo: "sin_presupuesto" });
    expect(cerebro.prepararAnuncio).not.toHaveBeenCalled();
  });

  it("agregar casa conversando (conversarCasa) no llama a Claude", async () => {
    const r = await accionesCasa.conversarCasa([{ autor: "corredor", texto: "Casa en Escazú de 3 cuartos" }], null);
    expect(r).toHaveProperty("error");
    expect(cerebro.fichaConversada).not.toHaveBeenCalled();
  });

  it("preparar anuncio desde el panel no llama a Claude", async () => {
    estado.admin.tablas.propiedades = [{ id: ID.casa, corredor_id: ID.deluxe, codigo: "DP-01", titulo: "Casa", estado: "activa" }];
    expect(await prepararAnuncioDeCasa(formulario({ casa: ID.casa }))).toMatchObject({ ok: false, error: expect.stringMatching(/energía|límite/i) });
    expect(cerebro.prepararAnuncio).not.toHaveBeenCalled();
  });

  it("mejorar una foto desde el panel no llama a OpenAI", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://sb.test");
    const url = `https://sb.test/storage/v1/object/public/fotos/${ID.deluxe}/${ID.casa}/originales/1.jpg`;
    estado.sesion!.supabase.tablas.propiedades[0].fotos = [{ url, orden: 1 }];
    expect(await mejorarFotoRedes(ID.casa, url)).toMatchObject({ ok: false, motivo: expect.stringMatching(/energía|límite/i) });
    vi.unstubAllEnvs();
    expect(fotos.mejorar).not.toHaveBeenCalled();
  });

  it("casa desde texto (armarCasaDesdeTexto) no llama a Claude", async () => {
    const r = await armarCasaDesdeTexto({ texto: "Casa en Escazú, 3 cuartos, $300.000", modo: "mejorar", mensajes: [], ficha: null, preguntadas: [] });
    expect(r.ok).toBe(false);
    expect(cerebro.casaDesdeTexto).not.toHaveBeenCalled();
  });

  it("mensaje a dueño (crearMensajesDueno) no llama a Claude", async () => {
    const r = await crearMensajesDueno("70000000-0000-4000-8000-000000000001");
    expect(r.ok).toBe(false);
    expect(cerebro.mensajesDueno).not.toHaveBeenCalled();
  });

  it("nota de voz del panel (transcribirNota) no llama a OpenAI", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-falsa");
    const f = new FormData();
    f.set("audio", new File([new Uint8Array(100)], "nota.webm", { type: "audio/webm" }));
    const r = await transcribirNota(f);
    expect(r.ok).toBe(false);
    expect(transcriptor).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("iniciar búsqueda de dueños (extensión) no arranca", async () => {
    const c = { ...corredor(), zonas_e24: ["escazu"], categoria_busqueda_e24: "x", precio_busqueda_min: null, precio_busqueda_max: null };
    const almacen = { corredor: async () => c, paginasDelDia: async () => 0, crearBusqueda: vi.fn() };
    const r = await iniciarBusqueda({ almacen: almacen as never, repo: depsFalsas().repo as never, cerebro: cerebro as never }, ID.deluxe);
    expect(r).toEqual({ ok: false, motivo: "sin_presupuesto" });
    expect(almacen.crearBusqueda).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------------------------------------------
describe("Imágenes apagadas por el superadmin (imagenes_activas = false) con energía de sobra", () => {
  it("puedeUsarImagenes bloquea", async () => {
    expect(await puedeUsarImagenes(depsFalsas() as never, { ...corredor(), imagenes_activas: false } as never)).toMatch(/apagadas/);
  });
  it("imagen desde Patty no llama a OpenAI", async () => {
    const r = await preguntarComoCorredor(depsFalsas() as never, supabaseFalso() as never, { ...corredor(), imagenes_activas: false } as never, [], "Hazme una imagen de una sala moderna", { ruta: "/panel/patty" });
    expect(r.ok).toBe(false);
    expect(fotos.generar).not.toHaveBeenCalled();
  });
});

describe("Con energía de sobra las funciones sí llaman a la IA (control de los dobles)", () => {
  it("mensaje a dueño llama a Claude una vez y suma el uso", async () => {
    const r = await crearMensajesDueno("70000000-0000-4000-8000-000000000001");
    expect(r.ok).toBe(true);
    expect(cerebro.mensajesDueno).toHaveBeenCalledTimes(1);
    expect(registrarUso).toHaveBeenCalledTimes(1);
  });
  it("agregar casa conversando llama a Claude", async () => {
    await accionesCasa.conversarCasa([{ autor: "corredor", texto: "Casa en Escazú de 3 cuartos" }], null);
    expect(cerebro.fichaConversada).toHaveBeenCalledTimes(1);
  });
  it("hayPresupuestoHoy da true", async () => {
    expect(await hayPresupuestoHoy(repo as never, corredor() as never)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Búsqueda de dueños desde la extensión: iniciarBusqueda mira el tope, pero la revisión con Haiku corre al final
// (terminarBusqueda, en after()) minutos después, sin volver a mirarlo. Si entretanto se llegó al tope (o el
// superadmin lo puso en 0), Haiku se llama igual: una llamada por candidato (hasta decenas).
describe("Búsqueda de dueños: revisión con Haiku al terminar", () => {
  function almacenCon(anuncios: ReturnType<typeof anunciosDePagina>) {
    const c = { ...corredor(), zonas_e24: ["escazu"], categoria_busqueda_e24: "x", precio_busqueda_min: null, precio_busqueda_max: null };
    const est = { recorrido: { paginas: 3 }, candidatos: anuncios.length, esperada: null };
    return {
      corredor: async () => c,
      busqueda: async () => JSON.parse(JSON.stringify(est)),
      anuncios: async () => anuncios,
      idsVistos: async () => new Set<string>(),
      bloqueados: async () => [],
      guardarLeads: vi.fn(async () => {}),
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

  it("control: con energía, Haiku revisa cada candidato", async () => {
    const a = leidos();
    expect(a.length).toBe(4);
    await terminarBusqueda({ almacen: almacenCon(a) as never, repo: repo as never, cerebro: cerebro as never }, ID.deluxe, "b1");
    expect(cerebro.clasificarAnuncio).toHaveBeenCalledTimes(4);
  });

  it.each(Object.entries(FRENOS))("arreglado: terminarBusqueda llama a Haiku con %s (no vuelve a mirar el tope)", async (_n, freno) => {
    Object.assign(presupuesto, freno);
    await terminarBusqueda({ almacen: almacenCon(leidos()) as never, repo: repo as never, cerebro: cerebro as never }, ID.deluxe, "b1");
    expect(cerebro.clasificarAnuncio).not.toHaveBeenCalled();
  });
});
