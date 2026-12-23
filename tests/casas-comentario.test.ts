import { describe, expect, it } from "vitest";
import { limpiarComentario, sinNombres } from "../lib/fichas/informe-comentarios";

// Lo que dijo quien vio la casa se le puede contar al dueño; quién lo dijo, su teléfono y cuánto ofreció, no.

const limpio = (texto: string, deQuien: string | null = "Ana Mora", otros: string[] = ["Robert Miller", "Diego Araya Campos", "María de los Ángeles Jiménez"]) => limpiarComentario(texto, { deQuien, otros });

describe("los nombres", () => {
  it("quien la vio deja de tener nombre, esté donde esté en la frase", () => {
    for (const [antes, despues] of [
      ["A Ana le encantó la terraza", "A quien la vio le encantó la terraza"],
      ["Ana dijo que la cocina es chica", "Quien la vio dijo que la cocina es chica"],
      ["la esposa de ana mora quiere más jardín", "La esposa de quien la vio quiere más jardín"],
      ["Le gustó todo. Ana Mora vuelve el lunes con su papá", "Le gustó todo. Quien la vio vuelve el lunes con su papá"],
      ["Al señor Mora le pareció lejos", "A quien la vio le pareció lejos"],
      ["El esposo de doña Ana es ingeniero", "El esposo de quien la vio es ingeniero"],
      ["ANA quedó feliz", "Quien la vio quedó feliz"],
    ]) {
      expect(limpio(antes!), antes).toEqual({ texto: despues, revisar: null });
    }
  });

  it("otro cliente es otra persona, con tildes o sin ellas", () => {
    expect(limpio("Le gustó más que a Diego Araya").texto).toBe("Le gustó más que a otra persona");
    expect(limpio("Es amiga de Maria de los Angeles Jimenez").texto).toBe("Es amiga de otra persona");
    // Al revisar lo que ella escribió no se sabe de quién era.
    expect(limpio("Robert volvió", null).texto).toBe("Quien la vio volvió");
  });

  it("una zona no es una persona", () => {
    expect(limpio("Prefiere Santa Ana o San José, no Escazú")).toEqual({ texto: "Prefiere Santa Ana o San José, no Escazú", revisar: null });
    expect(limpio("Le queda cerca de Multiplaza y de la Ruta 27")).toMatchObject({ texto: "Le queda cerca de Multiplaza y de la Ruta 27" });
    // Si además se llama así, lo decide ella.
    expect(limpio("Belén quedó contenta", "Belén Solís")).toMatchObject({ texto: "Belén quedó contenta", revisar: expect.stringMatching(/Belén/) });
  });

  it("un apellido que también es una palabra solo se quita si va como nombre", () => {
    expect(limpio("Le gustó la luz natural y las paredes blancas", "Luz Paredes")).toMatchObject({ texto: "Le gustó la luz natural y las paredes blancas", revisar: expect.stringMatching(/«luz»/) });
    expect(limpio("Le contó a Luz Paredes que es chica", "Luz Paredes").texto).toBe("Le contó a quien la vio que es chica");
  });

  it("un nombre que no es de ningún cliente se señala", () => {
    for (const t of ["Karla, la esposa, quiere más jardín", "vino con su hermana karla", "Le gustó a su socio Fitzgerald"]) expect(limpio(t).revisar, t).toMatch(/nombre/);
    for (const t of ["Le gustó la casa. Quiere volver", "Buscan algo en Escazú", "Preguntó por el INVU y el HOA"]) expect(limpio(t).revisar, t).toBeNull();
  });

  it("como lo guardó el corredor: con notas, o solo el teléfono", () => {
    expect(limpio("El cliente quiere casa grande con la familia", "Ana Cliente Casa Escazú").texto).toBe("El cliente quiere casa grande con la familia");
    expect(limpio("Le gustó la cocina", "+506 8777 0001")).toEqual({ texto: "Le gustó la cocina", revisar: null });
  });
});

describe("teléfonos, correos y plata", () => {
  it("los datos de contacto se van y se avisa", () => {
    expect(limpio("Llamarla al 8777-0001 o a ana.mora@correo.com, vuelve el lunes")).toEqual({
      texto: "Llamarla al o a, vuelve el lunes",
      revisar: expect.stringMatching(/contacto/),
    });
    expect(limpio("Mandó https://maps.app/x y el +1 305 555 0199").texto).not.toMatch(/http|305/);
  });

  it("cuánto ofreció no se cuenta", () => {
    for (const t of ["Ofrecería $450.000 de contado", "Ofrecería 450 mil dólares de contado", "Ofrecería 1,2 millones de contado", "Ofrecería ₡180.000.000 de contado", "Ofrecería 450000 de contado", "Ofrecería US$ 450,000 de contado"]) {
      expect(limpio(t), t).toEqual({ texto: "Ofrecería cierta cifra de contado", revisar: expect.stringMatching(/dinero/) });
    }
    expect(limpio("Pide un 10 % menos").revisar).toMatch(/dinero/);
    expect(limpio("Me dijo que cuatrocientos mil").revisar).toMatch(/dinero/);
  });

  it("los metros, los años y las horas sí", () => {
    for (const t of ["El lote de 1.200 m² le pareció chico", "Es de 2015 y se nota", "Vuelve a las 10:30", "Tiene 3 hijos y 2 carros", "Quiere 1500 metros de jardín"]) expect(limpio(t), t).toEqual({ texto: t, revisar: null });
  });

  it("lo que es de su vida se lee antes de contarlo", () => {
    for (const t of ["El banco todavía no le aprueba el crédito", "Se está divorciando", "Tiene un hijo enfermo"]) expect(limpio(t).revisar, t).toMatch(/personal/);
  });
});

it("deja la frase ordenada", () => {
  expect(limpio("  le gustó\n\n la   terraza  ").texto).toBe("Le gustó la terraza");
  expect(limpio("8777-0001").texto).toBe("");
});

it("en lo que escribe ella solo se quitan los nombres: el precio del que habla es el de la casa", () => {
  expect(sinNombres("Le propongo bajarla a $480.000 y volver a llamar a Ana Mora", ["Ana Mora"])).toBe("Le propongo bajarla a $480.000 y volver a llamar a quien la vio");
  expect(sinNombres("Vienen 3 visitas: jueves 24 de diciembre, 10:00 a. m.", ["Ana Mora"])).toBe("Vienen 3 visitas: jueves 24 de diciembre, 10:00 a. m.");
});
