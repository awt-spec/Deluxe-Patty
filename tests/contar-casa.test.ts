// Contar una casa nueva: lo que entiende el código, lo que se pregunta y lo que se guarda en el navegador
// (lib/propiedades/contar-casa.ts).
import { describe, expect, it } from "vitest";
import {
  VIDA_ALTA_MS,
  alDia,
  altaGuardada,
  altaParaGuardar,
  altaVacia,
  anotar,
  anotarPegado,
  contestar,
  corregir,
  desdeLaFicha,
  entenderCasa,
  entenderPegado,
  esDeEncuentra24,
  hayAlgo,
  numeroPendiente,
  opcionesDe,
  preguntar,
  sinContestar,
  soloEnlace,
  tocar,
  type Alta,
} from "@/lib/propiedades/contar-casa";

const ultima = (a: Alta) => a.lineas.at(-1)!.texto;
/** Un turno completo sin IA: lo corto lo resuelve el código y lo demás se entiende con reglas (como en la demostración). */
const decir = (a: Alta, texto: string): Alta => contestar(a, texto) ?? anotar(preguntar(a, texto), entenderCasa(texto, a.casa, a.pregunta, numeroPendiente(a)), texto);
const tocarLa = (a: Alta, texto: string): Alta => {
  const o = opcionesDe(a).find((x) => x.texto === texto);
  if (!o) throw new Error(`No está «${texto}»: ${opcionesDe(a).map((x) => x.texto).join(" | ")}`);
  return tocar(a, o);
};

describe("entender un mensaje sin IA", () => {
  const de = (t: string) => entenderCasa(t, {});

  it("lo que se cuenta de una casa, como se dice", () => {
    expect(de("Alquilo bodega en El Coyol, 1.200 metros")).toMatchObject({ tipo: "otro", m2_construccion: 1200, amenidades: [] });
    expect(de("tiene 2 baños completos y medio baño de visitas").banos).toBe(2.5);
    expect(de("Casa en Escazú, en venta, 450 mil, 3 cuartos, piscina")).toMatchObject({ tipo: "casa", operacion: "venta", zona: "Escazú", precio: 450000, moneda: "USD", habitaciones: 3, amenidades: ["piscina"] });
    expect(de("Alquilo apartamento amueblado en Sabana, 2 habitaciones, 2½ baños, 110 m², $1.850 al mes")).toMatchObject({
      tipo: "apartamento",
      operacion: "alquiler",
      zona: "Sabana",
      precio: 1850,
      habitaciones: 2,
      banos: 2.5,
      m2_construccion: 110,
      amenidades: ["amueblado"],
    });
    const lote = de("Lote de 1.200 metros en La Guácima, 95 millones de colones");
    expect(lote).toMatchObject({ tipo: "lote", zona: "La Guácima", precio: 95_000_000, moneda: "CRC", m2_terreno: 1200 });
    expect(lote.m2_construccion ?? null).toBeNull();
    expect(de("Apartamento en Lindora, 95 m2. Se alquila en $1.400. Muy iluminado.")).toMatchObject({ operacion: "alquiler", m2_construccion: 95, precio: 1400 });
    expect(de("Vendo finca de 4,2 hectáreas en Atenas, pide 320.000 dólares")).toMatchObject({ tipo: "finca", operacion: "venta", m2_terreno: 42000, precio: 320000, moneda: "USD" });
  });

  it("«185 millones» sin decir de qué son colones; en dólares hay que decirlo", () => {
    expect(de("tengo una casita en Ciudad Colón, la están vendiendo en 185 millones, 3 cuartos")).toMatchObject({ tipo: "casa", operacion: "venta", zona: "Ciudad Colón", precio: 185_000_000, moneda: "CRC" });
    expect(de("casa en Santa Ana 1,2 millones de dólares")).toMatchObject({ precio: 1_200_000, moneda: "USD" });
    expect(de("casa en venta en Heredia, USD 395,000")).toMatchObject({ precio: 395_000, moneda: "USD" });
    const a = decir(altaVacia(), "Casa en venta en Escazú");
    expect(ultima(decir(a, "185 millones"))).toContain("Anoté: ₡185.000.000.");
    expect(decir(a, "1,2 millones").casa).toMatchObject({ precio: 1_200_000, moneda: "USD" });
  });

  it("un año, el precio de cada metro o el mantenimiento no son el precio", () => {
    for (const t of ["Casa construida en 2015 en Escazú", "Lote de 5.000 m2 en San Ramón, a $25 el metro", "Apartamento, cuota de mantenimiento $400"]) expect(de(t).precio ?? null, t).toBeNull();
    expect(de("Local en Escazú, 85 metros, $2.500 al mes más IVA, cuota de mantenimiento $400")).toMatchObject({ precio: 2500, m2_construccion: 85, operacion: "alquiler" });
  });

  it("no confunde el terreno, el cuarto de servicio ni la cuota con otra cosa", () => {
    const c = de("Vendo casa en Santa Ana con tres cuartos y cuarto de servicio, dos baños y medio, 320 m2 de construcción y 500 de terreno. La cuota de mantenimiento es de $250 al mes y pide 680.000");
    expect(c).toMatchObject({ tipo: "casa", habitaciones: 3, banos: 2.5, m2_construccion: 320, m2_terreno: 500, precio: 680000, operacion: "venta" });
    expect(c.amenidades).toEqual(["cuarto de servicio"]);
  });

  it("no inventa: lo que no reconoce queda como estaba", () => {
    expect(de("Es muy bonita y queda cerca de todo")).toMatchObject({ operacion: undefined, tipo: undefined, amenidades: [] });
    expect(de("Es muy bonita y queda cerca de todo").precio).toBeUndefined();
    expect(entenderCasa("la casa tiene bodega", { tipo: "apartamento", precio: 100000 })).toMatchObject({ tipo: "apartamento", precio: 100000, amenidades: ["bodega"] });
  });

  it("una corrección cambia el dato", () => {
    const antes = { tipo: "casa", operacion: "venta", zona: "Escazú", canton: "Escazú", habitaciones: 3, precio: 450000, moneda: "USD", amenidades: ["piscina", "bodega"] };
    expect(entenderCasa("no, son 4 cuartos", antes)).toMatchObject({ habitaciones: 4, precio: 450000, zona: "Escazú" });
    expect(entenderCasa("en realidad es un lote", antes).tipo).toBe("lote");
    expect(entenderCasa("no tiene piscina", antes).amenidades).toEqual(["bodega"]);
    expect(entenderCasa("queda en Lindora", antes)).toMatchObject({ zona: "Lindora", canton: null });
  });

  it("un relato largo queda además como descripción, con sus palabras", () => {
    const relato = "casa en venta en Escazú con una vista preciosa al Valle Central, acabados de madera, mucha luz por la mañana y a cinco minutos de Multiplaza; la dueña la remodeló completa el año pasado.";
    expect(de(relato).descripcion).toBe(relato.charAt(0).toUpperCase() + relato.slice(1));
    expect(entenderCasa("tiene vista al valle", {}, "descripcion").descripcion).toBe("Tiene vista al valle");
  });
});

describe("la conversación", () => {
  it("dice qué anotó y pregunta una cosa a la vez, primero lo esencial", () => {
    let a = decir(altaVacia(), "Casa en Escazú, 3 cuartos y piscina");
    expect(ultima(a)).toBe("Anoté: casa en Escazú, 3 cuartos y piscina. ¿Se vende o se alquila?");
    a = tocarLa(a, "En venta");
    expect(a.lineas.at(-2)).toEqual({ autor: "corredor", texto: "En venta" });
    expect(ultima(a)).toBe("Anoté: en venta. ¿Cuál es el precio?");
    a = decir(a, "450 mil");
    expect(ultima(a)).toBe("Anoté: $450.000. Con esto ya la puedes guardar. ¿Cuántos baños?");
    a = tocarLa(a, "2½");
    expect(ultima(a)).toBe("Anoté: 2½ baños. ¿Cuántos metros de construcción?");
    a = decir(a, "no sé");
    expect(ultima(a)).toBe("¿Qué más la hace especial? La vista, los acabados, el condominio…");
    a = tocarLa(a, "Eso es todo");
    expect(ultima(a)).toBe("Revísala y guárdala.");
    expect(a.pregunta).toBeNull();
    expect(a.casa).toMatchObject({ operacion: "venta", tipo: "casa", zona: "Escazú", canton: "Escazú", precio: 450000, habitaciones: 3, banos: 2.5, amenidades: ["piscina"] });
  });

  it("un precio que no se puede guardar así se pregunta con la cifra completa para tocarla", () => {
    let a = decir(altaVacia(), "Casa en venta en Escazú");
    a = decir(a, "450");
    expect(a.casa.precio ?? null).toBeNull();
    expect(opcionesDe(a).map((o) => o.texto)).toEqual(["$450.000"]);
    a = tocarLa(a, "$450.000");
    expect(a.casa).toMatchObject({ precio: 450000, moneda: "USD" });
    expect(a.duda).toBeNull();
  });

  it("lo que no alcanza para un precio se pregunta con la cifra, y vale contestar «sí»", () => {
    const a = contestar({ ...altaVacia(), casa: { operacion: "venta", tipo: "casa", zona: "Escazú" }, pregunta: "precio" }, "450")!;
    expect(a.lineas.at(-1)!.texto).toBe("¿Son $450.000?");
    expect(contestar(a, "sí")!.casa.precio).toBe(450_000);
  });

  it("un precio raro pregunta «¿Seguro?» y, si dice que sí, al guardar no se le vuelve a preguntar", () => {
    let a = decir(altaVacia(), "Casa en venta en Escazú");
    a = decir(a, "15.000");
    expect(ultima(a)).toContain("¿Seguro?");
    expect(opcionesDe(a).map((o) => o.texto)).toEqual(["Sí, $15.000", "No, $150.000"]);
    expect(contestar(a, "sí")!.casa.precio).toBe(15000);
    expect(tocarLa(a, "Sí, $15.000")).toMatchObject({ precioSeguro: 15000, duda: null });
    expect(tocarLa(a, "No, $150.000")).toMatchObject({ precioSeguro: null, casa: { precio: 150000 } });
  });

  it("la duda del precio sale también si lo entendió la IA o si después resulta que es venta", () => {
    const a = anotar(preguntar(altaVacia(), "casa en venta en Escazú, 450"), { tipo: "casa", operacion: "venta", zona: "Escazú", precio: 450, moneda: "USD" }, "casa en venta en Escazú, 450");
    expect(a.casa).toMatchObject({ tipo: "casa", zona: "Escazú", precio: null });
    expect(opcionesDe(a)[0]!.texto).toBe("$450.000");
    let b = anotar(altaVacia(), { tipo: "casa", zona: "Escazú", precio: 2800, moneda: "USD" }, "casa en Escazú, 2800");
    expect(b.casa.precio).toBe(2800);
    b = tocarLa(b, "En venta");
    expect(b.duda?.campo).toBe("precio");
    expect(b.casa.operacion).toBe("venta");
  });

  it("una zona mal escrita se pregunta; una que hay dos veces, también", () => {
    let a = decir(altaVacia(), "Casa en venta, 450 mil");
    expect(a.pregunta).toBe("zona");
    a = decir(a, "Escasú");
    expect(ultima(a)).toContain("¿Es Escazú?");
    expect(contestar(a, "sí")!.casa.zona).toBe("Escazú");
    expect(tocarLa(a, "No, es Escasú").casa.zona).toBe("Escasú");
    let b = decir(altaVacia(), "Casa en venta, 450 mil");
    b = decir(b, "Playa Hermosa");
    expect(opcionesDe(b).map((o) => o.texto)).toEqual(["Playa Hermosa de Garabito", "Playa Hermosa de Guanacaste", "No, es Playa Hermosa"]);
    expect(tocarLa(b, "Playa Hermosa de Guanacaste").casa.zona).toBe("Playa Hermosa de Guanacaste");
    // Una que no está en la lista se confirma una vez y se anota como la escribió.
    let c = decir(decir(altaVacia(), "Casa en venta, 450 mil"), "Barrio Los Sauces");
    expect(ultima(c)).toBe("No tengo «Barrio Los Sauces» en mi lista de zonas. ¿Se llama así?");
    c = tocarLa(c, "Sí, así se llama");
    expect(c.casa.zona).toBe("Barrio Los Sauces");
    expect(ultima(c)).toContain("Con esto ya la puedes guardar.");
    expect(anotar(altaVacia(), { zona: "Condominio en Lindora" }, "condominio en Lindora").duda).toBeNull();
  });

  it("un lugar que no está en la lista se confirma: no pregunta otra vez dónde queda lo que ya dijo", () => {
    let a = decir(altaVacia(), "Vendo finca en Turrialba en 180 millones");
    expect(ultima(a)).toBe("Anoté: finca en venta y ₡180.000.000. No tengo «Turrialba» en mi lista de zonas. ¿Se llama así?");
    expect(a.casa.zona ?? null).toBeNull();
    a = tocarLa(a, "Sí, así se llama");
    expect(a.casa.zona).toBe("Turrialba");
    expect(ultima(decir(altaVacia(), "Vendo casa en Escasu en $450 mil"))).toContain("No conozco «Escasu». ¿Es Escazú?");
    for (const [dicho, lugar] of [
      ["Casa en venta en La Fortuna, 3 cuartos, $250 mil", "La Fortuna"],
      ["Alquilo casa de playa en Santa Teresa por $900 al mes", "Santa Teresa"],
      ["Lote en venta. Está en San Vito de Coto Brus", "San Vito de Coto Brus"],
      ["Casa en Nosara\nPrecio: $300.000\nTres cuartos", "Nosara"],
    ] as const)
      expect(entenderCasa(dicho, {}).zona, dicho).toBe(lugar);
  });

  it("lo que va después de «en» no siempre es un lugar, y el que ya se sabe no se cambia", () => {
    for (const t of ["Vendo casa en Condominio Las Palmas en $300 mil", "Casa en Excelente Estado", "Casa en excelente estado", "Lote en venta en Costa Rica", "Propiedad publicada en Encuentra24", "Casa con pisos en Porcelanato", "Apartamento en Segundo Piso"])
      expect(entenderCasa(t, {}).zona ?? null, t).toBeNull();
    expect(entenderCasa("La casa queda en Barrio Dent", { zona: "Los Yoses" }).zona).toBe("Los Yoses");
    expect(entenderCasa("La casa queda en Barrio Dent", { canton: "San José" })).toMatchObject({ canton: "San José" });
  });

  it("lo que sabe y lo que usa se ofrece para tocar", () => {
    const a = decir(altaVacia(), "Casa en venta, 450 mil");
    expect(opcionesDe(a, ["Lindora", "Escazú"]).map((o) => o.texto)).toEqual(["Lindora", "Escazú", "Después"]);
  });

  it("se puede saltar lo esencial: dice qué falta y que quedaría pausada", () => {
    let a = decir(altaVacia(), "Lote en venta en Lindora");
    a = tocarLa(a, "Después");
    expect(ultima(a)).toBe("¿De cuántos metros es el terreno?");
    a = tocarLa(a, "Después");
    a = tocarLa(a, "Eso es todo");
    expect(ultima(a)).toBe("Falta el precio: la puedes guardar pausada y completarla después.");
  });

  it("un mensaje sin datos no se hace el entendido", () => {
    const a = decir(decir(altaVacia(), "casa en venta"), "es preciosa");
    expect(ultima(a)).toBe("Ahí no encontré un dato nuevo. ¿En qué zona está?");
  });

  it("la IA no borra lo que ya estaba ni cambia lo que la persona escribió; pedir que quite algo sí", () => {
    const base: Alta = { ...altaVacia(), casa: { tipo: "casa", operacion: "venta", zona: "Escazú", precio: 450000, moneda: "USD", descripcion: "La de siempre.", amenidades: ["piscina", "bodega"] }, propios: ["descripcion"] };
    const a = anotar(base, { precio: null, habitaciones: 4, descripcion: "Otra cosa.", amenidades: ["terraza"] }, "tiene 4 cuartos y terraza");
    expect(a.casa).toMatchObject({ precio: 450000, habitaciones: 4, descripcion: "La de siempre.", amenidades: ["piscina", "bodega", "terraza"] });
    expect(anotar(base, { descripcion: "Otra cosa." }, "cambia la descripción por otra cosa").casa.descripcion).toBe("Otra cosa.");
    const b = anotar(base, { precio: 450000, moneda: "USD", amenidades: ["bodega"] }, "quita la piscina");
    expect(b.casa.amenidades).toEqual(["bodega"]);
    expect(ultima(b)).toContain("Quité: piscina.");
    expect(anotar(base, { precio: null, amenidades: ["piscina", "bodega"] }, "borra el precio").casa.precio).toBeNull();
  });

  it("lo que se corrigió a mano mientras se entendía el mensaje se queda", () => {
    const enviada = { tipo: "casa", operacion: "venta", zona: "Escazú", precio: 450000, moneda: "USD" };
    const corregida: Alta = { ...altaVacia(), casa: { ...enviada, precio: 430000 } };
    expect(anotar(corregida, { ...enviada, habitaciones: 3 }, "tiene 3 cuartos", enviada).casa).toMatchObject({ precio: 430000, habitaciones: 3 });
  });

  it("un lote no se queda con cuartos", () => {
    const a = anotar(altaVacia(), { tipo: "lote", habitaciones: 3, zona: "Escazú" }, "lote en Escazú con 3 cuartos");
    expect(a.casa.habitaciones).toBeNull();
  });

  it("corregir en la ficha no se salta lo que estaba preguntando", () => {
    const a = decir(altaVacia(), "Casa en venta en Escazú, 3 cuartos, $450.000");
    expect(ultima(a)).toContain("¿Cuántos baños?");
    expect(ultima(corregir(a, { precio: 430000, moneda: "USD" }))).toBe("Anoté: $430.000. ¿Cuántos baños?");
    expect(ultima(corregir(a, { banos: 2.5 }))).toBe("Anoté: 2½ baños. ¿Cuántos metros de construcción?");
  });

  it("corregir en la ficha avisa en la conversación y sigue con otra pregunta", () => {
    let a = decir(altaVacia(), "Casa en venta en Escazú");
    a = corregir(a, { precio: 45000, moneda: "USD" }, true);
    expect(a.precioSeguro).toBe(45000);
    expect(ultima(a)).toBe("Anoté: $45.000. Con esto ya la puedes guardar. ¿Cuántos cuartos tiene?");
    expect(corregir(altaVacia(), { titulo: "La de la esquina" })).toMatchObject({ lineas: [], propios: ["titulo"], casa: { titulo: "La de la esquina" } });
  });

  it("al volver de llenar la ficha pregunta lo que sigue, no lo que ya se llenó", () => {
    let a = decir(altaVacia(), "Casa en Escazú");
    expect(a.pregunta).toBe("operacion");
    a = desdeLaFicha(a, { operacion: "venta", tipo: "casa", zona: "Escazú", precio: "450", moneda: "USD", titulo: "Mi título" });
    expect(a).toMatchObject({ sueltos: { precio: "450" }, propios: ["titulo"] });
    expect(ultima(alDia(a))).toBe("Ya vi lo que llenaste. ¿Cuál es el precio?");
    expect(alDia(alDia(a))).toEqual(alDia(a));
    // Lo que se diga después manda sobre lo que quedó a medio escribir.
    expect(decir(alDia(a), "450 mil")).toMatchObject({ sueltos: {}, casa: { precio: 450000 } });
  });

  it("si empezó llenando la ficha, la conversación sigue desde ahí", () => {
    const llena = desdeLaFicha(altaVacia(), { operacion: "venta", tipo: "casa", zona: "Escazú" });
    const a = alDia(llena);
    expect(a.lineas).toEqual([{ autor: "asistente", texto: "Ya vi lo que llenaste. ¿Cuál es el precio?" }]);
    expect(decir(a, "450 mil").casa.precio).toBe(450000);
    expect(alDia(altaVacia())).toEqual(altaVacia());
  });

  it("lo que quedó sin contestar se junta, y corregir un dato no le habla encima", () => {
    let a = preguntar(preguntar(decir(altaVacia(), "Casa en venta en Escazú"), "tiene 3 cuartos"), "y piscina");
    expect(sinContestar(a.lineas)).toBe("tiene 3 cuartos\ny piscina");
    a = corregir(a, { precio: 430000, moneda: "USD" });
    expect(sinContestar(a.lineas)).toBe("tiene 3 cuartos\ny piscina");
    const dicho = sinContestar(a.lineas);
    a = anotar(a, entenderCasa(dicho, a.casa, a.pregunta), dicho);
    expect(a.casa).toMatchObject({ precio: 430000, habitaciones: 3, amenidades: ["piscina"] });
    expect(sinContestar(a.lineas)).toBe("");
  });

  it("el texto pegado: lo leído entra y tal cual no se lo cambia la IA", () => {
    const a = anotarPegado(altaVacia(), { tipo: "casa", operacion: "venta", zona: "Escazú", precio: 450000, moneda: "USD", descripcion: "Como la pegué." }, { talCual: true, duda: "Dice 3 cuartos y más abajo 4: ¿cuántos son?" });
    expect(a.lineas.map((l) => l.texto)).toEqual([
      "Pegué el texto de la casa.",
      "Leí tu texto. Anoté: casa en venta en Escazú, $450.000 y la descripción. Con esto ya la puedes guardar. ¿Cuántos cuartos tiene?",
      "Dice 3 cuartos y más abajo 4: ¿cuántos son?",
    ]);
    expect(a.propios).toEqual(["descripcion"]);
  });

  it("un enlace solo se reconoce", () => {
    expect(soloEnlace(" www.encuentra24.com/costa-rica-es/casa/123 ")).toBe("https://www.encuentra24.com/costa-rica-es/casa/123");
    expect(soloEnlace("mira https://a.com")).toBeNull();
    expect(esDeEncuentra24("https://www.encuentra24.com/x")).toBe(true);
    expect(esDeEncuentra24("https://encuentra24.com.malo.com/x")).toBe(false);
  });
});

describe("«¿Qué más la hace especial?»: solo lo que la describe queda como descripción", () => {
  const QUE_MAS = "¿Qué más la hace especial? La vista, los acabados, el condominio…";
  const contada = () => decir(altaVacia(), "Vendo casa en Escazú, 3 cuartos, 2 baños y medio, 220 m² de construcción, con piscina, en $450 mil");
  /** Sin descripción ni terreno, que es lo que no se puede suponer. */
  const comoIba = (a: Alta) => expect([a.casa.descripcion ?? null, a.casa.m2_terreno ?? null]).toEqual([null, null]);

  it("«400» no se anota: pregunta de qué es y ofrece el terreno, que es lo único que falta", () => {
    const a = contada();
    expect(ultima(a)).toContain(QUE_MAS);
    const b = contestar(a, "400")!;
    expect(ultima(b)).toBe("¿400 de qué? ¿Metros de terreno, cuota de mantenimiento…?");
    comoIba(b);
    expect(opcionesDe(b).map((o) => o.texto)).toEqual(["Son m² de terreno", "Olvídalo"]);

    const c = tocarLa(b, "Son m² de terreno");
    expect(c.casa).toMatchObject({ m2_terreno: 400, m2_construccion: 220 });
    expect(c.casa.descripcion ?? null).toBeNull();
    // Lo que se le había preguntado sigue en pie.
    expect(ultima(c)).toBe(`Anoté: 400 m² de terreno. ${QUE_MAS}`);
    expect(ultima(tocarLa(b, "Olvídalo"))).toBe(QUE_MAS);
    expect(tocarLa(b, "Olvídalo").casa).toEqual(a.casa);
  });

  it("también vale decirlo: el terreno, la cuota u olvídalo", () => {
    const b = contestar(contada(), "400")!;
    for (const t of ["terreno", "son de terreno", "metros del lote", "m2 de terreno"]) expect(contestar(b, t)!.casa.m2_terreno, t).toBe(400);
    expect(contestar(b, "de construcción")!.casa.m2_construccion).toBe(400);
    expect(ultima(contestar(b, "metros")!)).toBe("¿400 m² de qué? ¿De terreno…?");
    expect(contestar(contestar(b, "metros")!, "de terreno")!.casa.m2_terreno).toBe(400);
    for (const t of ["olvídalo", "nada", "me equivoqué", "no sé"]) expect(contestar(b, t)!, t).toMatchObject({ duda: null, casa: b.casa });
    expect(ultima(contestar(b, "eso es todo")!)).toBe("Revísala y guárdala.");
    // Lo que no tiene campo lo entiende la IA, que ve la conversación; sin IA queda dicho con sus palabras.
    expect(contestar(b, "la cuota de mantenimiento")).toBeNull();
    expect(decir(b, "la cuota de mantenimiento").casa).toMatchObject({ descripcion: "Cuota de mantenimiento: 400.", precio: 450000 });
    expect(decir(contestar(contada(), "2")!, "parqueos techados").casa.descripcion).toBe("2 parqueos techados.");
    // Si contesta otra cosa, el número no se le pega; y lo que era («el teléfono del dueño») no se publica.
    const otra = decir(b, "tiene vista al valle");
    expect(otra.casa.amenidades).toEqual(["piscina", "vista"]);
    comoIba(otra);
    const telefono = contestar(contada(), "8888-8888")!;
    expect(ultima(telefono)).toBe("¿8888-8888 de qué?");
    comoIba(decir(telefono, "es el teléfono del dueño"));
  });

  it("con su moneda se pregunta igual: la cuota no se confunde con el precio", () => {
    const b = contestar(contada(), "$400")!;
    expect(ultima(b)).toBe("¿$400 de qué? ¿Cuota de mantenimiento…?");
    expect(decir(b, "la cuota").casa).toMatchObject({ precio: 450000, operacion: "venta", descripcion: "Cuota: $400." });
    expect(ultima(contestar(contestar(contada(), "400")!, "dólares")!)).toBe("¿400 dólares de qué? ¿Cuota de mantenimiento…?");
    expect(decir(contestar(contada(), "400")!, "es lo que se paga de condominio al mes").casa).toMatchObject({ precio: 450000, operacion: "venta" });
    // Si lo que falta es el precio, sí lo contesta.
    expect(decir(altaVacia(), "450 mil").casa).toMatchObject({ precio: 450000, moneda: "USD" });
    // «Al mes» de la cuota no la pone en alquiler; el de la renta, sí.
    expect(entenderCasa("Apartamento en Escazú, cuota de mantenimiento $400 al mes", {}).operacion ?? null).toBeNull();
    expect(entenderCasa("Apartamento en Escazú, $1.400 al mes", {})).toMatchObject({ operacion: "alquiler", precio: 1400 });
  });

  it("un número que no contesta lo que se preguntó también se pregunta, con lo que falta", () => {
    const a = decir(altaVacia(), "Casa en venta en Escazú, $450.000");
    expect(a.pregunta).toBe("habitaciones");
    const b = contestar(a, "400")!;
    expect(opcionesDe(b).map((o) => o.texto)).toEqual(["Son m² de construcción", "Son m² de terreno", "Olvídalo"]);
    expect(ultima(tocarLa(b, "Son m² de construcción"))).toBe("Anoté: 400 m² de construcción. ¿Cuántos cuartos tiene?");
    expect(contestar(a, "3")!.casa.habitaciones).toBe(3);
    // Al empezar y cuando ya no se pregunta nada, igual.
    expect(ultima(contestar(altaVacia(), "400")!)).toContain("¿400 de qué?");
    expect(ultima(contestar(tocarLa(contada(), "Eso es todo"), "400 m2")!)).toBe("¿400 m² de qué? ¿De terreno…?");
    // Uno parecido al precio que ya tiene puede ser el precio nuevo; se pregunta y no se cambia solo.
    const p = contestar(contada(), "430.000")!;
    expect(p.casa.precio).toBe(450000);
    expect(tocarLa(p, "Es el precio").casa).toMatchObject({ precio: 430000, moneda: "USD" });
    expect(contestar(p, "es el precio")!.casa.precio).toBe(430000);
  });

  it("si contesta otra cosa, el número no toca el precio ni termina en la descripción", () => {
    for (const n of ["430 mil", "$400", "400"]) {
      const { casa } = decir(contestar(contada(), n)!, "tiene vista al valle");
      expect([casa.precio, casa.amenidades, casa.descripcion ?? null], n).toEqual([450000, ["piscina", "vista"], null]);
    }
    for (const t of ["queda frente al parque", "condominio cerrado con seguridad", "tiene piso de madera"]) comoIba(decir(contestar(contada(), "400")!, t));
    expect(decir(contestar(contada(), "2")!, "el piso").casa.descripcion).toBe("Piso: 2.");
    expect(contestar(contestar(contada(), "400 m²")!, "metros de terreno")!.casa).toMatchObject({ m2_terreno: 400, m2_construccion: 220 });
    expect(contestar(contestar(contada(), "430 mil")!, "es el precio final")!.casa.precio).toBe(430000);
  });

  it("un teléfono, un correo o quién es el dueño no se publican, y se dice por qué", () => {
    const porQue = "Los teléfonos, los correos y el nombre del dueño no los anoto: la descripción la ven los clientes.";
    for (const t of ["el dueño es don Carlos, 8888-8888", "Llamar al 2222 3333", "Mi hermana en Miami: +1 305 555 0100", "Escribir a wa.me/50688888888", "mi correo es ana@ejemplo.test"]) {
      const a = decir(contada(), t);
      expect(a.casa.descripcion ?? null, t).toBeNull();
      expect(ultima(a), t).toContain(porQue);
    }
    // Lo demás que contó se queda, venga del código o de la IA.
    expect(decir(contada(), "Vista al valle. La dueña se llama Ana, tel. 8888 8888. Cocina con isla.").casa.descripcion).toBe("Vista al valle. Cocina con isla.");
    expect(anotar(contada(), { descripcion: "Casa luminosa. Dueño: Carlos, +506 8888-8888." }, "es luminosa").casa.descripcion).toBe("Casa luminosa.");
    for (const t of ["El dueño acepta carro como parte del pago", "Se remodeló entre 2015-2020 y tiene 12 000 000 en acabados"]) expect(decir(contada(), t).casa.descripcion, t).toBe(t);
    // Lo pegado: ordenado, sin eso; tal cual, como vino.
    const pegado = "Casa en venta en Escazú, 3 cuartos, $450.000.\n\nInformes al 8888-8888 con Ana.";
    const ordenado = anotarPegado(altaVacia(), entenderPegado(pegado, {}), { talCual: false });
    expect(ordenado.casa).toMatchObject({ precio: 450000, descripcion: "Casa en venta en Escazú, 3 cuartos, $450.000." });
    expect(ordenado.lineas.at(-1)!.texto).toMatch(/^Leí tu texto\. Los teléfonos/);
    expect(anotarPegado(altaVacia(), entenderPegado(pegado, {}), { talCual: true }).casa.descripcion).toBe(pegado);
  });

  it("lo que contesta a una pregunta de la IA («¿son 3 cuartos o 4?») le llega a ella", () => {
    const a = contada();
    const b: Alta = { ...a, lineas: [...a.lineas, { autor: "asistente", texto: "El texto dice 3 cuartos y también 4. ¿Cuántos son?" }] };
    expect(contestar(b, "4")).toBeNull();
    expect(contestar(b, "sí")).toBeNull();
  });

  it("sin ninguna palabra tampoco se anota, ni aunque lo devuelva la IA", () => {
    for (const t of ["👍", "???", "- -"]) {
      const a = contestar(contada(), t)!;
      expect(a.casa.descripcion ?? null, t).toBeNull();
      expect(ultima(a), t).toBe(`Ahí no encontré un dato nuevo. ${QUE_MAS}`);
    }
    const lados = contestar(contada(), "20x30")!;
    expect(ultima(lados)).toBe("¿20x30 de qué?");
    expect(lados.casa.m2_terreno ?? null).toBeNull();
    expect(anotar(contada(), { descripcion: "400" }, "mide 400").casa.descripcion ?? null).toBeNull();
  });

  it("«no», «ok» o «listo» es que ya terminó", () => {
    for (const t of ["no", "ok", "Listo.", "nada", "nada especial", "no tiene nada en particular", "no, gracias", "así está bien", "guárdala"]) {
      const a = contestar(contada(), t)!;
      expect(ultima(a), t).toBe("Revísala y guárdala.");
      expect(a.casa.descripcion ?? null, t).toBeNull();
    }
    // Con otra pregunta, «no» no se salta nada: «¿Son $450.000?» sigue sin anotarse.
    const duda = decir(decir(altaVacia(), "Casa en venta en Escazú"), "450");
    expect(contestar(duda, "no")).toBeNull();
  });

  it("un dato con su campo, una corrección o una pregunta no son la descripción", () => {
    const soloElDato: [string, Partial<Alta["casa"]>][] = [
      ["400 metros de terreno", { m2_terreno: 400 }],
      ["no, el precio es 430 mil", { precio: 430000 }],
      ["queda en Lindora", { zona: "Lindora" }],
      ["ya no tiene piscina", { amenidades: [] }],
      ["¿qué más necesitas?", {}],
    ];
    for (const [t, dato] of soloElDato) {
      const { casa } = decir(contada(), t);
      expect(casa, t).toMatchObject(dato);
      expect(casa.descripcion ?? null, t).toBeNull();
    }
    expect(decir(contada(), "400 dólares de cuota de mantenimiento").casa).toMatchObject({ precio: 450000, descripcion: "400 dólares de cuota de mantenimiento" });
    expect(decir(contada(), "tiene vista al valle y 400 de terreno").casa).toMatchObject({ m2_terreno: 400, descripcion: "Tiene vista al valle y 400 de terreno" });
  });

  it("los lados de un lote no son sus metros cuadrados, y «vendo la casa» corrige lo que decía", () => {
    expect(entenderCasa("lote de 20 x 30 metros en Atenas", {}).m2_terreno ?? null).toBeNull();
    expect(entenderCasa("lote de 20 por 30 metros, 600 m2", {}).m2_terreno).toBe(600);
    expect(entenderCasa("vendo la casa de 3 cuartos", { tipo: "lote" })).toMatchObject({ tipo: "casa", habitaciones: 3 });
    expect(entenderCasa("el terreno es el lote 4", { tipo: "casa" }).tipo).toBe("casa");
  });

  it("corregir el terreno en la ficha también contesta de qué era", () => {
    const b = contestar(contada(), "400")!;
    expect(corregir(b, { m2_terreno: 400 })).toMatchObject({ duda: null, casa: { m2_terreno: 400 } });
    expect(ultima(corregir(b, { m2_terreno: 400 }))).toBe(`Anoté: 400 m² de terreno. ${QUE_MAS}`);
    expect(corregir(b, { titulo: "La de la esquina" }).duda).toEqual({ campo: "numero", escrito: "400" });
  });

  it("la duda sigue al recargar, si no viene dañada", () => {
    const b = contestar(contada(), "400")!;
    const guardada = JSON.parse(altaParaGuardar(b)) as Record<string, unknown>;
    expect(altaGuardada(guardada)!.duda).toEqual({ campo: "numero", escrito: "400" });
    expect(altaGuardada({ ...guardada, duda: { campo: "numero", escrito: "<b>400</b>" } })!.duda).toBeNull();
  });
});

describe("lo que se guarda en el navegador", () => {
  const conversada = () => decir(decir(altaVacia(), "Casa en venta en Escazú"), "15.000");

  it("vuelve igual", () => {
    const a = conversada();
    const vuelta = altaGuardada(JSON.parse(altaParaGuardar(a)))!;
    expect(vuelta).toMatchObject({ lineas: a.lineas, pregunta: a.pregunta, duda: a.duda, preguntadas: a.preguntadas });
    expect(vuelta.casa).toMatchObject({ tipo: "casa", operacion: "venta", zona: "Escazú" });
    expect(hayAlgo(vuelta)).toBe(true);
    expect(hayAlgo(altaVacia())).toBe(false);
  });

  it("vencida, dañada o con cosas raras no rompe la pantalla", () => {
    const a = JSON.parse(altaParaGuardar(conversada())) as Record<string, unknown>;
    expect(altaGuardada({ ...a, t: Date.now() - VIDA_ALTA_MS - 1000 })).toBeNull();
    expect(altaGuardada("x")).toBeNull();
    expect(altaGuardada({ t: Date.now() })).toMatchObject({ lineas: [], casa: { tipo: null } });
    const rara = altaGuardada({ ...a, casa: { tipo: "castillo", precio: -3, url_e24: "javascript:alert(1)", codigo: "<b>", amenidades: "x", estado: "borrada" }, lineas: [{ autor: "otro", texto: "x" }, 5], duda: { campo: "precio", valor: "x" }, sueltos: { corredor_id: "x", precio: "45" }, propios: ["corredor_id"], preguntadas: ["nada"] })!;
    expect(rara).toMatchObject({ lineas: [], duda: null, sueltos: { precio: "45" }, propios: [], preguntadas: [], casa: { tipo: null, precio: null, url_e24: null, codigo: null, estado: null, amenidades: [] } });
  });
});
