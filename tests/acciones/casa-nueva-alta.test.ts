// Agregar una casa: guardarla, entender lo que se cuenta y leer un texto pegado (app/panel/propiedades/nueva/acciones.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ID, conAlertasReales, estado, formulario, supabaseFalso, type SupabaseFalso } from "./entorno";
import { dependenciasPara, presupuesto } from "./mocks/dependencias";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("next/server", () => import("./mocks/servidor-next"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));
vi.mock("@/lib/asistente/dependencias", () => import("./mocks/dependencias"));

const { completarCasa, contarCasa, crearCasa, leerTextoPegado } = await import("@/app/panel/propiedades/nueva/acciones");
const { RechazoModelo } = await import("@/lib/asistente/cerebro");

const casa = (extra: Record<string, unknown> = {}) => ({ id: ID.casa, corredor_id: ID.deluxe, codigo: "P-001", titulo: "Casa de piedra", tipo: "casa", operacion: "venta", precio: 450000, moneda: "USD", zona: "Escazú", url_e24: null, estado: "activa", ...extra });
const NUEVA = { operacion: "venta", tipo: "casa", zona: "Lindora", precio: "380 mil", moneda: "USD" };
const ENVIO = "11111111-2222-4333-8444-555555555555";

let db: SupabaseFalso;
const guardadas = () => db.escrituras.filter((e) => e.tabla === "propiedades" && e.op === "insert").map((e) => e.valores as Record<string, unknown>);

function preparar(activo = true) {
  db = conAlertasReales(supabaseFalso({ propiedades: [casa(), casa({ id: ID.casaAjena, corredor_id: ID.otro, codigo: "P-077", zona: "Lindora", precio: 380000 })], alertas: [] }));
  estado.sesion = { corredor: { id: ID.deluxe, activo, nombre: "Corredora Uno", nombre_asistente: "Patty" }, usuario: { id: ID.usuario, email: "corredora@ejemplo.com" }, supabase: db };
  estado.admin = db;
}

beforeEach(() => {
  preparar();
  dependenciasPara.mockClear();
  presupuesto.gastoMes = 0;
});

describe("guardar la casa nueva", () => {
  it("queda en oferta con el código que sigue y pasa a las fotos", async () => {
    expect(await crearCasa(formulario(NUEVA))).toEqual({ ok: true, aviso: "Guardada: Casa en Lindora (P-002).", ir: "/panel/propiedades/nueva?lista=nuevo-2" });
    expect(guardadas()).toMatchObject([{ corredor_id: ID.deluxe, codigo: "P-002", titulo: "Casa en Lindora", precio: 380000, estado: "activa", canton: "Santa Ana" }]);
  });

  it("el corredor sale de la sesión, no del formulario, y las casas de otro corredor no cuentan", async () => {
    // P-077 (de otro corredor) tiene la misma zona y el mismo precio: ni le da el código ni se le nombra.
    const r = await crearCasa(formulario({ ...NUEVA, corredor_id: ID.otro, id: ID.casaAjena }));
    expect(r).toMatchObject({ ok: true });
    expect(guardadas()).toMatchObject([{ corredor_id: ID.deluxe, codigo: "P-002" }]);
    expect(guardadas()[0]).not.toHaveProperty("id");
  });

  it("sin precio se guarda pausada y dice qué le falta", async () => {
    expect(await crearCasa(formulario({ operacion: "venta", tipo: "lote", zona: "Lindora", moneda: "USD" }))).toMatchObject({ ok: true, aviso: "Guardada y pausada (P-002): le falta el precio." });
    expect(guardadas()).toMatchObject([{ estado: "inactiva", precio: null }]);
  });

  it("un error dice en qué campo está y no guarda nada", async () => {
    expect(await crearCasa(formulario({ ...NUEVA, tipo: "" }))).toMatchObject({ ok: false, campo: "tipo" });
    expect(await crearCasa(formulario({ ...NUEVA, precio: "450" }))).toMatchObject({ ok: false, campo: "precio" });
    expect(await crearCasa(formulario({ ...NUEVA, codigo: "DP-AB12CD" }))).toMatchObject({ ok: false, campo: "codigo", error: expect.stringContaining("tu sitio") });
    expect(guardadas()).toEqual([]);
  });

  it("un precio raro se pregunta, salvo que ya lo haya confirmado al contarla", async () => {
    const raro = { ...NUEVA, precio: "15.000" };
    expect(await crearCasa(formulario(raro))).toMatchObject({ ok: false, campo: "precio", seguir: "Sí, es el precio" });
    expect(await crearCasa(formulario({ ...raro, precio_seguro: "16000" }))).toMatchObject({ ok: false });
    expect(guardadas()).toEqual([]);
    expect(await crearCasa(formulario({ ...raro, precio_seguro: "15000" }))).toMatchObject({ ok: true });
    expect(await crearCasa(formulario({ ...raro, zona: "Escazú", seguro: "si" }))).toMatchObject({ ok: true });
    expect(guardadas()).toHaveLength(2);
  });

  it("una que parece repetida se pregunta, con el enlace para verla", async () => {
    const igual = { ...NUEVA, zona: "escazu", precio: "450.000" };
    expect(await crearCasa(formulario(igual))).toEqual({
      ok: false,
      error: "Ya tienes una igual: «Casa de piedra» (P-001).",
      seguir: "Guardarla de todas formas",
      enlace: { href: `/panel/propiedades/${ID.casa}`, texto: "Ver P-001" },
    });
    expect(guardadas()).toEqual([]);
    expect(await crearCasa(formulario({ ...igual, seguro: "si" }))).toMatchObject({ ok: true });
  });

  it("un doble toque la guarda una sola vez", async () => {
    const [uno, dos] = await Promise.all([crearCasa(formulario({ ...NUEVA, envio: ENVIO })), crearCasa(formulario({ ...NUEVA, envio: ENVIO }))]);
    expect([uno, dos]).toMatchObject([{ ok: true, aviso: expect.stringContaining("Guardada") }, { ok: true, aviso: "Ya estaba guardada." }]);
    expect(guardadas()).toHaveLength(1);
  });

  it("si otra tomó el código, prueba con el siguiente; si lo escribió la persona, se lo dice", async () => {
    db.errorEn.propiedades = { code: "23505" };
    expect(await crearCasa(formulario(NUEVA))).toMatchObject({ ok: true });
    expect(guardadas()).toMatchObject([{ codigo: "P-003" }]);
    db.errorEn.propiedades = { code: "23505" };
    expect(await crearCasa(formulario({ ...NUEVA, zona: "Atenas", codigo: "casa-7" }))).toEqual({ ok: false, error: "Ya tienes otra casa con ese código.", campo: "codigo" });
  });

  it("si la base falla, se puede volver a intentar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.errorEn.propiedades = { code: "57014" };
    expect(await crearCasa(formulario({ ...NUEVA, envio: ENVIO }))).toMatchObject({ ok: false, error: expect.stringContaining("sigue aquí") });
    expect(db.tablas.alertas).toEqual([]);
    expect(await crearCasa(formulario({ ...NUEVA, envio: ENVIO }))).toMatchObject({ ok: true, aviso: expect.stringContaining("Guardada") });
  });
});

describe("completar una que quedó pausada", () => {
  const PAUSADA = "00000000-0000-4000-8000-0000000000f1";
  const completar = (datos: Record<string, string>, id = PAUSADA) => completarCasa(formulario({ id, bloque: "precio", ...datos }));
  const cual = (id = PAUSADA) => db.tablas.propiedades!.find((p) => p.id === id)!;
  const pausada = (extra: Record<string, unknown> = {}) => casa({ id: PAUSADA, codigo: "P-010", titulo: "Casa en Lindora", zona: "Lindora", canton: "Santa Ana", precio: null, estado: "inactiva", ...extra });

  it("con lo que le faltaba queda en oferta, y deshacer le quita las dos cosas", async () => {
    db.tablas.propiedades!.push(pausada());
    const r = await completar({ precio: "380 mil", moneda: "USD" });
    expect(r).toMatchObject({ ok: true, aviso: "Precio: $380.000. Ya está en oferta." });
    expect(cual()).toMatchObject({ precio: 380000, estado: "activa" });
    expect(await completarCasa(formulario(r.ok ? r.deshacer! : {}))).toMatchObject({ ok: true, aviso: "Listo, quedó como estaba." });
    expect(cual()).toMatchObject({ precio: null, estado: "inactiva" });
  });

  it("si todavía le falta algo sigue pausada, y lo dice", async () => {
    db.tablas.propiedades!.push(pausada({ zona: null, canton: null }));
    expect(await completar({ precio: "380 mil", moneda: "USD" })).toMatchObject({ ok: true, aviso: "Precio: $380.000. Sigue pausada: le falta la zona." });
    expect(cual()).toMatchObject({ precio: 380000, estado: "inactiva" });
  });

  it("la que se dejó en pausa a propósito sigue en pausa al cambiarle otro dato", async () => {
    db.tablas.propiedades!.push(pausada({ precio: 380000 }));
    expect(await completarCasa(formulario({ id: PAUSADA, bloque: "medidas", habitaciones: "3" }))).toMatchObject({ ok: true, aviso: "Guardado." });
    expect(cual()).toMatchObject({ habitaciones: 3, estado: "inactiva" });
  });

  it("el dato y la oferta se guardan juntos: si la base falla, no queda a medias ni dice que guardó", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.tablas.propiedades!.push(pausada());
    db.errorEn.propiedades = { code: "57014" };
    expect(await completar({ precio: "380 mil", moneda: "USD" })).toMatchObject({ ok: false, error: expect.stringContaining("sigue aquí") });
    expect(cual()).toMatchObject({ precio: null, estado: "inactiva" });
    db.escrituras.length = 0;
    expect(await completar({ precio: "380 mil", moneda: "USD" })).toMatchObject({ ok: true });
    expect(db.escrituras.filter((e) => e.tabla === "propiedades")).toMatchObject([{ op: "update", valores: { precio: 380000, estado: "activa" } }]);
  });

  it("guardar sin cambiar nada recuerda lo que le falta", async () => {
    db.tablas.propiedades!.push(pausada());
    expect(await completar({ moneda: "USD" })).toMatchObject({ ok: true, aviso: "No había cambios. Sigue pausada: le falta el precio." });
  });

  it("un dato que no se puede guardar no la pone en oferta", async () => {
    db.tablas.propiedades!.push(pausada());
    expect(await completar({ precio: "380", moneda: "USD" })).toMatchObject({ ok: false, campo: "precio" });
    expect(cual()).toMatchObject({ precio: null, estado: "inactiva" });
  });

  it("no le cambia el estado a una que ya se vendió", async () => {
    db.tablas.propiedades!.push(pausada({ estado: "vendida" }));
    expect(await completar({ precio: "380 mil", moneda: "USD" })).toMatchObject({ ok: true, aviso: "Precio: $380.000." });
    expect(cual()).toMatchObject({ estado: "vendida" });
  });

  it("con la casa de otro corredor no hace nada", async () => {
    const antes = { ...cual(ID.casaAjena) };
    expect(await completar({ precio: "1 millón", moneda: "USD" }, ID.casaAjena)).toEqual({ ok: false, error: "No encontré esa casa." });
    expect(cual(ID.casaAjena)).toEqual(antes);
    expect(db.escrituras).toEqual([]);
  });
});

const consumo = { tokensEntrada: 900, tokensSalida: 120, costoUsd: 0.004 };
/** Dependencias con una IA de mentira, para ver qué se le pide y qué se anota. */
function conCerebro(cerebro: Record<string, unknown>) {
  const registrarUso = vi.fn(async () => {});
  dependenciasPara.mockReturnValueOnce({ repo: { presupuestoIA: async () => presupuesto, registrarUso }, cerebro, registrar: vi.fn() } as never);
  return registrarUso;
}
const dicho = (texto: string) => [{ autor: "corredor", texto }];

describe("entender lo que se cuenta", () => {
  it("la demostración la contesta el código: ni IA ni gasto", async () => {
    preparar(false);
    const r = await contarCasa({ lineas: dicho("casa en venta en Escazú, 450 mil, 3 cuartos"), casa: {}, pregunta: null });
    expect(r).toMatchObject({ ok: true, como: "demo", ficha: { tipo: "casa", operacion: "venta", zona: "Escazú", precio: 450000, habitaciones: 3 } });
    expect(dependenciasPara).not.toHaveBeenCalled();
    expect(db.escrituras).toEqual([]);
  });

  it("con la IA: recibe la ficha y la conversación limpias, y su gasto se anota", async () => {
    const fichaConversada = vi.fn(async () => ({ ficha: { tipo: "casa", zona: "Escazú", precio: -5, corredor_id: "x" }, pregunta: null, consumo }));
    const registrarUso = conCerebro({ fichaConversada });
    const r = await contarCasa({ lineas: [{ autor: "otro", texto: 5 }, ...dicho("tiene 3 cuartos")], casa: { tipo: "castillo", habitaciones: 2 }, pregunta: "zona" });
    expect(r).toMatchObject({ ok: true, como: "ia", ficha: { tipo: "casa", zona: "Escazú", precio: null } });
    expect(fichaConversada).toHaveBeenCalledWith(expect.anything(), dicho("tiene 3 cuartos"), expect.objectContaining({ tipo: null, habitaciones: 2 }));
    expect(registrarUso).toHaveBeenCalledWith(ID.deluxe, { llamadasClaude: 1, tokensEntrada: 900, tokensSalida: 120, costoClaudeUsd: 0.004 });
  });

  it("sin energía no se llama a la IA: lo entiende el código y se dice", async () => {
    presupuesto.gastoMes = 1000;
    const fichaConversada = vi.fn();
    conCerebro({ fichaConversada });
    expect(await contarCasa({ lineas: dicho("lote en Atenas"), casa: {}, pregunta: null })).toMatchObject({ ok: true, como: "sin_energia", ficha: { tipo: "lote", zona: "Atenas" } });
    expect(fichaConversada).not.toHaveBeenCalled();
  });

  it("sin IA, lo que contesta a «¿400 de qué?» va con su número, y un número raro no cuenta", async () => {
    preparar(false);
    const casa = { tipo: "casa", operacion: "venta", zona: "Escazú", precio: 450000, moneda: "USD" };
    const pide = (numero: unknown) => contarCasa({ lineas: dicho("la cuota de mantenimiento"), casa, pregunta: "descripcion", numero });
    expect(await pide("400")).toMatchObject({ ok: true, como: "demo", ficha: { descripcion: "Cuota de mantenimiento: 400." } });
    expect(await pide("<script>")).toMatchObject({ ficha: { descripcion: "La cuota de mantenimiento" } });
  });

  it("si falla, lo dice para volver a intentar; una respuesta rechazada también suma su gasto", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const registrarUso = conCerebro({ fichaConversada: async () => Promise.reject(new RechazoModelo(consumo as never)) });
    expect(await contarCasa({ lineas: dicho("hola"), casa: {}, pregunta: null })).toEqual({ ok: false, motivo: "No te entendí bien esta vez. ¿Me lo repites?" });
    expect(registrarUso).toHaveBeenCalledTimes(1);
  });

  it("frena una ráfaga y un pedido vacío", async () => {
    db.tablas.alertas = Array.from({ length: 12 }, (_, i) => ({ clave: `casa_nueva:${ID.deluxe}:${i}` }));
    conCerebro({ fichaConversada: vi.fn() });
    expect(await contarCasa({ lineas: dicho("hola"), casa: {}, pregunta: null })).toMatchObject({ ok: false, motivo: expect.stringContaining("Vas muy rápido") });
    expect(await contarCasa({ lineas: "x", casa: null, pregunta: null })).toMatchObject({ ok: false });
    expect(await contarCasa({ lineas: [{ autor: "asistente", texto: "¿Qué es?" }], casa: null, pregunta: null })).toMatchObject({ ok: false });
  });
});

describe("leer un texto pegado", () => {
  const texto = "Se vende casa en Escazú, 3 cuartos, $450.000.\n\n\n\nMás en https://www.encuentra24.com/costa-rica-es/casa/123.";

  it("en la demostración queda el texto como vino, con lo que se reconoce", async () => {
    preparar(false);
    expect(await leerTextoPegado({ texto, modo: "mejorar", casa: {} })).toMatchObject({
      ok: true,
      como: "demo",
      duda: null,
      ficha: { tipo: "casa", precio: 450000, url_e24: "https://www.encuentra24.com/costa-rica-es/casa/123", descripcion: "Se vende casa en Escazú, 3 cuartos, $450.000.\n\nMás en https://www.encuentra24.com/costa-rica-es/casa/123." },
    });
    expect(dependenciasPara).not.toHaveBeenCalled();
  });

  it("con la IA: «tal cual» no le cambia una palabra y lo que no cuadra se pregunta", async () => {
    const textos = { titulo_es: "Casa en Escazú", titulo_en: "", descripcion_es: "Otra redacción.", descripcion_en: "", destacados_es: [], destacados_en: [] };
    const casaDesdeTexto = vi.fn(async () => ({ ficha: { tipo: "casa", operacion: "venta" }, textos, dudas: ["¿Son 3 o 4 cuartos?"], consumo }));
    const registrarUso = conCerebro({ casaDesdeTexto });
    const r = await leerTextoPegado({ texto, modo: "tal_cual", casa: { zona: "Escazú" } });
    expect(r).toMatchObject({ ok: true, como: "ia", duda: "¿Son 3 o 4 cuartos?", ficha: { titulo: "Casa en Escazú", descripcion: expect.stringContaining("Se vende casa en Escazú, 3 cuartos") } });
    expect(casaDesdeTexto).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ modo: "tal_cual", actual: expect.objectContaining({ zona: "Escazú" }) }));
    expect(registrarUso).toHaveBeenCalledTimes(1);
  });

  it("con muy poco texto no gasta: lo dice", async () => {
    expect(await leerTextoPegado({ texto: " casa ", modo: "mejorar", casa: {} })).toMatchObject({ ok: false });
    expect(dependenciasPara).not.toHaveBeenCalled();
  });
});
