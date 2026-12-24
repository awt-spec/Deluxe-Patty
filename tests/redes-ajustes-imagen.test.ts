import { describe, expect, it } from "vitest";
import { MAX_TITULO_IMAGEN, ajustesDeImagen, direccionImagen, motivoTitulo } from "../lib/redes/ajustes-imagen";

// Lo que se puede cambiar de la imagen para redes: el título (corto) y si lleva el precio. Los datos, siempre de la ficha.

const casa = {
  titulo: "Casa contemporánea con vista al valle en condominio cerrado de San Antonio de Escazú",
  codigo: "DP-07",
  tipo: "casa" as const,
  operacion: "venta" as const,
  precio: 1_250_000,
  moneda: "USD" as const,
  zona: "Escazú",
  canton: "Escazú",
  habitaciones: 4,
  banos: 3.5,
  m2_construccion: 380,
  m2_terreno: 900,
};
const con = (q: Record<string, string>, c = casa) => ajustesDeImagen(new URLSearchParams(q), c);

describe("Título y precio de la imagen para redes", () => {
  it("sin nada pedido sale como siempre: con precio y el título de la ficha, sin cortar una palabra", () => {
    const a = con({});
    expect(a.conPrecio).toBe(true);
    expect(casa.titulo.startsWith(a.titulo)).toBe(true);
    expect(casa.titulo[a.titulo.length]).toBe(" ");
    expect(con({}, { ...casa, titulo: "Casa con jardín" }).titulo).toBe("Casa con jardín");
  });

  it("el título corto se usa tal cual, hasta 60 letras", () => {
    expect(con({ titulo: "  Vista al   valle " }).titulo).toBe("Vista al valle");
    expect(con({ titulo: "Una casa ".repeat(20) }).titulo.length).toBeLessThanOrEqual(MAX_TITULO_IMAGEN);
    expect(con({ titulo: "4 cuartos y 3½ baños en Escazú" }).titulo).toBe("4 cuartos y 3½ baños en Escazú");
    expect(con({ titulo: "   " }).titulo).toBe(con({}).titulo);
  });

  it("un número que no es de la ficha no sale en la imagen: vuelve el título de la ficha y se dice por qué", () => {
    for (const titulo of ["Solo $990.000", "A 5 minutos del mall", "3 habitaciones con vista", "Casa de dos millones de dólares"]) {
      expect(con({ titulo }).titulo, titulo).toBe(con({}).titulo);
      expect(motivoTitulo(titulo, casa), titulo).toContain("no está en la ficha");
    }
    expect(motivoTitulo("Vista al valle", casa)).toBeNull();
    expect(motivoTitulo("$1.250.000 en Escazú", casa)).toBeNull();
  });

  it("los emojis y letras raras se quitan: quien dibuja saldría a buscarlos a internet", () => {
    expect(con({ titulo: "Vista 🌿 al valle ✨" }).titulo).toBe("Vista al valle");
    expect(con({ titulo: "Año nuevo — «jardín» ₡" }).titulo).toBe("Año nuevo — «jardín»");
    expect(con({}, { ...casa, titulo: "🏡 Casa en Escazú" }).titulo).toBe("Casa en Escazú");
    expect(con({ titulo: "🌿🌿" }).titulo).toBe(con({}).titulo);
  });

  it("precio=no lo quita; cualquier otra cosa lo deja", () => {
    expect(con({ precio: "no" }).conPrecio).toBe(false);
    expect(con({ precio: "si" }).conPrecio).toBe(true);
    expect(con({ precio: "" }).conPrecio).toBe(true);
  });

  it("la dirección lleva solo lo que cambia", () => {
    const base = "/panel/propiedades/abc/redes/imagen";
    expect(direccionImagen("abc", { formato: "cuadrado", foto: "https://x.test/a b.jpg", titulo: "", conPrecio: true })).toBe(
      `${base}?formato=cuadrado&img=https%3A%2F%2Fx.test%2Fa+b.jpg`,
    );
    const larga = direccionImagen("abc", { formato: "historia", foto: "https://x.test/1.jpg", titulo: "Vista & valle", conPrecio: false }, true);
    const q = new URL(larga, "http://localhost").searchParams;
    expect(Object.fromEntries(q)).toEqual({ formato: "historia", img: "https://x.test/1.jpg", titulo: "Vista & valle", precio: "no", descargar: "1" });
  });
});
