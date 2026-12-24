import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { estado, formulario, ID, redirigeA, supabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

import {
  cambiarSola,
  guardarBusqueda,
  guardarComision,
  guardarContacto,
  guardarHoraPlan,
  guardarNombre,
  guardarTemas,
  guardarTono,
  mandarPrueba,
  quitarGoogle,
} from "@/app/panel/ajustes/acciones";
import { aFormulario, type Resultado } from "@/lib/panel/resultado";

const propio = () => ({
  id: ID.deluxe,
  nombre: "Deluxe Properties",
  nombre_contacto: "Patricia",
  nombre_asistente: "Patty",
  tono: "De usted, sin emojis.",
  reglas_escalamiento: ["negociación de precio", "quejas"],
  respuesta_automatica: false,
  comision_pct: 5,
  hora_plan_dia: "07:00:00",
  zonas_e24: ["san-jose-provincia-escazu"],
  precio_busqueda_min: 250000,
  precio_busqueda_max: null as number | null,
  activo: true,
  whatsapp_phone_number_id: "100200300",
});
const ajeno = () => ({
  id: ID.otro,
  nombre: "Otro",
  nombre_contacto: "Otra persona",
  nombre_asistente: "Ana",
  tono: "De tú.",
  reglas_escalamiento: ["comisiones"],
  respuesta_automatica: false,
  comision_pct: 3,
  hora_plan_dia: "09:00:00",
  zonas_e24: ["heredia-provincia-belen"],
  precio_busqueda_min: null,
  precio_busqueda_max: 100000,
});

let db: ReturnType<typeof supabaseFalso>;
const fila = (id = ID.deluxe) => db.tablas.corredores!.find((c) => c.id === id)!;

function entrar(cambios: Record<string, unknown> = {}) {
  db = supabaseFalso({ corredores: [{ ...propio(), ...cambios }, ajeno()] });
  // La sesión trae una copia, como la base de verdad: lo que cambie la acción no le cambia lo leído antes.
  estado.sesion = { supabase: db, corredor: { ...propio(), ...cambios }, usuario: { id: ID.usuario, email: "patricia@ejemplo.test" } };
}

function varios(campos: Record<string, string>, temas: string[]): FormData {
  const f = formulario(campos);
  for (const t of temas) f.append("tema", t);
  return f;
}

const conZonas = (campos: Record<string, string>, zonas: string[]) => {
  const f = formulario(campos);
  for (const z of zonas) f.append("zona", z);
  return f;
};

const vuelta = (r: Resultado) => {
  if (!r.ok || !r.deshacer) throw new Error("no trae cómo deshacer");
  return aFormulario(r.deshacer);
};

beforeEach(() => entrar());

describe("cómo escribe", () => {
  it("guarda solo el tono, de su corredor, y se puede deshacer", async () => {
    const r = await guardarTono(formulario({ tono: "  Cercana, de tú.  ", corredor_id: ID.otro, id: ID.otro, respuesta_automatica: "on" }));
    expect(r).toMatchObject({ ok: true });
    expect(db.escrituras).toEqual([{ tabla: "corredores", op: "update", filtros: [["id", ID.deluxe]], valores: { tono: "Cercana, de tú." } }]);
    expect(fila(ID.otro).tono).toBe("De tú.");

    const d = await guardarTono(vuelta(r));
    expect(fila().tono).toBe("De usted, sin emojis.");
    expect(d.ok && d.deshacer).toBeFalsy();
  });

  it("muy largo: lo dice en su campo y no guarda", async () => {
    expect(await guardarTono(formulario({ tono: "a".repeat(1501) }))).toMatchObject({ ok: false, campo: "tono" });
    expect(db.escrituras).toHaveLength(0);
  });

  it("si la base falla, no dice que guardó", async () => {
    db.errorEn.corredores = { code: "42501" };
    const r = await guardarTono(formulario({ tono: "De tú." }));
    expect(r.ok).toBe(false);
    expect(fila().tono).toBe("De usted, sin emojis.");
  });

  it("sin sesión, a la entrada", async () => {
    estado.sesion = null;
    expect(await redirigeA(guardarTono(formulario({ tono: "x" })))).toBe("/entrar");
  });
});

describe("los temas que le pasa", () => {
  it("guarda los marcados sin repetir, y se puede deshacer", async () => {
    const r = await guardarTemas(varios({}, ["Quejas", "quejas", "Permisos de construcción"]));
    expect(r).toMatchObject({ ok: true, aviso: "Guardado: te pasa 2 temas." });
    expect(fila().reglas_escalamiento).toEqual(["Quejas", "Permisos de construcción"]);
    expect(fila(ID.otro).reglas_escalamiento).toEqual(["comisiones"]);

    await guardarTemas(vuelta(r));
    expect(fila().reglas_escalamiento).toEqual(["negociación de precio", "quejas"]);
  });

  it("lo escrito en «otro» cuenta aunque no se haya tocado «Agregar»", async () => {
    await guardarTemas(varios({ otro: " Permisos de construcción " }, ["quejas"]));
    expect(fila().reglas_escalamiento).toEqual(["quejas", "Permisos de construcción"]);
  });

  // Antes: con ninguno marcado se guardaba vacío y la pantalla volvía a mostrarlos marcados.
  it("sin ningún tema, primero pregunta; solo guarda si se dice que sí", async () => {
    const r = await guardarTemas(varios({}, []));
    expect(r).toMatchObject({ ok: false, seguir: "Guardar sin temas" });
    expect(db.escrituras).toHaveLength(0);

    const si = await guardarTemas(varios({ seguro: "si" }, []));
    expect(si).toMatchObject({ ok: true });
    expect(fila().reglas_escalamiento).toEqual([]);
  });

  it("dice qué pasaría según conteste sola o no", async () => {
    entrar({ respuesta_automatica: true });
    const r = await guardarTemas(varios({}, []));
    expect(r.ok ? "" : r.error).toContain("contesta sola");
  });

  it("deshacer vuelve a dejarlos vacíos si así estaban, sin preguntar", async () => {
    entrar({ reglas_escalamiento: [] });
    const r = await guardarTemas(varios({}, ["Quejas"]));
    expect(await guardarTemas(vuelta(r))).toMatchObject({ ok: true });
    expect(fila().reglas_escalamiento).toEqual([]);
  });

  it("un tema larguísimo: lo dice y no guarda", async () => {
    expect(await guardarTemas(varios({}, ["x".repeat(201)]))).toMatchObject({ ok: false, campo: "otro" });
    expect(db.escrituras).toHaveLength(0);
  });
});

describe("contesta sola o espera el visto bueno", () => {
  it("la enciende solo para su corredor, y se puede deshacer", async () => {
    const r = await cambiarSola(formulario({ sola: "si", corredor_id: ID.otro }));
    expect(r).toMatchObject({ ok: true, aviso: "Patty ya contesta sola." });
    expect(fila().respuesta_automatica).toBe(true);
    expect(fila(ID.otro).respuesta_automatica).toBe(false);

    await cambiarSola(vuelta(r));
    expect(fila().respuesta_automatica).toBe(false);
  });

  it("sin temas para el corredor, pregunta antes de encenderla", async () => {
    entrar({ reglas_escalamiento: [] });
    expect(await cambiarSola(formulario({ sola: "si" }))).toMatchObject({ ok: false, seguir: "Que conteste sola igual" });
    expect(fila().respuesta_automatica).toBe(false);
    expect(await cambiarSola(formulario({ sola: "si", seguro: "si" }))).toMatchObject({ ok: true });
    expect(fila().respuesta_automatica).toBe(true);
  });

  it("apagarla nunca pregunta", async () => {
    entrar({ respuesta_automatica: true, reglas_escalamiento: [] });
    expect(await cambiarSola(formulario({ sola: "no" }))).toMatchObject({ ok: true });
    expect(fila().respuesta_automatica).toBe(false);
  });

  it("tocar la que ya estaba no guarda nada ni ofrece «Deshacer»", async () => {
    expect(await cambiarSola(formulario({ sola: "no" }))).toEqual({ ok: true, aviso: "Patty espera tu visto bueno: cada respuesta te queda en Revisar." });
    entrar({ respuesta_automatica: true });
    expect(await cambiarSola(formulario({ sola: "si" }))).toEqual({ ok: true, aviso: "Patty ya contesta sola." });
    expect(db.escrituras).toHaveLength(0);
  });

  it("un pedido que no dice cuál no cambia nada (antes, un campo vacío la apagaba)", async () => {
    for (const sola of ["", "on", "true"]) expect((await cambiarSola(formulario({ sola }))).ok, sola).toBe(false);
    expect(db.escrituras).toHaveLength(0);
  });
});

describe("nombre, comisión y hora del plan: cada uno guarda lo suyo", () => {
  it("el nombre de la asistente", async () => {
    const r = await guardarNombre(formulario({ nombre_asistente: "  Ana   Lucía ", id: ID.otro }));
    expect(r).toMatchObject({ ok: true, aviso: "Guardado: ahora se llama Ana Lucía." });
    expect(db.escrituras).toEqual([{ tabla: "corredores", op: "update", filtros: [["id", ID.deluxe]], valores: { nombre_asistente: "Ana Lucía" } }]);
    await guardarNombre(vuelta(r));
    expect(fila().nombre_asistente).toBe("Patty");
    expect(fila(ID.otro).nombre_asistente).toBe("Ana");
  });

  // Antes: vacío se guardaba como «Patty» sin decir nada.
  it("un nombre vacío o larguísimo: lo dice en su campo", async () => {
    for (const nombre_asistente of ["  ", "a".repeat(41), "123"]) expect(await guardarNombre(formulario({ nombre_asistente })), nombre_asistente).toMatchObject({ ok: false, campo: "nombre_asistente" });
    expect(db.escrituras).toHaveLength(0);
  });

  it("cómo te nombra con tus clientes", async () => {
    const r = await guardarContacto(formulario({ nombre_contacto: "Patricia Soto" }));
    expect(r).toMatchObject({ ok: true });
    expect(fila().nombre_contacto).toBe("Patricia Soto");
    expect(fila(ID.otro).nombre_contacto).toBe("Otra persona");
    await guardarContacto(vuelta(r));
    expect(fila().nombre_contacto).toBe("Patricia");
    expect(await guardarContacto(formulario({ nombre_contacto: "" }))).toMatchObject({ ok: false, campo: "nombre_contacto" });
  });

  // Antes: «1,5» se guardaba como 15 y 4,25 no se podía.
  it("la comisión con coma o con punto, y lo que guardó lo repite", async () => {
    const r = await guardarComision(formulario({ comision_pct: "1,5" }));
    expect(r).toMatchObject({ ok: true, aviso: "Guardado: cobras 1,5 % en ventas." });
    expect(fila().comision_pct).toBe(1.5);
    await guardarComision(formulario({ comision_pct: "4.25 %" }));
    expect(fila().comision_pct).toBe(4.25);
    await guardarComision(vuelta(r));
    expect(fila().comision_pct).toBe(5);
    expect(fila(ID.otro).comision_pct).toBe(3);
    for (const comision_pct of ["", "25", "-3", "cinco"]) expect(await guardarComision(formulario({ comision_pct })), comision_pct).toMatchObject({ ok: false, campo: "comision_pct" });
    expect(fila().comision_pct).toBe(5);
  });

  it("la hora del plan, solo en punto", async () => {
    const r = await guardarHoraPlan(formulario({ hora_plan: "06:00" }));
    expect(r).toMatchObject({ ok: true });
    expect(fila().hora_plan_dia).toBe("06:00");
    expect(await guardarHoraPlan(formulario({ hora_plan: "07:30" }))).toMatchObject({ ok: false, campo: "hora_plan" });
    await guardarHoraPlan(vuelta(r));
    expect(fila().hora_plan_dia).toBe("07:00");
    expect(fila(ID.otro).hora_plan_dia).toBe("09:00:00");
  });

  it("deshacer desde las 7:30 de antes la deja a las 8:00, que es cuando le llegaba", async () => {
    entrar({ hora_plan_dia: "07:30:00" });
    await guardarHoraPlan(vuelta(await guardarHoraPlan(formulario({ hora_plan: "06:00" }))));
    expect(fila().hora_plan_dia).toBe("08:00");
  });
});

describe("dónde busca dueños", () => {
  it("guarda zonas y precios juntos, de su corredor, y se puede deshacer", async () => {
    const r = await guardarBusqueda(conZonas({ precio_min: "300.000", precio_max: "$900,000", corredor_id: ID.otro }, ["san-jose-provincia-escazu", "san-jose-provincia-santa-ana"]));
    expect(r).toMatchObject({ ok: true, aviso: "Guardado: busca en Escazú y Santa Ana, de $300.000 a $900.000." });
    expect(db.escrituras[0]).toMatchObject({
      filtros: [["id", ID.deluxe]],
      valores: { zonas_e24: ["san-jose-provincia-escazu", "san-jose-provincia-santa-ana"], precio_busqueda_min: 300000, precio_busqueda_max: 900000 },
    });
    await guardarBusqueda(vuelta(r));
    expect(fila()).toMatchObject({ zonas_e24: ["san-jose-provincia-escazu"], precio_busqueda_min: 250000, precio_busqueda_max: null });
    expect(fila(ID.otro)).toMatchObject({ zonas_e24: ["heredia-provincia-belen"], precio_busqueda_max: 100000 });
  });

  it("una zona escrita y no agregada también cuenta", async () => {
    await guardarBusqueda(conZonas({ nueva: "Lindora" }, ["san-jose-provincia-escazu"]));
    expect(fila().zonas_e24).toEqual(["san-jose-provincia-escazu", "san-jose-provincia-santa-ana"]);
  });

  // Antes: cualquier renglón se guardaba y se pegaba a la dirección de Encuentra24.
  it("lo que no es una zona no se guarda, y dice cuál es el problema", async () => {
    expect(await guardarBusqueda(conZonas({ nueva: "Miami" }, ["san-jose-provincia-escazu"]))).toMatchObject({ ok: false, campo: "nueva" });
    expect(await guardarBusqueda(conZonas({}, ["../../otra-cosa?x=1"]))).toMatchObject({ ok: false });
    expect(db.escrituras).toHaveLength(0);
  });

  it("precios al revés o que no se entienden: el motivo va en su campo", async () => {
    expect(await guardarBusqueda(conZonas({ precio_min: "900.000", precio_max: "300.000" }, ["san-jose-provincia-escazu"]))).toMatchObject({ ok: false, campo: "precio_max" });
    expect(await guardarBusqueda(conZonas({ precio_min: "doscientos mil" }, ["san-jose-provincia-escazu"]))).toMatchObject({ ok: false, campo: "precio_min" });
    expect(db.escrituras).toHaveLength(0);
  });

  it("sin ninguna zona, primero pregunta: la búsqueda se detiene", async () => {
    expect(await guardarBusqueda(conZonas({}, []))).toMatchObject({ ok: false, seguir: "Guardar sin zonas" });
    expect(db.escrituras).toHaveLength(0);
    expect(await guardarBusqueda(conZonas({ seguro: "si" }, []))).toMatchObject({ ok: true });
    expect(fila().zonas_e24).toEqual([]);
  });

  it("si no se pudo leer lo de antes, guarda igual pero no ofrece deshacer", async () => {
    db.tablas.corredores = [ajeno()];
    const r = await guardarBusqueda(conZonas({}, ["san-jose-provincia-escazu"]));
    expect(r.ok && r.deshacer).toBeFalsy();
  });
});

describe("Google y la prueba de WhatsApp", () => {
  const FILA = (corredor_id: string) => ({ corredor_id, correo: "x@ejemplo.test" });

  it("desconectar borra solo la conexión propia", async () => {
    estado.admin = supabaseFalso({ google_conexiones: [FILA(ID.deluxe), FILA(ID.otro)] });
    expect(await quitarGoogle()).toMatchObject({ ok: true });
    expect(estado.admin.tablas.google_conexiones).toEqual([FILA(ID.otro)]);
  });

  // Antes: decía «Google desconectado» aunque la base no hubiera borrado nada.
  it("si la base falla, no dice que se desconectó", async () => {
    estado.admin = supabaseFalso({ google_conexiones: [FILA(ID.deluxe)] });
    estado.admin.errorEn.google_conexiones = { code: "57014" };
    expect((await quitarGoogle()).ok).toBe(false);
    expect(estado.admin.tablas.google_conexiones).toHaveLength(1);
  });

  describe("prueba de WhatsApp", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    });
    const pedir = (telefono = "8800 0004") => mandarPrueba(formulario({ telefono, corredor_id: ID.otro }));
    const meta = (estadoHttp: number, cuerpo: unknown) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: estadoHttp }));

    it("manda la plantilla de Meta desde su número, una cada 5 minutos", async () => {
      vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-de-prueba");
      estado.admin = supabaseFalso();
      estado.admin.respuestasRpc.reclamar_alerta = true;
      const envio = meta(200, { messages: [{ id: "wamid.1" }] });
      expect(await pedir()).toMatchObject({ ok: true });
      expect(String(envio.mock.calls[0]![0])).toContain("/100200300/");
      expect(estado.admin.rpcs[0]).toEqual({ nombre: "reclamar_alerta", args: { p_clave: `prueba_whatsapp:${ID.deluxe}`, p_minutos: 5 } });

      estado.admin.respuestasRpc.reclamar_alerta = false;
      const otra = await pedir();
      expect(otra.ok ? "" : otra.error).toMatch(/5 minutos/);
      expect(envio).toHaveBeenCalledTimes(1);
    });

    it("un celular que no se entiende, la demostración o sin conectar: no sale nada", async () => {
      vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-de-prueba");
      const envio = meta(200, {});
      expect(await pedir("12")).toMatchObject({ ok: false, campo: "telefono" });
      entrar({ activo: false });
      expect(await pedir()).toMatchObject({ ok: false });
      entrar({ whatsapp_phone_number_id: null });
      expect(await pedir()).toMatchObject({ ok: false });
      expect(envio).not.toHaveBeenCalled();
    });

    it("si Meta la rechaza, dice por qué y no deja el teléfono en el registro", async () => {
      vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-de-prueba");
      estado.admin = supabaseFalso();
      estado.admin.respuestasRpc.reclamar_alerta = true;
      const registro = vi.spyOn(console, "error").mockImplementation(() => {});
      meta(400, { error: { code: 131030, message: "Recipient +50688000004 not in allowed list" } });
      expect((await pedir()).ok).toBe(false);
      expect(JSON.stringify(registro.mock.calls)).not.toContain("88000004");
    });
  });
});
