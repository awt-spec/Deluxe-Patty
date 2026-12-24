import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { claveDeTema, datoDelDueno, ensenarAlCerebro, leerFilasDeshacer, olvidar, ponerRespuesta, restaurar, textoParaCerebro, volverAUsar } from "@/lib/panel/cerebro";
import { ID, supabaseFalso, type SupabaseFalso } from "./acciones/entorno";

// Lo que se le enseña a la asistente: un tema tiene una sola respuesta, nada se reemplaza sin preguntar y todo se puede deshacer.

const MASCOTAS = "80000000-0000-4000-8000-000000000001";
const PISCINA = "80000000-0000-4000-8000-000000000002";
const OLVIDADA = "80000000-0000-4000-8000-000000000003";
const AJENA = "80000000-0000-4000-8000-000000000004";
const ANTES = "2026-11-01T15:00:00.000Z";

let db: SupabaseFalso;
const base = () => db as unknown as SupabaseClient;
const fila = (id: string) => db.tablas.conocimiento!.find((f) => f.id === id)!;

beforeEach(() => {
  db = supabaseFalso({
    conocimiento: [
      { id: MASCOTAS, corredor_id: ID.deluxe, tema: "¿Aceptan mascotas?", respuesta: "Sí, una mascota pequeña.", estado: "activo", updated_at: ANTES },
      { id: PISCINA, corredor_id: ID.deluxe, tema: "¿Tiene piscina?", respuesta: null, estado: "pendiente", updated_at: ANTES },
      { id: OLVIDADA, corredor_id: ID.deluxe, tema: "Parqueo de visitas", respuesta: "Dos espacios.", estado: "archivado", updated_at: ANTES },
      { id: AJENA, corredor_id: ID.otro, tema: "Depósito", respuesta: "Un mes.", estado: "activo", updated_at: ANTES },
    ],
  });
});

describe("Enseñar algo que ya sabía (F11)", () => {
  it("con otra respuesta no la cambia: contesta qué sabía", async () => {
    const r = await ensenarAlCerebro(base(), ID.deluxe, "aceptan MASCOTAS", "No se aceptan.");
    expect(r).toEqual({ que: "ya_sabe", tema: "¿Aceptan mascotas?", respuesta: "Sí, una mascota pequeña." });
    expect(db.escrituras).toEqual([]);
    expect(fila(MASCOTAS).respuesta).toBe("Sí, una mascota pequeña.");
  });

  it("si dice que sí la cambia, y se puede volver a la de antes", async () => {
    const r = await ensenarAlCerebro(base(), ID.deluxe, "aceptan mascotas", "No se aceptan.", { cambiar: true });
    expect(fila(MASCOTAS)).toMatchObject({ tema: "¿Aceptan mascotas?", respuesta: "No se aceptan.", estado: "activo" });
    expect(db.tablas.conocimiento).toHaveLength(4);
    if (r.que !== "guardado") throw new Error(r.que);
    await restaurar(base(), ID.deluxe, r.deshacer);
    expect(fila(MASCOTAS)).toMatchObject({ respuesta: "Sí, una mascota pequeña.", updated_at: ANTES });
  });

  it("la misma respuesta (con otros espacios) no escribe nada", async () => {
    const r = await ensenarAlCerebro(base(), ID.deluxe, "Aceptan mascotas", "  sí,  una mascota pequeña. ");
    expect(r).toEqual({ que: "igual" });
    expect(db.escrituras).toEqual([]);
  });

  it("si era una pregunta sin contestar, la contesta en vez de crear otra", async () => {
    const r = await ensenarAlCerebro(base(), ID.deluxe, "tiene piscina", "La de Escazú, sí.");
    expect(r.que).toBe("guardado");
    expect(db.tablas.conocimiento).toHaveLength(4);
    expect(fila(PISCINA)).toMatchObject({ respuesta: "La de Escazú, sí.", estado: "activo" });
  });

  it("un tema nuevo se crea; al deshacer queda entre lo olvidado y no lo usa", async () => {
    const r = await ensenarAlCerebro(base(), ID.deluxe, "Depósito de alquiler", "Un mes.");
    if (r.que !== "guardado") throw new Error(r.que);
    const nueva = db.tablas.conocimiento!.at(-1)!;
    expect(nueva).toMatchObject({ corredor_id: ID.deluxe, tema: "Depósito de alquiler", respuesta: "Un mes.", estado: "activo", origen: "manual" });
    await restaurar(base(), ID.deluxe, r.deshacer);
    expect(nueva.estado).toBe("archivado");
  });

  it("lo que sabe otro corredor no cuenta", async () => {
    const r = await ensenarAlCerebro(base(), ID.deluxe, "Depósito", "Dos meses.");
    expect(r.que).toBe("guardado");
    expect(fila(AJENA).respuesta).toBe("Un mes.");
  });
});

describe("Contestar una pregunta o cambiar lo que sabe", () => {
  it("si ya sabía eso con otra respuesta, pregunta; al decir que sí queda una sola", async () => {
    fila(PISCINA).tema = "Aceptan mascotas";
    const duda = await ponerRespuesta(base(), ID.deluxe, { id: PISCINA, respuesta: "No se aceptan." });
    expect(duda).toEqual({ que: "ya_sabe", tema: "¿Aceptan mascotas?", respuesta: "Sí, una mascota pequeña." });
    expect(db.escrituras).toEqual([]);

    const r = await ponerRespuesta(base(), ID.deluxe, { id: PISCINA, respuesta: "No se aceptan.", cambiar: true });
    expect(fila(PISCINA)).toMatchObject({ respuesta: "No se aceptan.", estado: "activo" });
    expect(fila(MASCOTAS).estado).toBe("archivado");
    if (r.que !== "guardado") throw new Error(r.que);
    await restaurar(base(), ID.deluxe, r.deshacer);
    expect(fila(PISCINA)).toMatchObject({ respuesta: null, estado: "pendiente" });
    expect(fila(MASCOTAS)).toMatchObject({ respuesta: "Sí, una mascota pequeña.", estado: "activo" });
  });

  it("si esa pregunta ya se contestó en otra pestaña, dice con qué y pregunta antes de cambiarla", async () => {
    await ponerRespuesta(base(), ID.deluxe, { id: PISCINA, respuesta: "Sí, de 7 a 21." });
    const antes = { ...fila(PISCINA) };
    expect(await ponerRespuesta(base(), ID.deluxe, { id: PISCINA, respuesta: "No se usa." })).toEqual({ que: "ya_sabe", tema: antes.tema, respuesta: "Sí, de 7 a 21." });
    expect(fila(PISCINA)).toEqual(antes);
    expect(await ponerRespuesta(base(), ID.deluxe, { id: PISCINA, respuesta: "No se usa.", cambiar: true })).toMatchObject({ que: "guardado" });
    expect(fila(PISCINA)).toMatchObject({ respuesta: "No se usa.", estado: "activo" });
  });

  it("guardar sin cambiar nada no escribe", async () => {
    expect(await ponerRespuesta(base(), ID.deluxe, { id: MASCOTAS, tema: "¿Aceptan mascotas?", respuesta: "Sí, una mascota pequeña." })).toEqual({ que: "igual" });
    expect(db.escrituras).toEqual([]);
  });

  it("con lo de otro corredor no hace nada", async () => {
    expect(await ponerRespuesta(base(), ID.deluxe, { id: AJENA, respuesta: "Pisada" })).toEqual({ que: "no_esta" });
    expect(await olvidar(base(), ID.deluxe, AJENA)).toBeNull();
    expect(await volverAUsar(base(), ID.deluxe, AJENA)).toEqual({ que: "no_esta" });
    await restaurar(base(), ID.deluxe, [{ id: AJENA, tema: "x", respuesta: "Pisada", estado: "activo", updated_at: ANTES }]);
    expect(fila(AJENA)).toMatchObject({ tema: "Depósito", respuesta: "Un mes.", estado: "activo" });
  });

  it("la ubicación de una casa no se contesta con texto: se elige en la casa", async () => {
    fila(PISCINA).tema = "Ubicación DP-000001: ¿dónde queda «Villa»? El sitio dice «Lindora».";
    expect(await ponerRespuesta(base(), ID.deluxe, { id: PISCINA, respuesta: "cerca del parque" })).toEqual({ que: "ubicacion" });
    expect(db.escrituras).toEqual([]);
  });
});

describe("Olvidar y volver a usar (F12)", () => {
  it("olvidar no borra: queda guardado y se puede deshacer", async () => {
    const antes = await olvidar(base(), ID.deluxe, MASCOTAS);
    expect(fila(MASCOTAS)).toMatchObject({ estado: "archivado", respuesta: "Sí, una mascota pequeña." });
    await restaurar(base(), ID.deluxe, antes!);
    expect(fila(MASCOTAS)).toMatchObject({ estado: "activo", updated_at: ANTES });
  });

  it("lo olvidado vuelve con su respuesta; una pregunta sin respuesta vuelve a preguntarse", async () => {
    expect((await volverAUsar(base(), ID.deluxe, OLVIDADA)).que).toBe("guardado");
    expect(fila(OLVIDADA).estado).toBe("activo");
    await olvidar(base(), ID.deluxe, PISCINA);
    await volverAUsar(base(), ID.deluxe, PISCINA);
    expect(fila(PISCINA).estado).toBe("pendiente");
  });

  it("si mientras tanto le enseñó otra respuesta, pregunta antes de cambiarla", async () => {
    fila(OLVIDADA).tema = "Aceptan mascotas";
    expect(await volverAUsar(base(), ID.deluxe, OLVIDADA)).toMatchObject({ que: "ya_sabe", respuesta: "Sí, una mascota pequeña." });
    expect(fila(OLVIDADA).estado).toBe("archivado");
    await volverAUsar(base(), ID.deluxe, OLVIDADA, { cambiar: true });
    expect(fila(OLVIDADA).estado).toBe("activo");
    expect(fila(MASCOTAS).estado).toBe("archivado");
  });
});

describe("Lo que manda el navegador para deshacer", () => {
  const buena = { id: MASCOTAS, tema: "Mascotas", respuesta: "Sí.", estado: "activo", updated_at: ANTES };
  it("acepta lo que devolvió la acción", () => {
    expect(leerFilasDeshacer(JSON.stringify([buena]))).toEqual([buena]);
  });
  it.each([
    ["no es JSON", "{"],
    ["no es una lista", JSON.stringify(buena)],
    ["vacía", "[]"],
    ["demasiadas", JSON.stringify(Array.from({ length: 21 }, () => buena))],
    ["un id que no es", JSON.stringify([{ ...buena, id: "1 or 1=1" }])],
    ["un estado que no existe", JSON.stringify([{ ...buena, estado: "borrado" }])],
    ["activa sin respuesta", JSON.stringify([{ ...buena, respuesta: null }])],
    ["una fecha que no es", JSON.stringify([{ ...buena, updated_at: "ayer" }])],
    ["un tema más largo que la columna", JSON.stringify([{ ...buena, tema: "t".repeat(301) }])],
  ])("rechaza %s", (_que, texto) => {
    expect(leerFilasDeshacer(texto)).toBeNull();
  });
});

describe("Datos del dueño: Patty se los diría a un cliente", () => {
  it.each([
    ["El dueño", "Su teléfono es 8888-8888"],
    ["Villa en Lindora", "La propietaria se llama Ana Rojas"],
    ["Contacto del propietario", "ana@ejemplo.com"],
    ["Dueños de DP-01", "+506 8888 8888"],
    ["Casa de Escazú", "El dueño es don Carlos, cédula 1-1111-1111"],
  ])("no se guarda: %s / %s", (tema, respuesta) => {
    expect(datoDelDueno(tema, respuesta)).toBe(true);
    const r = textoParaCerebro(tema, respuesta);
    expect(r).toMatchObject({ ok: false, campo: "respuesta" });
  });
  it("tampoco al contestar una pregunta de un cliente ni al volver a usar algo olvidado", async () => {
    fila(PISCINA).tema = "¿Cuál es el teléfono del dueño de la casa de Escazú?";
    expect(await ponerRespuesta(base(), ID.deluxe, { id: PISCINA, respuesta: "8888-8888" })).toEqual({ que: "dato_del_dueno" });
    Object.assign(fila(OLVIDADA), { tema: "Dueño de DP-000001", respuesta: "Ana, 8888-8888" });
    expect(await volverAUsar(base(), ID.deluxe, OLVIDADA)).toEqual({ que: "dato_del_dueno" });
    expect(db.escrituras).toEqual([]);
  });
  it.each([
    ["¿El dueño acepta mascotas?", "Sí, una pequeña."],
    ["Trato directo", "La casa se ve conmigo, el dueño no atiende."],
    ["Rebaja", "El dueño pide ₡25000000 y no baja."],
    ["Mi teléfono", "Llámenme al 8888-8888"],
    ["Financiamiento", "La propietaria financia 50 % a 5 años."],
  ])("sí se guarda: %s / %s", (tema, respuesta) => {
    expect(datoDelDueno(tema, respuesta)).toBe(false);
  });
});

it("el mismo tema escrito de otra forma es el mismo", () => {
  expect(claveDeTema("¿Aceptan   Mascotas?")).toBe(claveDeTema("aceptan mascotas"));
  expect(claveDeTema("Depósito")).toBe(claveDeTema("deposito."));
  expect(claveDeTema("Mascotas en Escazú")).not.toBe(claveDeTema("Mascotas en Lindora"));
  expect(claveDeTema("¿¡!?")).not.toBe("");
});
