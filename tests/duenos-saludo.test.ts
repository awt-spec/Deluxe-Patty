import { describe, expect, it } from "vitest";
import { ETAPAS_DUENO, mensajeParaDueno, mensajeSegunEtapa } from "@/lib/panel/duenos";
import { datosParaMensaje, mensajesDeCodigo, suAnuncio } from "@/lib/panel/mensaje-dueno";

// Cómo empieza cada mensaje a un dueño. Lo lee alguien que no conoce a Patricia: «Hola, Doña, buenas.» no puede salir.

const corredor = { nombre: "Deluxe Properties", nombre_contacto: "Patricia" };
const anuncio = (nombre_anunciante: string | null) => ({ nombre_anunciante, titulo: "Casa en Belén", zona: "Heredia provincia, Belén, La Ribera" });

/** Todos los textos que se pueden abrir en WhatsApp o copiar para ese dueño. */
const textos = (nombre: string | null) => [
  mensajeParaDueno({ nombre, titulo: "Casa en Belén", zona: "Belén", corredor: corredor.nombre }),
  ...mensajesDeCodigo(datosParaMensaje({ ...anuncio(nombre), precio: null }, corredor)).map((m) => m.texto),
  ...ETAPAS_DUENO.map((e) => mensajeSegunEtapa(e.clave, anuncio(nombre), corredor)),
];

describe("con qué nombre se saluda al dueño", () => {
  it.each([
    ["Doña Cecilia Mora", "doña Cecilia"],
    ["Don Rafael", "don Rafael"],
    ["Sr. Rojas", "Sr. Rojas"],
    ["CARLOS", "Carlos"],
    ["carlos ureña", "Carlos"],
    ["Ana María Mora", "Ana"],
  ])("«%s»: Hola, %s", (nombre, saludo) => {
    for (const t of textos(nombre)) expect(t.startsWith(`Hola, ${saludo}, buenas. `), t).toBe(true);
  });

  it.each([["Inversiones del Este"], ["El Roble S.A."], ["Casa Verde SRL"], ["Villas Mora, S. A."], ["Deluxe Properties"], ["RE/MAX Altitud"], ["Remax"], ["Century 21"], ["Coldwell Banker"], ["Vista Bienes Raíces"], ["Doña"], ["Familia S."], ["88881234"], ["  "], [null]])("«%s»: sin nombre", (nombre) => {
    for (const t of textos(nombre)) expect(t.startsWith("Hola, buenas. "), t).toBe(true);
  });

  it("una palabra larguísima no es un nombre", () => {
    expect(datosParaMensaje({ ...anuncio("vendodirectosinintermediariosaqui"), precio: null }, corredor).nombreDueno).toBeNull();
  });
});

describe("lo demás del mensaje", () => {
  it("la zona no se repite si el título ya la dice", () => {
    expect(suAnuncio("Vendo casa en Escazú, trato directo", "Escazú")).toBe("su anuncio «Vendo casa en Escazú, trato directo»");
    expect(suAnuncio("VENDO CASA EN ESCAZU", "Escazú, San Rafael")).toBe("su anuncio «VENDO CASA EN ESCAZU»");
    expect(suAnuncio("Casa con piscina", "Escazú, San Rafael")).toBe("su anuncio «Casa con piscina» en Escazú, San Rafael");
    expect(suAnuncio(null, "Escazú")).toBe("su anuncio en Escazú");
    expect(suAnuncio("  ", null)).toBe("su anuncio");
  });

  it("sirve igual para un corredor que para una corredora", () => {
    const solo = { nombre: "Carlos Rojas", nombre_contacto: null };
    const todos = [
      ...textos("Rebeca"),
      mensajeParaDueno({}),
      ...mensajesDeCodigo(datosParaMensaje({ ...anuncio("Rebeca"), precio: null }, solo)).map((m) => m.texto),
      ...ETAPAS_DUENO.map((e) => mensajeSegunEtapa(e.clave, anuncio("Rebeca"), solo)),
    ];
    for (const t of todos) expect(t).not.toMatch(/corredora|\batent[ao]\b|encantad[ao]|\bagradecid[ao]\b/i);
  });
});
