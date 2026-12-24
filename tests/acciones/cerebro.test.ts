import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resultado } from "@/lib/panel/resultado";
import { ID, estado, formulario, supabaseFalso } from "./entorno";

// Lo que se le enseña al Cerebro: se limpia en el servidor (sin caracteres de dirección ni de control), se topa (tema 200,
// respuesta 2.000) y, si pasa, se dice; no reemplaza nada sin preguntar, todo se deshace y solo escribe en el corredor de la sesión.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const acciones = await import("@/app/panel/cerebro/acciones");
// La zona de una casa se contesta con la misma acción de Mis casas: también se deshace desde aquí.
const { confirmarDondeQueda, deshacerDondeQueda } = await import("@/app/panel/propiedades/(lista)/acciones");

const corredor = { id: ID.deluxe, activo: true, nombre: "Deluxe", nombre_asistente: "Patty" };
const DUDA_PROPIA = "80000000-0000-4000-8000-000000000001";
const DUDA_AJENA = "80000000-0000-4000-8000-000000000002";
const SABIDA = "80000000-0000-4000-8000-000000000003";
const ANTES = "2026-11-01T15:00:00.000Z";
const u = (...cs: number[]) => String.fromCodePoint(...cs);
const filas = () => estado.sesion!.supabase.tablas.conocimiento!;
const fila = (id: string) => filas().find((f) => f.id === id)!;
const escrituras = () => estado.sesion!.supabase.escrituras;
/** Lo que haría el botón «Deshacer» del aviso. */
const deshacer = (r: Resultado) => acciones.deshacerCambio(formulario((r as { deshacer: Record<string, string> }).deshacer));

beforeEach(() => {
  estado.sesion = {
    corredor,
    usuario: { id: ID.usuario, email: "patricia@ejemplo.com" },
    supabase: supabaseFalso({
      conocimiento: [
        { id: DUDA_PROPIA, corredor_id: ID.deluxe, tema: "¿Hay piscina?", respuesta: null, estado: "pendiente", updated_at: ANTES },
        { id: DUDA_AJENA, corredor_id: ID.otro, tema: "¿Hay piscina?", respuesta: null, estado: "pendiente", updated_at: ANTES },
        { id: SABIDA, corredor_id: ID.deluxe, tema: "Parqueo", respuesta: "Dos espacios.", estado: "activo", updated_at: ANTES },
      ],
    }),
  };
});

describe("Enseñarle algo al Cerebro", () => {
  it("quita los caracteres de dirección y de control, y deja tildes, ñ, emojis y saltos de línea", async () => {
    const familia = `${u(0x1f468)}${u(0x200d)}${u(0x1f469)}${u(0x200d)}${u(0x1f467)}`;
    const r = await acciones.ensenar(formulario({ tema: `Mascotas${u(0x202e)}`, respuesta: `Sí, ñandú ${familia}\n${u(0x1f1e8, 0x1f1f7)} bienvenidos${u(0x2066)}${u(0x0007)}` }));
    expect(r).toMatchObject({ ok: true, aviso: "Listo, ya lo sabe." });
    expect(filas()).toContainEqual(
      expect.objectContaining({ corredor_id: ID.deluxe, tema: "Mascotas", respuesta: `Sí, ñandú ${familia}\n${u(0x1f1e8, 0x1f1f7)} bienvenidos` }),
    );
  });

  it("un tema de más de 200 letras o una respuesta de más de 2.000 avisa junto a su campo y no guarda nada", async () => {
    expect(await acciones.ensenar(formulario({ tema: "t".repeat(201), respuesta: "ok" }))).toEqual({
      ok: false,
      error: "El tema es muy largo: hasta 200 letras (tiene 201).",
      campo: "tema",
    });
    expect(await acciones.ensenar(formulario({ tema: "tema", respuesta: "r".repeat(2001) }))).toEqual({
      ok: false,
      error: "La respuesta es muy larga: hasta 2.000 letras (tiene 2.001).",
      campo: "respuesta",
    });
    expect(escrituras()).toEqual([]);
  });

  it("justo en el tope sí se guarda, completo (no se corta)", async () => {
    await acciones.ensenar(formulario({ tema: "t".repeat(200), respuesta: "r".repeat(2000) }));
    const nueva = filas().at(-1)!;
    expect((nueva.tema as string).length).toBe(200);
    expect((nueva.respuesta as string).length).toBe(2000);
  });

  it("solo con caracteres invisibles cuenta como vacío", async () => {
    const r = await acciones.ensenar(formulario({ tema: `${u(0x202e)}${u(0x200b)}`, respuesta: "algo" }));
    expect(r).toEqual({ ok: false, error: "Escribe el tema y la respuesta.", campo: "tema" });
    expect(escrituras()).toEqual([]);
  });

  it("si ya sabía otra cosa de ese tema dice cuál y pregunta; con «sí» la cambia y se puede deshacer", async () => {
    const pedido = { tema: "parqueo", respuesta: "Tres espacios." };
    const duda = await acciones.ensenar(formulario(pedido));
    expect(duda).toMatchObject({ ok: false, seguir: expect.any(String) });
    expect((duda as { error: string }).error).toContain("«Dos espacios.»");
    expect(escrituras()).toEqual([]);

    const r = await acciones.ensenar(formulario({ ...pedido, seguro: "si" }));
    expect(r).toMatchObject({ ok: true });
    expect(fila(SABIDA).respuesta).toBe("Tres espacios.");
    expect(await deshacer(r)).toMatchObject({ ok: true });
    expect(fila(SABIDA)).toMatchObject({ respuesta: "Dos espacios.", estado: "activo", updated_at: ANTES });
  });

  it("los datos del dueño de una casa no se guardan", async () => {
    const r = await acciones.ensenar(formulario({ tema: "Dueño de Villa Lindora", respuesta: "Su teléfono es 8888-8888" }));
    expect(r).toMatchObject({ ok: false, campo: "respuesta" });
    expect(escrituras()).toEqual([]);
  });
});

describe("Responder una duda", () => {
  it("limpia la respuesta y solo cambia la duda del propio corredor", async () => {
    const r = await acciones.responderDuda(formulario({ id: DUDA_PROPIA, respuesta: `Sí hay${u(0x202e)} piscina` }));
    expect(r).toMatchObject({ ok: true, aviso: "Listo, ya lo sabe." });
    expect(fila(DUDA_PROPIA)).toMatchObject({ respuesta: "Sí hay piscina", estado: "activo" });
    expect(fila(DUDA_AJENA)).toMatchObject({ respuesta: null, estado: "pendiente" });
    await deshacer(r);
    expect(fila(DUDA_PROPIA)).toMatchObject({ respuesta: null, estado: "pendiente" });
  });

  it("con la duda de otro corredor no hace nada", async () => {
    const r = await acciones.responderDuda(formulario({ id: DUDA_AJENA, respuesta: "Sí hay piscina" }));
    expect(r).toMatchObject({ ok: false });
    expect(fila(DUDA_AJENA)).toMatchObject({ respuesta: null, estado: "pendiente", corredor_id: ID.otro });
    expect(escrituras()).toEqual([]);
  });

  it("una respuesta de más de 2.000 letras avisa y no guarda; vacía, también", async () => {
    const larga = await acciones.responderDuda(formulario({ id: DUDA_PROPIA, respuesta: "r".repeat(2001) }));
    expect(larga).toMatchObject({ ok: false, campo: "respuesta", error: expect.stringMatching(/^La respuesta es muy larga/) });
    expect(await acciones.responderDuda(formulario({ id: DUDA_PROPIA, respuesta: "  " }))).toEqual({ ok: false, error: "Escribe la respuesta.", campo: "respuesta" });
    expect(escrituras()).toEqual([]);
  });

  it("cambia el tema y la respuesta de algo que ya sabe", async () => {
    const r = await acciones.responderDuda(formulario({ id: SABIDA, tema: "Parqueo de visitas", respuesta: "Tres espacios." }));
    expect(r).toMatchObject({ ok: true });
    expect(fila(SABIDA)).toMatchObject({ tema: "Parqueo de visitas", respuesta: "Tres espacios.", estado: "activo" });
  });
});

describe("Olvidar, volver a usar y deshacer", () => {
  it("olvidar deja la fila guardada, y «Deshacer» la vuelve a poner en uso", async () => {
    const r = await acciones.archivar(formulario({ id: SABIDA }));
    expect(r).toMatchObject({ ok: true });
    expect(fila(SABIDA)).toMatchObject({ estado: "archivado", respuesta: "Dos espacios." });
    await deshacer(r);
    expect(fila(SABIDA)).toMatchObject({ estado: "activo", updated_at: ANTES });
  });

  it("lo olvidado se vuelve a usar", async () => {
    await acciones.archivar(formulario({ id: SABIDA }));
    expect(await acciones.volverAUsarlo(formulario({ id: SABIDA }))).toMatchObject({ ok: true });
    expect(fila(SABIDA).estado).toBe("activo");
  });

  it("con lo de otro corredor no hace nada", async () => {
    expect(await acciones.archivar(formulario({ id: DUDA_AJENA }))).toMatchObject({ ok: false });
    expect(await acciones.volverAUsarlo(formulario({ id: DUDA_AJENA }))).toMatchObject({ ok: false });
    await acciones.deshacerCambio(formulario({ filas: JSON.stringify([{ id: DUDA_AJENA, tema: "x", respuesta: "pisada", estado: "activo", updated_at: ANTES }]) }));
    expect(fila(DUDA_AJENA)).toMatchObject({ tema: "¿Hay piscina?", respuesta: null, estado: "pendiente" });
    for (const e of escrituras()) expect(e.filtros).toContainEqual(["corredor_id", ID.deluxe]);
  });

  it("deshacer con algo que no cuadra no escribe", async () => {
    expect(await acciones.deshacerCambio(formulario({ filas: "[{}]" }))).toMatchObject({ ok: false });
    expect(await acciones.deshacerCambio(formulario({}))).toMatchObject({ ok: false });
    expect(escrituras()).toEqual([]);
  });
});

describe("¿Dónde queda esta casa?", () => {
  const PREGUNTA = "80000000-0000-4000-8000-000000000009";
  beforeEach(() => {
    // Lo que hace falta para «Deshacer» sale firmado con la clave del backend.
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clave de mentira para la prueba");
    const t = estado.sesion!.supabase.tablas;
    const casa = { codigo: "DP-000001", titulo: "Villa", zona: null, provincia: null, canton: null, distrito: null };
    t.propiedades = [
      { id: ID.casa, corredor_id: ID.deluxe, ...casa },
      { id: ID.casaAjena, corredor_id: ID.otro, ...casa },
    ];
    t.conocimiento!.push({ id: PREGUNTA, corredor_id: ID.deluxe, tema: "Ubicación DP-000001: ¿dónde queda «Villa»? El sitio dice «nada».", respuesta: null, estado: "pendiente", updated_at: ANTES });
    return () => vi.unstubAllEnvs();
  });

  it("guarda la zona en la casa y la pregunta queda contestada; con «Deshacer», vuelve a estar entre las preguntas", async () => {
    const r = await confirmarDondeQueda(formulario({ casa: ID.casa, zona: "escazu" }));
    expect(r).toMatchObject({ ok: true });
    expect(estado.sesion!.supabase.tablas.propiedades![0]).toMatchObject({ zona: "Escazú" });
    expect(fila(PREGUNTA)).toMatchObject({ respuesta: "Escazú", estado: "activo" });
    expect(await deshacerDondeQueda(formulario((r as { deshacer: Record<string, string> }).deshacer))).toMatchObject({ ok: true });
    expect(estado.sesion!.supabase.tablas.propiedades![0]).toMatchObject({ zona: null });
    expect(fila(PREGUNTA)).toMatchObject({ respuesta: null, estado: "pendiente" });
  });

  it("con la casa de otro corredor, o sin zona, no escribe nada", async () => {
    expect(await confirmarDondeQueda(formulario({ casa: ID.casaAjena, zona: "Escazú" }))).toMatchObject({ ok: false });
    expect(await confirmarDondeQueda(formulario({ casa: ID.casa, zona: " " }))).toEqual({ ok: false, error: "Elige la zona.", campo: "zona" });
    expect(escrituras()).toEqual([]);
  });

  it("no se puede contestar con texto libre como si fuera una pregunta cualquiera", async () => {
    expect(await acciones.responderDuda(formulario({ id: PREGUNTA, respuesta: "por el parque" }))).toMatchObject({ ok: false, enlace: { href: "/panel/propiedades" } });
    expect(escrituras()).toEqual([]);
  });
});

it("si la base falla lo dice, no pierde nada y al registro no va lo que se escribió", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  estado.sesion!.supabase.errorEn.conocimiento = { code: "57014", message: "falló con: Tres espacios privados" };
  const r = await acciones.ensenar(formulario({ tema: "Bodega", respuesta: "Tres espacios privados" }));
  expect(r).toMatchObject({ ok: false });
  const registrado = error.mock.calls.map((c) => String(c[0])).join("\n");
  expect(registrado).toContain("error_cerebro");
  expect(registrado).not.toContain("privados");
  error.mockRestore();
});

it("sin sesión manda a entrar y no escribe", async () => {
  const db = estado.sesion!.supabase;
  estado.sesion = null;
  await expect(acciones.ensenar(formulario({ tema: "Bodega", respuesta: "Sí" }))).rejects.toMatchObject({ url: "/entrar" });
  await expect(acciones.archivar(formulario({ id: SABIDA }))).rejects.toMatchObject({ url: "/entrar" });
  expect(db.escrituras).toEqual([]);
});
