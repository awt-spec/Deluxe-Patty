import { describe, expect, it } from "vitest";
import { enlaceWhatsApp } from "@/lib/sitio/publico";
import { conCasa, conCodigo, fraseDeCasa, temaParaEnsenar } from "@/lib/simulador/casa";
import { preguntasParaRepetir } from "@/lib/simulador/preguntas";
import { fraseUso, queUso } from "@/lib/simulador/uso";

// Probarla: la casa por la que pregunta, las preguntas de verdad para repetir y en qué se basó cada respuesta.

const villa = { id: "1", codigo: "DP-0A0A0A", titulo: "Villa blanca con piscina en Lindora", zona: "Lindora" };
const torre = { id: "2", codigo: "DP-0B0B0B", titulo: "Apartamento amueblado en torre", zona: "Santa Ana" };
const casa3 = { id: "3", codigo: "DP-0C0C0C", titulo: "Casa moderna en Curridabat", zona: "Curridabat" };
const casas = [villa, torre, casa3];

describe("La casa por la que pregunta", () => {
  it("empieza como quien escribe desde el sitio, con la misma frase", () => {
    const frase = conCasa("", villa, null);
    expect(frase).toBe(fraseDeCasa(villa));
    expect(decodeURIComponent(enlaceWhatsApp("+506 8888 8888", villa)!)).toContain(frase);
  });

  it("al cambiar de casa cambia la frase; al quitarla, la caja queda vacía", () => {
    expect(conCasa(fraseDeCasa(villa), torre, villa)).toBe(fraseDeCasa(torre));
    expect(conCasa(fraseDeCasa(villa), null, villa)).toBe("");
  });

  it("lo que ya escribió no se pierde: se le suma la casa, una sola vez", () => {
    const una = conCasa("¿Acepta perros?", villa, null);
    expect(una).toBe("¿Acepta perros? Es por la propiedad DP-0A0A0A (Villa blanca con piscina en Lindora).");
    expect(conCasa(una, villa, villa)).toBe(una);
    expect(conCasa(una, torre, villa)).toBe("¿Acepta perros? Es por la propiedad DP-0B0B0B (Apartamento amueblado en torre).");
    expect(conCasa(una, null, villa)).toBe("¿Acepta perros?");
  });

  it("una pregunta para repetir lleva la casa solo si todavía no se habló de ella", () => {
    expect(conCodigo("¿Tiene parqueo?", villa, ["Hola"])).toContain("DP-0A0A0A");
    expect(conCodigo("¿Tiene parqueo?", villa, ["Hola, me interesa la dp-0a0a0a"])).toBe("¿Tiene parqueo?");
    expect(conCodigo("¿Tiene parqueo?", null, [])).toBe("¿Tiene parqueo?");
  });
});

describe("Con qué tema queda lo que se le enseña al calificar", () => {
  it("lo de una casa queda con su código: no vale para las demás", () => {
    expect(temaParaEnsenar("¿Acepta perros?", villa)).toBe("¿Acepta perros? (DP-0A0A0A)");
    expect(temaParaEnsenar("¿La DP-0A0A0A acepta perros?", villa)).toBe("¿La DP-0A0A0A acepta perros?");
  });

  it("sin el saludo ni la frase del sitio; si no queda nada, el código solo", () => {
    expect(temaParaEnsenar("Hola, buenas tardes. ¿Aceptan mascotas?", null)).toBe("¿Aceptan mascotas?");
    expect(temaParaEnsenar(conCasa("¿Acepta perros?", villa, null), villa)).toBe("¿Acepta perros? (DP-0A0A0A)");
    expect(temaParaEnsenar(fraseDeCasa(villa), villa)).toBe("Villa blanca con piscina en Lindora (DP-0A0A0A)");
    expect(temaParaEnsenar("Hola", null)).toBe("Hola");
  });
});

describe("Preguntas de verdad para repetir", () => {
  const m = (texto: string, intencion = "consulta_propiedad") => ({ texto, intencion });
  it("primero lo que no supo contestar y después de todo un poco, sin repetir", () => {
    const lista = preguntasParaRepetir(
      [m("¿La casa de Curridabat acepta perros?"), m("¿Tiene línea blanca incluida?"), m("¿Se puede ver el sábado?", "agendar_visita"), m("¿Me hacen un descuento?", "pasar_a_corredor"), m("¿tiene linea blanca incluida")],
      ["¿La casa de Curridabat acepta perros grandes?"],
    );
    expect(lista.map((p) => [p.de, p.texto])).toEqual([
      ["no_supo", "¿La casa de Curridabat acepta perros grandes?"],
      ["consulta_propiedad", "¿La casa de Curridabat acepta perros?"],
      ["agendar_visita", "¿Se puede ver el sábado?"],
      ["pasar_a_corredor", "¿Me hacen un descuento?"],
      ["consulta_propiedad", "¿Tiene línea blanca incluida?"],
    ]);
  });

  it("no repite saludos, notas sueltas, textos larguísimos, fechas que ya pasaron ni mensajes con un teléfono, un correo o un enlace", () => {
    const malas = ["Hola", "Gracias", "Ok perfecto", "Mi número es 8888-1234, ¿me llaman?", "¿Me escribe a laura@correo.com?", "¿Es esta? https://sitio.com/casa", `¿${"muy ".repeat(60)}larga?`, "¿Podría ser el martes 29 de diciembre?", "¿Tiene el sábado a las 11:00?"];
    expect(preguntasParaRepetir(malas.map((t) => m(t)), [])).toEqual([]);
  });

  it("una nota de voz se repite como texto, y salen seis como mucho", () => {
    expect(preguntasParaRepetir([m("Nota de voz: ¿Cuánto es el mantenimiento?")], [])[0]!.texto).toBe("¿Cuánto es el mantenimiento?");
    const muchas = Array.from({ length: 20 }, (_, i) => m(`¿Pregunta distinta número ${"abcdefghijklmnopqrst"[i]}${i}?`));
    expect(preguntasParaRepetir(muchas, ["¿Duda uno?", "¿Duda dos?", "¿Duda tres?"])).toHaveLength(6);
  });
});

describe("En qué se basó cada respuesta", () => {
  const sabe = [
    { tema: "¿Aceptan mascotas en los alquileres?", respuesta: "Sí, perros pequeños, con un depósito extra de un mes." },
    { tema: "Gastos de traspaso", respuesta: "Rondan entre 3,5 % y 4 % del valor y se reparten entre las dos partes." },
    { tema: "Uso de suelo del local", respuesta: "Comercial, con patente al día." },
  ];
  const base = { pregunta: "Hola", antes: [] as string[], casas, sabe, accionAgenda: null, teLoPaso: false };

  it("la casa que nombra, por su código o por su título, aunque escriba distinto", () => {
    expect(queUso({ ...base, respuesta: "La *DP-0a0a0a* sigue disponible." }).casas).toEqual([{ ...villa, nombrada: true }]);
    expect(queUso({ ...base, respuesta: "Tengo la villa blanca con piscina en lindora y la Casa moderna en Curridabat." }).casas.map((c) => c.codigo)).toEqual([villa.codigo, casa3.codigo]);
  });

  it("si no la nombra, la casa por la que se venía hablando, y se dice que es esa", () => {
    const u = queUso({ ...base, pregunta: "¿Y tiene jardín?", antes: [fraseDeCasa(torre), "Con gusto, ¿qué quiere saber?"], respuesta: "No tiene jardín, pero sí terraza." });
    expect(u.casas).toEqual([{ ...torre, nombrada: false }]);
  });

  it("lo que le enseñaste, aunque lo diga con otras palabras; no lo que no viene al caso", () => {
    const u = queUso({ ...base, pregunta: "¿Puedo tener un perro?", respuesta: "Claro: aceptamos perros pequeños con un depósito adicional de un mes." });
    expect(u.sabe.map((k) => k.tema)).toEqual(["¿Aceptan mascotas en los alquileres?"]);
    expect(queUso({ ...base, pregunta: "¿Cuánto es el traspaso?", respuesta: "Los gastos de traspaso rondan el 3,5 % o 4 % del valor." }).sabe.map((k) => k.tema)).toEqual(["Gastos de traspaso"]);
    expect(queUso({ ...base, respuesta: "Con gusto le ayudo. ¿Qué zona le interesa?" }).sabe).toEqual([]);
  });

  it("tu agenda, si ofreció o movió horas; y lo que te pasó a ti", () => {
    expect(queUso({ ...base, respuesta: "¿Le sirve el martes?", accionAgenda: "propuesto" }).agenda).toBe(true);
    expect(queUso({ ...base, respuesta: "Patricia le escribe.", teLoPaso: true }).teLoPaso).toBe(true);
  });

  it("en una línea: qué usó, o que no usó nada tuyo", () => {
    const todo = queUso({ ...base, pregunta: "perros", respuesta: "La DP-0A0A0A acepta perros pequeños con un depósito extra de un mes. ¿Le sirve el martes?", accionAgenda: "propuesto" });
    expect(fraseUso(todo)).toBe("Se basó en DP-0A0A0A, 1 cosa que le enseñaste y tu agenda");
    expect(fraseUso(queUso({ ...base, respuesta: "Hola, ¿en qué le ayudo?" }))).toBe("No usó nada tuyo");
  });
});
