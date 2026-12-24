import { describe, expect, it } from "vitest";
import { accionDeSigue, apoyoDeSigue, cifrasDeLaCasa, cuandoDeVisita, dondeSeArregla, enlaceDelAnuncio, estadosDeLaCasa, filaDeInteresado, historiaDeLaCasa, horaEntera, loQueDijo, mensajeConEnlace, textoConFicha, TOPE_PIE } from "@/lib/crm/casa-ficha";
import type { Casa } from "@/lib/crm/casas";
import type { Foto } from "@/lib/datos/tipos";
import { ordenarFotos } from "@/lib/panel/formularios";
import { mover, ordenarSegun, quitarFotos, reponerFotos, reponerVariante } from "@/lib/propiedades/orden-fotos";
import { anuncio, casa, cliente, detalle, dia, hace, una, visita, ZONA, type Entrada } from "./casas-base";

// Lo que dice la ficha de una casa y cómo se mueven sus fotos (lib/crm/casa-ficha.ts y lib/propiedades/orden-fotos.ts). Las casas se
// arman con las cuentas de verdad.

const HOY = { hoy: "2026-12-23", zona: ZONA };
const cifras = (e: Entrada = {}) => Object.fromEntries(cifrasDeLaCasa(una(e), HOY).map((c) => [c.id, c]));
const limpio = (t: string | null) => t?.replace(/\u00a0/g, " ") ?? null;

describe("el menú de estado", () => {
  const de = (x: Partial<Casa>) => estadosDeLaCasa({ estado: "activa", operacion: "venta", cierre: null, cerroOtro: false, reserva: null, pausa: null, ...x } as Casa).map((e) => [e.nombre, e.hace, e.actual]);

  it("ofrece los cuatro, con el de ahora marcado y sin hacer nada", () => {
    expect(de({})).toEqual([
      ["Disponible", "nada", true],
      ["Reservada", "reservar", false],
      ["Vendida", "vender", false],
      ["Pausada", "pausar", false],
    ]);
    expect(de({ operacion: "alquiler" })[2]).toEqual(["Alquilada", "vender", false]);
  });
  it("una reservada se puede vender, y quitarle la reserva es de un toque", () => {
    expect(de({ estado: "reservada" }).map(([, hace]) => hace)).toEqual(["quitar_reserva", "reservar", "vender", "pausar"]);
  });
  it("una pausada vuelve a ofrecerse de un toque", () => {
    expect(de({ estado: "inactiva" })[0]).toEqual(["Disponible", "volver", false]);
  });
  it("una cerrada solo se vuelve a ofrecer; si falta anotar a quién, eso también", () => {
    expect(de({ estado: "vendida" })).toEqual([
      ["Disponible", "reactivar", false],
      ["Vendida", "vender", true],
    ]);
    expect(de({ estado: "vendida", cerroOtro: { desde: "2026-12-01" } })[1]).toEqual(["Vendida", "nada", true]);
  });
});

describe("las cifras de arriba", () => {
  it("son seis y cada una lleva a su parte", () => {
    const c = cifrasDeLaCasa(una({ anuncios: [anuncio()] }), HOY);
    expect(c.map((x) => [x.id, x.ancla])).toEqual([
      ["dias", "historia"],
      ["metro", "comparacion"],
      ["interesados", "interesados"],
      ["visitas", "visitas"],
      ["oferta", "interesados"],
      ["anuncio", "anuncio"],
    ]);
    expect(c.map((x) => x.nota).join(" ")).not.toMatch(/mercado|CRC/);
  });

  it("la mejor oferta va por moneda, sin sumar ni comparar dólares con colones", () => {
    const { oferta } = cifras({
      clientes: [
        cliente("a", { etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 470_000 }),
        cliente("b", { etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 200_000_000, oferta_moneda: "CRC" }),
      ],
    });
    expect(oferta!.valor).toMatch(/^[$₡]/);
    expect(oferta!.nota).toMatch(/Otra de [$₡]/);
  });

  it("de la oferta va primero cuánto menos es: un nombre larguísimo no lo corta", () => {
    const { oferta } = cifras({ clientes: [cliente("a", { nombre: "Maximiliano ".repeat(9).trim(), etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 450_000 })] });
    expect(limpio(oferta!.nota)).toMatch(/^10 % menos · Maximiliano/);
  });

  it("si nadie está interesado, dice a cuántos les puede servir y lleva allá", () => {
    const { interesados } = cifras({ clientes: [cliente("a", { busca: { zonas: ["Escazú"], operacion: "venta" } as never })] });
    expect(interesados).toMatchObject({ valor: "0", nota: "Le puede servir a 1 cliente", ancla: "sirve" });
    expect(cifras().interesados).toMatchObject({ valor: "0", nota: "Nadie todavía", ancla: "interesados" });
  });

  it("de una pausada no dice cuántos días lleva en venta", () => {
    expect(cifras().dias.etiqueta).toBe("Días en venta");
    expect(cifras({ casas: [casa({ estado: "inactiva" })] }).dias.etiqueta).toBe("Días en el panel");
  });

  it("un metro demasiado distinto se marca, con una frase que cabe en la tarjeta", () => {
    const otras = ["k2", "k3", "k4"].map((id) => casa({ id }));
    const { metro } = cifras({ casas: [casa({ precio: 200_000 }), ...otras] });
    expect(metro).toMatchObject({ tono: "ambar", ancla: "comparacion" });
    expect(metro.nota).toBe("60 % abajo de tus otras 3 casas en venta en Escazú: revísalo");
  });

  it("sin precio, el metro lleva a escribirlo", () => {
    expect(cifras({ casas: [casa({ precio: null })] }).metro).toMatchObject({ valor: "—", ancla: "datos-precio" });
    expect(cifras({ casas: [casa({ m2_construccion: null, m2_terreno: null })] }).metro).toMatchObject({ valor: "—", ancla: "datos-medidas" });
  });

  it("el anuncio dice cuánto le falta, y se pone rojo al vencer", () => {
    expect(cifras({ anuncios: [anuncio()] }).anuncio).toMatchObject({ etiqueta: "El anuncio vence en", valor: "10 días" });
    expect(cifras({ anuncios: [anuncio({ vence_en: dia(-2) })] }).anuncio).toMatchObject({ valor: "2 días", tono: "ambar" });
    expect(cifras({ anuncios: [anuncio({ vence_en: dia(3) })] }).anuncio).toMatchObject({ valor: "Vencido", tono: "rojo" });
    expect(cifras({ anuncios: [anuncio({ estado: "borrador", url: null, publicado_en: null, vence_en: null })] }).anuncio).toMatchObject({ valor: "Por publicar" });
    expect(cifras().anuncio).toMatchObject({ etiqueta: "Anuncio", valor: "No tiene", nota: "Todavía no está en Encuentra24" });
  });

  it("una visita que falta anotar se ve en ámbar", () => {
    expect(cifras({ clientes: [cliente("a")], visitas: [visita("v", "a", 1, "agendada")] }).visitas).toMatchObject({ nota: "Falta anotar una", tono: "ambar" });
  });

  it("de una vendida salen las del cierre, y ninguna habla de ofrecer", () => {
    const vendida = casa({ estado: "vendida" });
    const c = cifrasDeLaCasa(una({ casas: [vendida], clientes: [cliente("a", { etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 470_000, cierre_comision: 23_500, cierre_at: hace(5) })] }), HOY);
    expect(c.map((x) => x.id)).toEqual(["final", "comision", "dias", "visitas"]);
    expect(limpio(c[0].nota)).toBe("6 % menos que el de lista");
    // Los días que tardó dicen de cuándo a cuándo: no son los mismos que «en venta» si el anuncio es más nuevo que la casa.
    expect(c[2].nota).toMatch(/^Del \d+ [a-z]{3}( \d{4})? al 18 dic$/);
    // Con el anuncio más nuevo, también los de Encuentra24: los que decía «en venta» y los que dice el informe para el dueño.
    const conAnuncio = cifrasDeLaCasa(una({ casas: [vendida], anuncios: [anuncio({ publicado_en: dia(40) })], clientes: [cliente("a", { etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 470_000, cierre_at: hace(5) })] }), HOY);
    expect(conAnuncio[2]).toMatchObject({ valor: "95", nota: expect.stringMatching(/ al 18 dic · 35 en Encuentra24$/) });
    // Sin decir a quién: lo que se sabe, sin inventar un cierre.
    expect(cifrasDeLaCasa(una({ casas: [vendida] }), HOY).map((x) => x.id)).toEqual(["lista", "dias", "visitas", "interesados"]);
  });
});

describe("el enlace para pasarle a un cliente", () => {
  const de = (e: Entrada) => enlaceDelAnuncio(una(e));
  const suyo = "https://www.encuentra24.com/costa-rica-es/bienes-raices/123";
  const portada = "https://www.encuentra24.com/costa-rica-es";
  it("es el de su anuncio mientras se ve", () => {
    expect(de({ anuncios: [anuncio({ url: suyo })] })).toBe(suyo);
    expect(de({ casas: [casa({ url_e24: suyo })] })).toBe(suyo);
    for (const x of [{ estado: "vencido", vence_en: dia(3) }, { estado: "pausado" }, { estado: "borrador", url: null }] as const) expect(de({ casas: [casa({ url_e24: suyo })], anuncios: [anuncio({ url: suyo, ...x })] })).toBeNull();
    expect(de({})).toBeNull();
  });
  it("la portada de Encuentra24 no es el anuncio de nadie", () => {
    expect(de({ anuncios: [anuncio({ url: portada })] })).toBeNull();
    expect(de({ casas: [casa({ url_e24: suyo })], anuncios: [anuncio({ url: portada })] })).toBe(suyo);
  });
});

describe("qué abre el botón de «Qué sigue»", () => {
  const con = (sigue: Partial<NonNullable<Casa["sigue"]>> | null, falta: string[] = []) => accionDeSigue({ id: "k1", sigue: sigue as Casa["sigue"], falta });
  it("todo lo que se puede se hace sin salir de la ficha", () => {
    expect(con(null)).toBeNull();
    expect(con({ tipo: "resultado", visitaId: "v1", href: "/x" } as never)).toEqual({ que: "como_te_fue", visita: "v1" });
    expect(con({ hacer: "proponer", href: "/x" } as never)).toEqual({ que: "mandar" });
    expect(con({ hacer: "fotos", href: "/x" } as never)).toEqual({ que: "parte", ancla: "fotos" });
    expect(con({ hacer: "informe", href: "/x" } as never)).toEqual({ que: "ventana", ventana: "informe" });
    expect(con({ hacer: "datos", href: "/x" } as never, ["Sin fotos", "Descripción muy corta"])).toEqual({ que: "parte", ancla: "datos-descripcion" });
  });
  it("lo de otra pantalla se abre allá", () => {
    expect(con({ href: "/panel/conversaciones/c1" } as never)).toEqual({ que: "ir", href: "/panel/conversaciones/c1" });
    expect(con({ href: "/panel/propiedades/k1#interesados" } as never)).toEqual({ que: "parte", ancla: "interesados" });
  });
  it("cada cosa que falta tiene dónde arreglarse; lo del sitio web, no", () => {
    const donde = (t: string) => dondeSeArregla(t);
    expect(["Sin fotos", "Fotos sin mejorar con IA"].map(donde)).toEqual(["fotos", "fotos"]);
    expect(["Sin precio", "Sin zona", "Descripción muy corta", "Faltan los cuartos"].map(donde)).toEqual(["precio", "precio", "descripcion", "medidas"]);
    expect(donde("No está en el sitio web")).toBeNull();
  });
});

describe("el renglón de apoyo de «Qué sigue»", () => {
  const apoyo = (e: Entrada = {}) => apoyoDeSigue(una(e));
  const conOferta = (x = {}) => cliente("a", { etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 440_000, ultima_actividad_at: hace(6), ...x });

  it("de una oferta dice cuánto menos es, sin volver a decir el monto", () => {
    expect(una({ clientes: [conOferta()] }).sigue!.texto).toMatch(/\$440\.000/);
    expect(apoyo({ clientes: [conOferta()] })).toBe("Es 12 % menos que el precio");
    expect(apoyo({ clientes: [conOferta({ oferta_monto: 500_000 })] })).toBe("Es lo que pide");
    // En otra moneda no se compara, y el monto ya está arriba.
    expect(apoyo({ clientes: [conOferta({ oferta_moneda: "CRC", oferta_monto: 230_000_000 })] })).toBeNull();
  });
  it("con varias ofertas sí dice cuántas son y la mejor", () => {
    expect(apoyo({ clientes: [conOferta(), cliente("b", { etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 400_000 })] })).toBe("Ya tiene 2 ofertas; la mejor, $440.000, 12 % menos que el precio");
  });
  it("si falta anotar la venta dice para qué sirve, no lo mismo dos veces", () => {
    const vendida = una({ casas: [casa({ estado: "vendida" })] });
    expect(vendida.sigue!.texto).toBe(vendida.comoVa!.texto);
    expect(apoyoDeSigue(vendida)).toBe("Hasta entonces no cuenta en tus resultados");
  });
  it("una reservada sin decir por quién, o que ya venció, no lo repite", () => {
    expect(apoyo({ casas: [casa({ estado: "reservada" })] })).toBeNull();
  });
  it("lo que sí agrega se queda: por qué importan las fotos o por qué está pausada", () => {
    expect(apoyo({ casas: [casa({ fotos: 0 })] })).toBe("Sin fotos casi nadie pregunta");
    expect(apoyo({ casas: [casa({ estado: "inactiva" })] })).toBe("Pausada: no se le ofrece a nadie");
  });
  it("si las dos frases terminan en el mismo consejo, se da una vez", () => {
    const visitas = Array.from({ length: 6 }, (_, i) => visita(`v${i}`, "z", 40 + i, "realizada"));
    const c = una({ casas: [casa({ created_at: hace(90) })], clientes: [cliente("z", { etapa: "perdido", motivo_perdida: "Precio" })], visitas, anuncios: [anuncio({ publicado_en: dia(80) })] });
    expect(c.sigue!.texto).toBe("80 días publicada y ninguna oferta: vale la pena revisar el precio con el dueño");
    expect(c.comoVa!.texto).toBe("6 visitas y ninguna oferta: vale la pena revisar el precio con el dueño");
    expect(apoyoDeSigue(c)).toBe("6 visitas y ninguna oferta");
  });
});

describe("interesados, visitas e historia", () => {
  const todo = detalle({
    clientes: [cliente("a", { etapa: "negociando", propiedad_interes_id: "k1", oferta_monto: 470_000, nombre: "Ana Mora" }), cliente("b", { etapa: "visita", propiedad_interes_id: "k1", nombre: null })],
    visitas: [visita("v1", "a", 4, "realizada"), visita("v2", "b", -1, "confirmada")],
  });
  const filas = (d: typeof todo) => Object.fromEntries([...d.interesados, ...d.tambien].map((c) => [c.id, filaDeInteresado(c, HOY, d.visitas)]));
  const fila = (id: string) => filas(todo)[id];

  it("dice si la vio o cuándo viene, y la oferta contra el precio", () => {
    expect(fila("a")).toMatchObject({ nombre: "Ana Mora", oferta: { monto: "$470.000" } });
    expect(limpio(fila("a").oferta!.contra)).toBe("6 % menos");
    expect(limpio(fila("a").visito!.texto)).toBe("La vio hace 4 días");
    expect(fila("b").visito).toMatchObject({ texto: "Viene mañana", viene: true });
  });
  it("el último contacto se cuenta por días del calendario", () => {
    const contacto = (cuando: string) => limpio(filas(detalle({ clientes: [cliente("a", { propiedad_interes_id: "k1", ultima_actividad_at: cuando })] })).a.ultimoContacto);
    // Son las 12 en Costa Rica: ayer a las 3 de la tarde no llega a 24 horas, y hace 13 horas todavía era ayer.
    expect([hace(0, 1), hace(1, -3), hace(2), hace(0, 13)].map(contacto)).toEqual(["Hoy", "Ayer", "Hace 2 días", "Ayer"]);
  });
  it("una visita que ya pasó sin anotar no dice que no la vio", () => {
    const visito = (...visitas: ReturnType<typeof visita>[]) => {
      const dicho = filas(detalle({ clientes: [cliente("a", { propiedad_interes_id: "k1" })], visitas })).a.visito;
      return dicho && [limpio(dicho.texto), limpio(dicho.detalle)];
    };
    expect(visito()).toBeNull();
    expect(visito(visita("v1", "a", 1, "confirmada"))).toEqual(["Falta anotar", "Visita de ayer"]);
    expect(visito(visita("v1", "a", 11, "agendada"))).toEqual(["Falta anotar", "Visita del 12 dic"]);
    // Aunque antes la haya visto, lo que falta es lo último.
    expect(visito(visita("v1", "a", 1, "confirmada"), visita("v2", "a", 9, "realizada"))).toEqual(["Falta anotar", "Visita de ayer"]);
    // Y si ya viene otra, es la que cuenta.
    expect(visito(visita("v1", "a", 1, "confirmada"), visita("v2", "a", -1, "confirmada"))?.[0]).toBe("Viene mañana");
    expect(visito(visita("v1", "a", 1, "no_asistio"))).toEqual(["No llegó", "Visita de ayer"]);
    expect(visito(visita("v1", "a", 1, "no_asistio"), visita("v2", "a", 9, "realizada"))).toEqual(["La vio hace 9 días", null]);
    expect(visito(visita("v1", "a", 1, "cancelada"))).toBeNull();
  });
  it("la hora no se parte en dos renglones", () => {
    expect(horaEntera("Visita mañana, 9:00 a. m.")).toBe("Visita mañana, 9:00\u00a0a.\u00a0m.");
    expect(horaEntera("Atrasado 2 días · Llamarla")).toBe("Atrasado 2 días · Llamarla");
  });
  it("sin nombre se ve el teléfono una sola vez", () => {
    expect(fila("b")).toMatchObject({ nombre: "+506 8888 0001", bajoElNombre: null });
  });
  it("las visitas de hoy, ayer y mañana se dicen así", () => {
    expect([hace(0, -3), hace(1), hace(-1)].map((i) => limpio(cuandoDeVisita(i, HOY)))).toEqual(["Hoy, 3:00 p. m.", "Ayer, 12:00 p. m.", "Mañana, 12:00 p. m."]);
    expect(limpio(cuandoDeVisita(hace(-5), HOY))).toBe("Lunes 28 de diciembre, 12:00 p. m.");
  });
  it("lo que dijo de varias casas el mismo día se marca como dudoso", () => {
    const dijo = (segura: boolean, tambienVio: string[]) => loQueDijo({ dijeron: [{ texto: "Le gustó", cuando: hace(1), segura }], tambienVio } as never).aviso;
    expect(dijo(true, ["Casa en Belén"])).toBeNull();
    expect(dijo(false, [])).toBeNull();
    expect(dijo(false, ["Casa en Belén"])).toBe("Vio también Casa en Belén: puede hablar de otra.");
  });
  it("la historia dice cuándo, sin repetir claves", () => {
    const h = historiaDeLaCasa(todo.movimientos, HOY);
    expect(h.length).toBeGreaterThan(0);
    expect(new Set(h.map((x) => x.clave)).size).toBe(h.length);
    expect(h.every((x) => /^[A-ZÁÉÍÓÚ0-9]/.test(x.cuando))).toBe(true);
  });
});

describe("con qué texto se manda", () => {
  it("la ficha saluda por su nombre, y se presenta solo si no se han escrito", () => {
    expect(textoConFicha("Laura Mora", "Casa en Escazú", "Patricia Vargas", true)).toBe("Hola Laura, te paso la ficha de «Casa en Escazú», con sus fotos y sus datos. ¿Coordinamos una visita?");
    expect(textoConFicha(null, " Casa en Escazú ", "Patricia Vargas", false)).toBe("Hola, te escribe Patricia. Te paso la ficha de «Casa en Escazú», con sus fotos y sus datos. ¿Coordinamos una visita?");
    expect(textoConFicha("Laura", "Casa ".repeat(24), "Patricia", false).length).toBeLessThan(TOPE_PIE);
  });
  it("el enlace va antes de la pregunta", () => {
    expect(mensajeConEnlace("Hola Laura.\n\nCasa en Escazú, $500.000\n\n¿Te interesa?", "https://e24.test/1")).toBe(
      "Hola Laura.\n\nCasa en Escazú, $500.000\n\nAquí la puedes ver completa: https://e24.test/1\n\n¿Coordinamos una visita?",
    );
  });
});

describe("el orden de las fotos", () => {
  const f = (n: number, x: Partial<Foto> = {}): Foto => ({ url: `u${n}`, orden: n, ...x });
  const tres = [f(1), f(2, { mejorada_url: "m2" }), f(3)];
  const urls = (fotos: Foto[]) => ordenarFotos(fotos).map((x) => x.url);

  it("guarda el pedido y deja al final lo que llegó después", () => {
    expect(urls(ordenarSegun([...tres, f(4)], ["u3", "u1", "u2"])!)).toEqual(["u3", "u1", "u2", "u4"]);
    expect(ordenarSegun(tres, ["u2", "u2", "de-otra", "u1"])!.map((x) => [x.url, x.orden])).toEqual([["u2", 1], ["u1", 2], ["u3", 3]]);
    expect(ordenarSegun(tres, ["de-otra"])).toBeNull();
  });
  it("mover una respeta los bordes", () => {
    expect(mover(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(mover(["a", "b", "c"], 2, -4)).toEqual(["c", "a", "b"]);
    expect(mover(["a"], 5, 0)).toEqual(["a"]);
  });
  it("quitar y reponer la devuelve entera y en su lugar, aunque las demás se hayan movido", () => {
    const { quedan, quitadas } = quitarFotos(tres, ["u2"]);
    expect(quedan.map((x) => [x.url, x.orden])).toEqual([["u1", 1], ["u3", 2]]);
    const de = reponerFotos(ordenarSegun([...quedan, f(9)], ["u3", "u1"])!, quitadas);
    expect(urls(de.fotos)).toEqual(["u3", "u1", "u2", "u9"]);
    expect(de.fotos.find((x) => x.url === "u2")).toMatchObject({ mejorada_url: "m2" });
    // Dos veces no la repite.
    expect(reponerFotos(de.fotos, quitadas)).toMatchObject({ repuestas: 0, sobran: 0 });
  });
  it("si ya no caben, lo dice en vez de borrar otras", () => {
    const llena = Array.from({ length: 30 }, (_, i) => f(i + 10));
    const { fotos, sobran } = reponerFotos(llena, [{ foto: f(1), antes: [] }]);
    expect([fotos.length, sobran]).toEqual([30, 1]);
  });
  it("una ilustrativa vuelve a su lugar, sin pasar del tope y sin tocar la original", () => {
    const v = (url: string) => ({ url, tipo: "amueblada" as const }) as NonNullable<Foto["variantes"]>[number];
    const con = [f(1, { mejorada_url: "m1", variantes: [v("a"), v("c")] })];
    const [vuelta] = reponerVariante(con, "u1", v("b"), 1, 6);
    expect(vuelta).toMatchObject({ url: "u1", mejorada_url: "m1" });
    expect(vuelta!.variantes!.map((x) => x.url)).toEqual(["a", "b", "c"]);
    expect(reponerVariante(con, "u1", v("b"), 0, 2)[0].variantes).toHaveLength(2);
    expect(reponerVariante(con, "u1", v("a"), 0, 6)[0].variantes).toHaveLength(2);
  });
});
