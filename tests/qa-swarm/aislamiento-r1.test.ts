// QA swarm, ronda 1: aislamiento multicliente.
// Cada acción del servidor que no tenía prueba de "otro corredor" en tests/acciones se prueba aquí con ids de otro
// corredor: no lee ni escribe nada ajeno. Además: /admin sin superadmin (404), esSuperadmin real (correo sin
// confirmar y DEMO_CORREO), la cookie "corredor" (elegirCorredor) contra la sesión real, la búsqueda de la extensión con
// la búsqueda de otro corredor y el sitio público (/api/sitio/<slug>) con una casa de otro corredor.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, NoEncontrado, estado, formulario, redirigeA, supabaseFalso, type SupabaseFalso } from "../acciones/entorno";

const espias = vi.hoisted(() => ({
  fusionarFotos: vi.fn(async () => {}),
  registrarUso: vi.fn(async () => {}),
  datosAgenda: vi.fn(async () => ({ horarios: [], bloqueos: [], citas: [] })),
  fichaDePropiedad: vi.fn(async () => ({ tipo: "texto", texto: "x" })),
  prepararAnuncio: vi.fn(async () => ({ consumo: null, mensajes: ["x"] })),
  crearVariante: vi.fn(async () => ({ ok: true })),
  /** Base que ve la sesión real (RLS) en la prueba de la cookie. */
  rls: null as unknown,
}));

vi.mock("next/navigation", () => import("../acciones/mocks/navegacion"));
vi.mock("next/cache", () => import("../acciones/mocks/cache"));
vi.mock("next/headers", () => import("../acciones/mocks/headers"));
vi.mock("next/server", () => import("../acciones/mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("../acciones/mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("../acciones/mocks/admin"));
vi.mock("@/lib/admin/superadmin", () => import("../acciones/mocks/superadmin"));
vi.mock("@/lib/supabase/servidor", () => ({ clienteConSesion: async () => espias.rls }));
vi.mock("@/lib/asistente/dependencias", async () => {
  const { estado: e } = await import("../acciones/entorno");
  const presupuesto = { gastoDia: 0, gastoMes: 0, topeDia: 10, topeMes: 150 };
  const dependenciasPara = vi.fn(() => ({
    repo: {
      presupuestoIA: async () => presupuesto,
      registrarUso: espias.registrarUso,
      fusionarFotos: espias.fusionarFotos,
      datosAgenda: espias.datosAgenda,
    },
    cerebro: {},
    whatsapp: {},
    registrar: vi.fn(),
    db: e.admin,
  }));
  return { dependenciasPara, dependencias: dependenciasPara, alertar: vi.fn(), esperarAlertas: async () => {}, crearMedios: () => ({}) };
});
vi.mock("@/lib/fichas/comando", () => ({ fichaDePropiedad: espias.fichaDePropiedad }));
vi.mock("@/lib/anuncios/preparar", () => ({ prepararAnuncio: espias.prepararAnuncio }));
vi.mock("@/lib/fotos/variantes", () => ({ crearVariante: espias.crearVariante, puedeUsarImagenes: async () => null, sinVariante: () => {}, MAX_VARIANTES: 4 }));

const panel = {
  ...(await import("@/app/panel/acciones")),
  ...(await import("@/app/panel/ajustes/acciones")),
  ...(await import("@/app/panel/conversaciones/acciones")),
  ...(await import("@/app/panel/duenos/acciones")),
};
const horario = { ...(await import("@/app/panel/agenda/horario/acciones")), ...(await import("@/app/panel/agenda/horario/dias")) };
const agenda = await import("@/app/panel/agenda/acciones");
const cerebro = await import("@/app/panel/cerebro/acciones");
const clientes = await import("@/app/panel/clientes/acciones");
const duenos = await import("@/app/panel/duenos/acciones");
const conocidos = await import("@/app/panel/duenos/corredores/acciones");
const casas = {
  ...(await import("@/app/panel/propiedades/nueva/acciones")),
  ...(await import("@/app/panel/propiedades/[id]/acciones")),
  ...(await import("@/app/panel/propiedades/[id]/redes/acciones")),
  ...(await import("@/app/panel/anuncios/preparar-acciones")),
};
const patty = await import("@/app/panel/patty-acciones");
const anuncios = await import("@/app/panel/anuncios/acciones");
const apartar = await import("@/app/panel/agenda/bloquear/acciones");
const admin = await import("@/app/admin/acciones");
const extension = await import("@/lib/encuentra24/extension");
const { crearAlmacenExtension } = await import("@/lib/encuentra24/datos");
const rutaVisita = await import("@/app/api/sitio/[slug]/visita/route");
const rutaHorarios = await import("@/app/api/sitio/[slug]/horarios/route");
const rutaCasas = await import("@/app/api/sitio/[slug]/casas/route");

const LEAD = "70000000-0000-4000-8000-000000000001";
const LEAD_AJENO = "70000000-0000-4000-8000-000000000002";
const FRANJA_AJENA = "80000000-0000-4000-8000-000000000002";
const BLOQUEO_AJENO = "81000000-0000-4000-8000-000000000002";
const SABER_AJENO = "82000000-0000-4000-8000-000000000002";
const CONOCIDO_AJENO = "83000000-0000-4000-8000-000000000002";
const ANUNCIO_AJENO = "85000000-0000-4000-8000-000000000002";
const BUSQUEDA_AJENA = "84000000-0000-4000-8000-000000000002";

const corredor = { id: ID.deluxe, activo: true, nombre: "Deluxe", zona_horaria: "America/Costa_Rica", marca: { nombre: "Deluxe", logoSobreProfundo: "logo.png" } };

function filas() {
  return {
    corredores: [
      { id: ID.deluxe, slug: "deluxe", nombre: "Deluxe", token_calendario: "t-deluxe", activo: true },
      { id: ID.otro, slug: "otro", nombre: "Otro", token_calendario: "t-otro", activo: true },
    ],
    leads_duenos: [
      { id: LEAD, corredor_id: ID.deluxe, titulo: "Casa propia", estado_contacto: "nuevo", propiedad_id: null },
      { id: LEAD_AJENO, corredor_id: ID.otro, titulo: "Casa ajena", estado_contacto: "nuevo", propiedad_id: null, anunciante_e24_id: "A9", nombre_anunciante: "Ajeno" },
    ],
    horarios_visitas: [{ id: FRANJA_AJENA, corredor_id: ID.otro, dia_semana: 1, hora_inicio: "08:00:00", hora_fin: "12:00:00" }],
    bloqueos_agenda: [{ id: BLOQUEO_AJENO, corredor_id: ID.otro, inicio: "2027-01-01T00:00:00Z", fin: "2027-01-02T00:00:00Z" }],
    conocimiento: [{ id: SABER_AJENO, corredor_id: ID.otro, tema: "x", respuesta: "y", estado: "activo" }],
    contactos: [{ id: ID.clienteAjeno, corredor_id: ID.otro, nombre: "Ajeno", busca: null }],
    corredores_bloqueados: [{ id: CONOCIDO_AJENO, corredor_id: ID.otro, nombre: "Corredor X", telefono: "+50688887777" }],
    propiedades: [
      { id: ID.casa, corredor_id: ID.deluxe, codigo: "DLX-001", titulo: "Casa propia", estado: "activa", zona: "Escazú", fotos: [{ url: "https://f/1.jpg", orden: 0 }] },
      { id: ID.casaAjena, corredor_id: ID.otro, codigo: "OTR-001", titulo: "Casa ajena", estado: "activa", zona: "Heredia", fotos: [{ url: "https://f/ajena.jpg", orden: 0 }] },
    ],
    extension_conexiones: [{ id: "x-ajena", corredor_id: ID.otro, token_hash: "h-otro", revocada_at: null }],
    google_conexiones: [{ corredor_id: ID.otro, correo: "otro@ejemplo.com" }],
    anuncios_e24: [{ id: ANUNCIO_AJENO, corredor_id: ID.otro, estado: "activo", vence_en: "2027-01-01" }],
  };
}

const escrituras = () => [...estado.sesion!.supabase.escrituras, ...estado.admin.escrituras];
/** Ninguna escritura toca una fila de otro corredor: si filtra o inserta, es con el id del propio. */
function soloPropias(db: SupabaseFalso[] = [estado.sesion!.supabase, estado.admin]) {
  for (const e of db.flatMap((d) => d.escrituras)) {
    for (const [c, v] of e.filtros) if (c === "corredor_id") expect(v, `${e.tabla} ${e.op}`).toBe(ID.deluxe);
    const vals = Array.isArray(e.valores) ? e.valores : e.valores ? [e.valores] : [];
    for (const v of vals as Record<string, unknown>[]) if ("corredor_id" in v) expect(v.corredor_id, `${e.tabla} ${e.op}`).toBe(ID.deluxe);
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: supabaseFalso(filas()) };
  estado.admin = supabaseFalso(filas());
  estado.superadmin = null;
});

describe("Panel: acciones sin prueba de otro corredor (con ids ajenos no tocan nada)", () => {
  it("moverDueno, descartarDueno y esCorredor con el dueño de otro corredor no escriben", async () => {
    const pedido = () => formulario({ lead: LEAD_AJENO, desde: "nuevo", estado: "contactado" });
    for (const accion of [duenos.moverDueno, duenos.descartarDueno, duenos.esCorredor]) expect(await accion(pedido())).toMatchObject({ ok: false, error: "No encontré ese dueño." });
    expect(estado.sesion!.supabase.tablas.leads_duenos.find((l) => l.id === LEAD_AJENO)).toMatchObject({ estado_contacto: "nuevo" });
    expect(estado.sesion!.supabase.tablas.corredores_bloqueados).toHaveLength(1);
    soloPropias();
  });

  it("quitarGoogle solo borra la conexión del propio corredor", async () => {
    expect(await panel.quitarGoogle()).toMatchObject({ ok: true });
    expect(estado.admin.tablas.google_conexiones).toEqual([{ corredor_id: ID.otro, correo: "otro@ejemplo.com" }]);
    soloPropias();
  });

  it("horario: apagar un día que solo tiene otro corredor no borra nada", async () => {
    expect(await horario.guardarDias(formulario({ dias: "1", cerrar: "si", seguro: "si", corredor_id: ID.otro }))).toMatchObject({ ok: true, aviso: "Ya estaba así." });
    expect(estado.sesion!.supabase.tablas.horarios_visitas).toHaveLength(1);
    expect(escrituras()).toEqual([]);
  });

  it("horario y agenda: guardarDias y bloquearDesdeAgenda ignoran un corredor_id metido en el formulario", async () => {
    expect(await horario.guardarDias(formulario({ dias: "2", desde0: "09:00", hasta0: "11:00", corredor_id: ID.otro }))).toMatchObject({ ok: true });
    expect(await agenda.bloquearDesdeAgenda(formulario({ fecha: "2030-02-01", rato: "todo", corredor_id: ID.otro }))).toMatchObject({ ok: true });
    expect(estado.sesion!.supabase.escrituras.map((e) => e.tabla)).toEqual(["horarios_visitas", "bloqueos_agenda"]);
    soloPropias();
  });

  it("horario: guardarReglasVisitas solo actualiza la fila del propio corredor", async () => {
    expect(await horario.guardarReglasVisitas(formulario({ duracion: "60", margen: "30", anticipacion: "3", horizonte: "14", id: ID.otro }))).toMatchObject({ ok: true });
    const e = estado.sesion!.supabase.escrituras;
    expect(e).toHaveLength(1);
    expect(e[0].filtros).toEqual([["id", ID.deluxe]]);
  });

  it("agenda: cambiarEnlaceCalendario solo cambia su token", async () => {
    expect(await agenda.cambiarEnlaceCalendario()).toMatchObject({ ok: true });
    soloPropias();
    expect(estado.admin.tablas.corredores.find((c) => c.id === ID.otro)!.token_calendario).toBe("t-otro");
    expect(estado.admin.tablas.corredores.find((c) => c.id === ID.deluxe)!.token_calendario).not.toBe("t-deluxe");
  });

  it("cerebro: archivar lo enseñado de otro corredor no lo archiva", async () => {
    expect(await cerebro.archivar(formulario({ id: SABER_AJENO }))).toMatchObject({ ok: false });
    expect(estado.sesion!.supabase.tablas.conocimiento[0].estado).toBe("activo");
    soloPropias();
  });

  it("clientes: guardarBusca en un cliente ajeno no lo cambia", async () => {
    expect(await clientes.guardarBusca(formulario({ cliente: ID.clienteAjeno, operacion: "venta", zonas: "Escazú" }))).toMatchObject({ ok: false });
    expect(estado.sesion!.supabase.tablas.contactos[0].busca).toBeNull();
    soloPropias();
  });

  it("dueños: pasarAMisCasas con un dueño ajeno no crea casa ni toca el dueño", async () => {
    expect(await duenos.pasarAMisCasas(formulario({ lead: LEAD_AJENO }))).toMatchObject({ ok: false, error: "No encontré ese dueño." });
    expect(escrituras()).toEqual([]);
  });

  it("dueños: desconectarExtension revoca solo las del propio y pedirCodigoExtension guarda el código del propio", async () => {
    await duenos.desconectarExtension();
    expect(estado.admin.tablas.extension_conexiones.find((x) => x.id === "x-ajena")!.revocada_at).toBeNull();
    const r = await duenos.pedirCodigoExtension({});
    expect(r.codigo).toBeTruthy();
    soloPropias();
  });

  it("corredores conocidos: quitarCorredor ajeno no borra; agregarCorredores ignora corredor_id del formulario", async () => {
    expect(await conocidos.quitarCorredor(formulario({ id: CONOCIDO_AJENO }))).toMatchObject({ ok: false });
    expect(estado.sesion!.supabase.tablas.corredores_bloqueados.some((x) => x.id === CONOCIDO_AJENO)).toBe(true);
    await conocidos.agregarCorredores(formulario({ lista: "Juan Pérez 8888 7777", corredor_id: ID.otro }));
    soloPropias();
  });

  it("casas: cambiar sus datos, las fotos, la ficha, el anuncio o una imagen con IA, con casa ajena, no hace nada", async () => {
    const foto = "https://f/ajena.jpg";
    const f = formulario({ id: ID.casaAjena, casa: ID.casaAjena, bloque: "precio", precio: "100000", seguro: "si", orden: JSON.stringify([foto]), urls: JSON.stringify([foto]), url: foto, variante: "https://f/v.jpg" });
    const acciones = [
      () => casas.guardarBloqueCasa(f),
      () => casas.completarCasa(f),
      () => casas.ordenarFotosCasa(f),
      () => casas.quitarFotosCasa(f),
      () => casas.quitarIlustrativa(f),
      () => casas.mandarFichaOEnlace(f),
      () => casas.prepararAnuncioDeCasa(f),
      () => casas.mejorarFotoRedes(ID.casaAjena, foto),
      () => casas.editarFotoRedes(ID.casaAjena, foto, { tipo: "quitar_objetos", que: "las cajas" }),
    ];
    for (const a of acciones) expect(await a()).toMatchObject({ ok: false });
    expect(escrituras().filter((e) => e.tabla !== "alertas")).toEqual([]);
    expect(espias.fichaDePropiedad).not.toHaveBeenCalled();
    expect(espias.prepararAnuncio).not.toHaveBeenCalled();
    expect(espias.crearVariante).not.toHaveBeenCalled();
    expect(espias.fusionarFotos).not.toHaveBeenCalled();
  });

  it("casas: crearCasa con corredor_id ajeno en el formulario la guarda en el propio", async () => {
    expect(await casas.crearCasa(formulario({ codigo: "DLX 9", titulo: "Nueva", tipo: "casa", operacion: "venta", zona: "Escazú", precio: "100.000", seguro: "si", corredor_id: ID.otro }))).toMatchObject({ ok: true });
    expect(estado.sesion!.supabase.escrituras).toHaveLength(1);
    expect(estado.sesion!.supabase.escrituras[0].valores).toMatchObject({ corredor_id: ID.deluxe, codigo: "DLX-9" });
    soloPropias();
  });

  it("casas: guardarBloqueCasa de la propia no deja cambiar corredor_id ni fotos desde el formulario", async () => {
    expect(await casas.guardarBloqueCasa(formulario({ id: ID.casa, bloque: "precio", precio: "100.000", seguro: "si", corredor_id: ID.otro, fotos: "[]" }))).toMatchObject({ ok: true });
    const e = estado.sesion!.supabase.escrituras[0];
    expect(e.valores).toMatchObject({ precio: 100000 });
    expect(e.valores).not.toHaveProperty("corredor_id");
    expect(e.valores).not.toHaveProperty("fotos");
    soloPropias();
  });

  it("Patty: marcaParaLamina usa el slug del propio corredor, nunca el de otro", async () => {
    const m = await patty.marcaParaLamina();
    expect(m.logo).toBe("/marca/deluxe/logo");
  });
});

describe("Panel: regresión de acciones con id (heurística: sin llamada con id ajeno en tests/acciones)", () => {
  it("anuncios: renovarAnuncio y cambiarVencimiento con anuncio ajeno no escriben", async () => {
    expect(await anuncios.renovarAnuncio(formulario({ id: ANUNCIO_AJENO }))).toMatchObject({ ok: false });
    expect(await anuncios.cambiarVencimiento(formulario({ id: ANUNCIO_AJENO, vence_en: "2027-02-01" }))).toMatchObject({ ok: false });
    expect(escrituras()).toEqual([]);
  });

  it("agenda: quitarBloqueoAgenda, deshacerApartadosPanel y guardarApartadosPanel(quitar) con bloqueo ajeno no lo borran", async () => {
    expect(await agenda.quitarBloqueoAgenda(formulario({ id: BLOQUEO_AJENO }))).toMatchObject({ ok: true, aviso: "Ese tiempo ya no estaba apartado." });
    await apartar.deshacerApartadosPanel([BLOQUEO_AJENO], []);
    await apartar.guardarApartadosPanel([], [BLOQUEO_AJENO]);
    expect(estado.sesion!.supabase.tablas.bloqueos_agenda).toHaveLength(1);
    soloPropias();
  });

  it("cerebro y clientes: responderDuda y guardarNotas con ids ajenos no cambian nada", async () => {
    expect(await cerebro.responderDuda(formulario({ id: SABER_AJENO, tema: "x", respuesta: "pisada" }))).toMatchObject({ ok: false });
    expect(await clientes.guardarNotas(formulario({ cliente: ID.clienteAjeno, notas: "pisada", nombre: "Pisado" }))).toMatchObject({ ok: false });
    expect(estado.sesion!.supabase.tablas.conocimiento[0].respuesta).toBe("y");
    expect(estado.sesion!.supabase.tablas.contactos[0].nombre).toBe("Ajeno");
    soloPropias();
  });
});

describe("Cookie 'corredor' contra la sesión real (RLS)", () => {
  it("elegirCorredor con el id de otro corredor no da acceso a él: la sesión sigue con el propio", async () => {
    const real = await vi.importActual<typeof import("@/lib/panel/sesion")>("@/lib/panel/sesion");
    // Con RLS el usuario solo ve su corredor.
    const rls = supabaseFalso({ corredores: [{ id: ID.deluxe, nombre: "Deluxe" }] });
    (rls as unknown as { auth: unknown }).auth = { getUser: async () => ({ data: { user: { id: ID.usuario, email: "patricia@ejemplo.com" } } }) };
    espias.rls = rls;
    await redirigeA(panel.elegirCorredor(formulario({ corredor: ID.otro })));
    const s = await real.sesionConCorredor();
    expect(s.corredor.id).toBe(ID.deluxe);
  });
});

describe("/admin: sin superadmin, 404 en las acciones sin prueba propia", () => {
  it("cambiarContrasena, quitarAcceso y suscribirAppWhatsApp responden 404 y no escriben", async () => {
    const f = formulario({ user_id: ID.usuario, contrasena: "una-clave-larga-123", corredor_id: ID.deluxe, id: ID.deluxe, waba: "123" });
    for (const a of [admin.cambiarContrasena, admin.quitarAcceso, admin.suscribirAppWhatsApp]) {
      await expect(a(f)).rejects.toBeInstanceOf(NoEncontrado);
    }
    expect(estado.admin.escrituras).toEqual([]);
    expect(estado.admin.contrasenas).toEqual([]);
  });
});

describe("esSuperadmin real", () => {
  const CONF = "2026-12-01T10:00:00Z";
  const real = () => vi.importActual<typeof import("@/lib/admin/superadmin")>("@/lib/admin/superadmin");

  beforeEach(() => {
    estado.admin = supabaseFalso({ superadmins: [{ correo: "dueno@ejemplo.com" }, { correo: "demo@ejemplo.com" }] });
  });

  it("rechaza correo no confirmado (null, vacío o ausente)", async () => {
    const { esSuperadmin } = await real();
    expect(await esSuperadmin({ email: "dueno@ejemplo.com", email_confirmed_at: null })).toBe(false);
    expect(await esSuperadmin({ email: "dueno@ejemplo.com", email_confirmed_at: "" })).toBe(false);
    expect(await esSuperadmin({ email: "dueno@ejemplo.com" })).toBe(false);
  });

  it("rechaza DEMO_CORREO aunque venga con mayúsculas o espacios (en el correo o en la variable)", async () => {
    vi.stubEnv("DEMO_CORREO", "  Demo@Ejemplo.COM ");
    const { esSuperadmin } = await real();
    expect(await esSuperadmin({ email: "demo@ejemplo.com", email_confirmed_at: CONF })).toBe(false);
    expect(await esSuperadmin({ email: " DEMO@ejemplo.com ", email_confirmed_at: CONF })).toBe(false);
    expect(await esSuperadmin({ email: "dueno@ejemplo.com", email_confirmed_at: CONF })).toBe(true);
  });

  it("sesionSuperadmin real: usuario sin confirmar → 404", async () => {
    const { sesionSuperadmin } = await real();
    const db = supabaseFalso();
    (db as unknown as { auth: unknown }).auth = { getUser: async () => ({ data: { user: { email: "dueno@ejemplo.com", email_confirmed_at: null } } }) };
    espias.rls = db;
    await expect(sesionSuperadmin()).rejects.toBeInstanceOf(NoEncontrado);
  });
});

describe("Extensión: búsqueda de otro corredor", () => {
  function deps() {
    const estadoBusqueda = { esperada: "https://www.encuentra24.com/x", recorrido: { paginas: 2 }, candidatos: 0 };
    estado.admin = supabaseFalso({
      busquedas_extension: [{ id: BUSQUEDA_AJENA, corredor_id: ID.otro, estado: estadoBusqueda }],
      busquedas_extension_anuncios: [{ busqueda_id: BUSQUEDA_AJENA, corredor_id: ID.otro, e24_id: "1", anuncio: { id: "1" } }],
      corredores: [{ id: ID.deluxe, activo: true, zonas_e24: [] }],
    });
    return { almacen: crearAlmacenExtension(estado.admin as never), repo: { registrarUso: espias.registrarUso }, cerebro: {} } as never;
  }

  it("detener, consultar, recibir página y terminar con la búsqueda ajena: no_encontrada y nada escrito", async () => {
    const d = deps();
    expect(await extension.detenerBusqueda(d, ID.deluxe, BUSQUEDA_AJENA)).toEqual({ ok: false, motivo: "no_encontrada" });
    expect(await extension.consultarBusqueda(d, ID.deluxe, BUSQUEDA_AJENA)).toEqual({ ok: false, motivo: "no_encontrada" });
    expect(await extension.recibirPagina(d, ID.deluxe, { busqueda: BUSQUEDA_AJENA, url: "https://www.encuentra24.com/x", html: "<html></html>" })).toEqual({
      ok: false,
      motivo: "no_encontrada",
    });
    expect(await extension.terminarBusqueda(d, ID.deluxe, BUSQUEDA_AJENA)).toBeUndefined();
    expect(estado.admin.escrituras).toEqual([]);
    expect(estado.admin.tablas.busquedas_extension_anuncios).toHaveLength(1);
  });
});

describe("Sitio público: casa de otro corredor por el slug de Deluxe", () => {
  const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
  const corredorSitio = (id: string, slug: string) => ({
    id,
    slug,
    nombre: slug,
    activo: true,
    zona_horaria: "America/Costa_Rica",
    whatsapp_numero: "+50660000000",
    duracion_visita_min: 60,
    margen_visitas_min: 30,
    anticipacion_min_horas: 3,
    horizonte_agenda_dias: 14,
  });

  beforeEach(() => {
    estado.admin = supabaseFalso({
      corredores: [corredorSitio(ID.deluxe, "deluxe"), corredorSitio(ID.otro, "otro")],
      propiedades: filas().propiedades,
    });
  });

  it("POST visita con la casa de otro corredor: 404, sin cliente, visita ni aviso", async () => {
    const req = new Request("https://x/api/sitio/deluxe/visita", {
      method: "POST",
      body: JSON.stringify({ casa: ID.casaAjena, inicio: "2030-02-01T15:00:00Z", nombre: "Ana", telefono: "88887777", acepta: true }),
    });
    const r = await rutaVisita.POST(req as never, params("deluxe"));
    expect(r.status).toBe(404);
    expect(estado.admin.escrituras).toEqual([]);
    expect(estado.admin.rpcs).toEqual([]);
  });

  it("GET horarios con casa ajena: lee solo la agenda del corredor del slug", async () => {
    const req = { nextUrl: new URL(`https://x/api/sitio/deluxe/horarios?casa=${ID.casaAjena}`) };
    const r = await rutaHorarios.GET(req as never, params("deluxe"));
    expect(r.status).toBe(200);
    expect(espias.datosAgenda).toHaveBeenCalledTimes(1);
    expect((espias.datosAgenda.mock.calls[0] as unknown[])[0]).toBe(ID.deluxe);
  });

  it("GET casas del slug deluxe nunca trae casas del otro corredor", async () => {
    const r = await rutaCasas.GET({} as never, params("deluxe"));
    const cuerpo = (await r.json()) as { casas: { id: string }[] };
    expect(cuerpo.casas.map((c) => c.id)).toEqual([ID.casa]);
  });
});
