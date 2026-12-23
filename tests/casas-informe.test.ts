import { describe, expect, it } from "vitest";
import { compradoresDe, elegidoDe, informeDueno, revisarElegido, textoInforme, TOPES_INFORME } from "../lib/fichas/informe-texto";
import { rangoDe, type Periodo } from "../lib/panel/periodos";
import { AHORA, anuncio, casa, cliente, detalle, dia, hace, visita, ZONA, type Entrada } from "./casas-base";

// Lo que se le puede contar al dueño: cuánto se ha movido su casa, qué dijeron de ella y qué sigue. Nunca quién la vio ni cuánto ofreció.

const informe = (e: Entrada, periodo: Periodo = "30") => informeDueno(detalle(e), rangoDe(periodo, AHORA, ZONA), { ahora: AHORA, zona: ZONA });
const nota = (contacto_id: string, dias: number, texto: string, tipo = "nota") => ({ contacto_id, tipo, texto, created_at: hace(dias) });
/** Como queda en la Historia al anotar cómo salió una visita. */
const comoFue = (contacto_id: string, dias: number, texto: string, titulo = "Casa en Escazú") => [nota(contacto_id, dias, `Fue a ver la casa ${titulo}`, "visita"), nota(contacto_id, dias, `Cómo fue la visita: ${texto}`)];
const cifra = (i: ReturnType<typeof informe>, id: string) => i.cifras.find((c) => c.id === id);

const LAURA = cliente("c1", { nombre: "Laura Méndez", telefono: "+50688880011", propiedad_interes_id: "k1", etapa: "negociando", oferta_monto: 460_000, anuncio_id: "a1", created_at: hace(12) });
const ROBERT = cliente("c2", { nombre: "Robert Miller", telefono: "+13055550199", propiedad_interes_id: "k1", etapa: "visita", anuncio_id: "a1", created_at: hace(35) });
const DIEGO = cliente("c3", { nombre: "Diego Araya", telefono: "+50688880013", propiedad_interes_id: "k1", etapa: "perdido", motivo_perdida: "No le alcanzó el dinero" });
const SIN_OFERTA = { ...LAURA, oferta_monto: null, etapa: "visita" as const };
const PUESTO = anuncio({ publicado_en: dia(41), vence_en: dia(-20) });
const COMPLETA: Entrada = {
  clientes: [LAURA, ROBERT, DIEGO],
  anuncios: [PUESTO],
  visitas: [visita("v1", "c1", 9, "realizada"), visita("v2", "c2", 50, "realizada"), visita("v3", "c3", 20, "realizada"), visita("v4", "c1", -2, "confirmada"), visita("v5", "c2", 3, "no_asistio"), visita("v6", "c3", 2, "agendada")],
  actividades: [
    ...comoFue("c1", 9, "A Laura le encantó la terraza"),
    ...comoFue("c3", 20, "Ofrecería $430.000, el banco no le presta más"),
    ...comoFue("c2", 50, "Robert la vio un poco lejos"),
    nota("c1", 5, "Oferta de $460.000 por Casa en Escazú", "oferta"),
    nota("c2", 4, "Le propuse Casa en Escazú (P-001)", "mensaje"),
  ],
};

describe("lo que se cuenta", () => {
  it("las cifras de esos días y las de antes, sin decir que son de siempre", () => {
    const i = informe(COMPLETA);
    expect(i.casa).toEqual({ id: "k1", codigo: "P-001", titulo: "Casa en Escazú", zona: "Escazú" });
    expect(i.periodo).toBe("Del 24 de noviembre al 23 de diciembre de 2026");
    expect(i.cifras.map((c) => [c.id, c.valor, c.etiqueta, c.detalle])).toEqual([
      ["dias", "41", "Días publicada", null],
      ["visitas", "2", "Visitas hechas", "3 desde septiembre"],
      ["vienen", "1", "Visita por venir", null],
      ["interesados", "2", "Personas interesadas hoy", null],
      ["contactos", "1", "Contacto desde el anuncio", "2 desde noviembre"],
      ["ofertas", "1", "Oferta en conversación", null],
    ]);
  });

  it("sin la fecha del anuncio no se inventa cuánto lleva; sin anuncio, nadie escribió por él", () => {
    const i = informe({});
    expect(cifra(i, "dias")).toBeUndefined();
    expect(cifra(i, "contactos")).toBeUndefined();
    expect(cifra(i, "visitas")).toMatchObject({ valor: "0", etiqueta: "Visitas hechas", detalle: null });
    // Vencido: los días que dice el panel ya no son días publicada.
    expect(cifra(informe({ anuncios: [anuncio({ estado: "vencido", publicado_en: dia(41), vence_en: dia(3) })] }), "dias")).toBeUndefined();
    // Si nadie la está ofreciendo, los ceros no dicen nada; lo que sí hay, se cuenta.
    expect(informe({ casas: [casa({ estado: "inactiva" })] }).cifras.map((c) => c.id)).toEqual(["visitas"]);
    expect(informe({ ...COMPLETA, casas: [casa({ estado: "inactiva" })] }).cifras.map((c) => c.id)).toEqual(expect.arrayContaining(["visitas", "vienen", "interesados"]));
    // En un alquiler casi nunca hay ofertas: un cero ahí no dice nada.
    expect(cifra(informe({ casas: [casa({ operacion: "alquiler", precio: 1_500 })] }), "ofertas")).toBeUndefined();
  });

  it("solo lo que de verdad se hizo, y esos días", () => {
    expect(informe(COMPLETA).hecho).toEqual(["Está publicada en Encuentra24 desde el 12 de noviembre.", "Se muestra con 8 fotos.", "Se la ofrecimos a una persona que busca algo así."]);
    expect(informe(COMPLETA, "mes_pasado").hecho.join(" ")).not.toMatch(/ofrecimos/);
    expect(informe({ casas: [casa({ codigo: "DP-AB12CD", fotos: 2 })] }).hecho).toEqual(["Está en nuestro sitio web."]);
    expect(informe({ casas: [casa({ fotos: 0 })] }).hecho).toEqual([]);
    expect(informe({ casas: [casa({ fotos: 0, url_e24: "https://www.encuentra24.com/1" })] }).hecho).toEqual(["Está publicada en Encuentra24."]);
    expect(informe({ anuncios: [anuncio({ publicado_en: "2025-11-12", vence_en: dia(-20) })] }).hecho[0]).toBe("Está publicada en Encuentra24 desde el 12 de noviembre de 2025.");
  });

  it("el periodo no empieza antes de que entrara la casa", () => {
    expect(informe({ casas: [casa({ created_at: hace(9) })] }).periodo).toBe("Del 14 al 23 de diciembre de 2026");
    expect(informe({}, "todo").periodo).toBe("Del 14 de septiembre al 23 de diciembre de 2026");
    expect(informe({}, "mes_pasado").periodo).toBe("Del 1 al 30 de noviembre de 2026");
    expect(informe({ casas: [casa({ created_at: "2025-12-01T18:00:00Z" })] }, "todo").periodo).toBe("Del 1 de diciembre de 2025 al 23 de diciembre de 2026");
    expect(informe({ casas: [casa({ created_at: hace(0, 2) })] }).periodo).toBe("23 de diciembre de 2026");
    // Un mes en que todavía no la llevaba: se cuenta lo que hay desde que entró.
    expect(informe({ casas: [casa({ created_at: hace(9) })] }, "mes_pasado").periodo).toBe("Del 14 al 23 de diciembre de 2026");
    // Si es todo, no hace falta decir cuántas desde cuándo.
    expect(cifra(informe(COMPLETA, "todo"), "visitas")).toMatchObject({ valor: "3", detalle: null });
  });
});

describe("lo que dijeron", () => {
  it("lo de esos días, sin nombres; lo que habla de dinero o de la persona no va si ella no lo elige", () => {
    const i = informe(COMPLETA);
    expect(i.comentarios).toEqual([
      { id: expect.any(String), texto: "A quien la vio le encantó la terraza", revisar: null },
      { id: expect.any(String), texto: "Ofrecería cierta cifra, el banco no le presta más", revisar: "Habla de dinero. Habla de algo personal." },
    ]);
    expect(new Set(i.comentarios.map((c) => c.id)).size).toBe(2);
    expect(elegidoDe(i).comentarios).toEqual(["A quien la vio le encantó la terraza"]);
  });

  it("una nota de los días siguientes, o de quien también vio otra, la lee ella antes", () => {
    const despues = informe({ clientes: [LAURA], visitas: [visita("v1", "c1", 9, "realizada")], actividades: [nota("c1", 8, "Le quedó chica")] });
    expect(despues.comentarios).toMatchObject([{ texto: "Le quedó chica", revisar: "Lo anotaste después, no al contar la visita." }]);
    const otra = casa({ id: "k2", codigo: "P-002", titulo: "Casa en Belén" });
    const dos = informe({ casas: [casa(), otra], clientes: [LAURA], visitas: [visita("v1", "c1", 9, "realizada"), visita("v2", "c1", 9, "realizada", "k2")], actividades: [nota("c1", 8, "Le quedó chica")] });
    expect(dos.comentarios).toMatchObject([{ revisar: "En esos días también vio Casa en Belén: puede hablar de esa." }]);
  });

  it("uno largo se corta y nunca van tantos que nadie los lea", () => {
    const clientes = Array.from({ length: 9 }, (_, n) => cliente(`x${n}`, { nombre: `Persona ${n}`, propiedad_interes_id: "k1" }));
    const i = informe({ clientes, visitas: clientes.map((c, n) => visita(`v${n}`, c.id, n + 1, "realizada")), actividades: clientes.flatMap((c, n) => comoFue(c.id, n + 1, `Le gustó la cocina ${"y el jardín ".repeat(40)}`)) });
    expect(i.comentarios).toHaveLength(9);
    expect(elegidoDe(i).comentarios).toHaveLength(TOPES_INFORME.comentarios);
    expect(i.comentarios[0]!.texto.length).toBeLessThanOrEqual(TOPES_INFORME.letras);
    expect(i.comentarios[0]!.texto).toMatch(/^Le gustó la cocina y el jardín.*[^\s,]…$/);
  });
});

describe("la comparación", () => {
  const otras = [450_000, 480_000, 520_000].map((precio, n) => casa({ id: `o${n}`, codigo: `O-${n}`, titulo: `Otra ${n}`, precio }));
  it("contra las otras que lleva, nunca como valor de mercado y sin decir cuáles", () => {
    const { comparacion } = informe({ casas: [casa(), ...otras] });
    expect(comparacion).toBe("Sale a $2.000 por m²: un 4 % más que las otras 3 casas en venta que tenemos en Escazú, que andan por $1.920. Es solo contra las que llevamos nosotros, no un avalúo.");
    expect(comparacion).not.toMatch(/Otra/);
    const lotes = [100, 100, 100, 100].map((precio, n) => casa({ id: n ? `l${n}` : "k1", codigo: `L-${n}`, tipo: "lote", precio: precio * 400, zona: `Zona ${n}` }));
    expect(informe({ casas: lotes }).comparacion).toBe("Sale a $100 por m², igual que los otros 3 lotes en venta que tenemos. Es solo contra los que llevamos nosotros, no un avalúo.");
    const rentas = [1_500, 1_800, 1_900, 2_000].map((precio, n) => casa({ id: n ? `r${n}` : "k1", codigo: `R-${n}`, operacion: "alquiler", precio }));
    expect(informe({ casas: rentas }).comparacion).toBe("Sale a $6,00 por m² al mes: un 21 % menos que las otras 3 casas en alquiler que tenemos en Escazú, que andan por $7,60. Es solo contra las que llevamos nosotros, no un avalúo.");
  });
  it("con menos de 3 parecidas no se compara; con un dato que no se cree, tampoco, y se le dice a ella", () => {
    expect(informe({ casas: [casa(), ...otras.slice(1)] }).comparacion).toBeNull();
    const rara = informe({ casas: [casa({ precio: 5_000_000 }), ...otras] });
    expect(rara.comparacion).toBeNull();
    expect(rara.antes).toContain("El precio o los metros parecen mal escritos: por eso no va la comparación.");
  });
});

describe("lo que sigue", () => {
  it("las visitas que vienen, la oferta sin decir de cuánto y con quién se sigue hablando", () => {
    expect(informe(COMPLETA).sigue).toEqual([
      "Viene una visita: viernes 25 de diciembre a las 12:00 p. m.",
      "Estamos conversando una oferta: le cuento los detalles en persona.",
      "Seguimos hablando con 2 personas que ya la vieron.",
    ]);
    const vienen = (n: number) => informe({ clientes: [LAURA], visitas: Array.from({ length: n }, (_, x) => visita(`v${x}`, "c1", -1 - x, "agendada")) }).sigue[0];
    expect(vienen(2)).toBe("Vienen 2 visitas: jueves 24 de diciembre a las 12:00 p. m. y viernes 25 de diciembre a las 12:00 p. m.");
    expect(vienen(5)).toBe("Vienen 5 visitas; la próxima, jueves 24 de diciembre a las 12:00 p. m.");
  });

  it("si la ven y no ofrecen, o nadie la ve, propone hablar; nunca una cifra", () => {
    const visitas = [3, 5, 8, 11, 15].map((d, n) => visita(`v${n}`, "c1", d, "realizada"));
    expect(informe({ clientes: [SIN_OFERTA], visitas }).sigue.at(-1)).toBe("La han visto 5 veces y todavía no hay ofertas: le propongo que revisemos juntos el precio.");
    expect(informe({ casas: [casa({ operacion: "alquiler", precio: 1_500 })], clientes: [SIN_OFERTA], visitas }).sigue.at(-1)).toBe("La han visto 5 veces y nadie se ha decidido: le propongo que revisemos juntos el precio.");
    expect(informe({}).sigue).toEqual(["En los últimos 30 días nadie la ha visitado: le propongo que revisemos juntos la foto principal, el título y el precio."]);
    expect(informe({ clientes: [SIN_OFERTA], visitas: visitas.slice(0, 1) }).sigue.at(-1)).toBe("Llevamos más de 3 meses ofreciéndola y todavía no hay ofertas: le propongo que conversemos del precio.");
    expect(informe({ casas: [casa({ created_at: hace(5) })] }).sigue).toEqual(["Seguimos ofreciéndola y le aviso apenas haya novedades."]);
  });

  it("si ya hubo una oferta y se cayó, no dice que no ha habido", () => {
    const visitas = [3, 5, 8, 11, 15].map((d, n) => visita(`v${n}`, "c1", d, "realizada"));
    const i = informe({ clientes: [SIN_OFERTA], visitas, actividades: [nota("c1", 20, "Oferta de $460.000 por Casa en Escazú", "oferta")] });
    expect(i.sigue.join(" ")).not.toMatch(/no hay ofertas/);
    expect(i.sigue.at(-1)).toBe("Hubo una oferta que no llegó a cerrarse: le propongo que revisemos juntos el precio.");
  });

  it("reservada, en pausa o ya vendida", () => {
    const hasta = nota("c1", 2, "Reservó Casa en Escazú (P-001) hasta el 15 de enero de 2027");
    const reservada = informe({ casas: [casa({ estado: "reservada" })], clientes: [LAURA], actividades: [hasta] });
    expect(reservada.sigue).toEqual(["Está reservada hasta el 15 de enero de 2027: falta firmar."]);
    expect(informe({ casas: [casa({ estado: "reservada" })] }).sigue).toEqual(["Está reservada: falta firmar."]);
    expect(informe({ casas: [casa({ estado: "inactiva" })] }).sigue).toEqual(["Por ahora está en pausa: no se la estamos ofreciendo a nadie."]);

    const compro = { ...LAURA, etapa: "cerrado" as const, cierre_propiedad_id: "k1", cierre_precio: 480_000, cierre_at: hace(4) };
    const vendida = informe({ casas: [casa({ estado: "vendida" })], clientes: [compro, ROBERT], anuncios: [anuncio({ estado: "pausado", publicado_en: dia(41), vence_en: dia(11) })], visitas: [visita("v1", "c1", 9, "realizada")] });
    expect(vendida.hecho[0]).toBe("Se vendió el 19 de diciembre.");
    expect(vendida.sigue).toEqual([]);
    expect(vendida.cifras.map((c) => [c.id, c.valor, c.etiqueta])).toEqual([["dias", "37", "Días hasta la venta"], ["visitas", "1", "Visita hecha"], ["contactos", "1", "Contacto desde el anuncio"]]);
    expect(JSON.stringify(vendida)).not.toMatch(/480|Laura/);
    expect(informe({ casas: [casa({ estado: "alquilada", operacion: "alquiler" })] }).hecho[0]).toBe("Ya se alquiló.");
  });
});

describe("antes de mandarlo", () => {
  it("le dice a ella lo que falta para que el informe diga la verdad", () => {
    const i = informe({ ...COMPLETA, casas: [casa({ fotos: 2, precio: null })], anuncios: [anuncio({ estado: "vencido", publicado_en: dia(41), vence_en: dia(3) })], actividades: [] });
    expect(i.antes).toEqual([
      "Hay una visita sin anotar cómo salió: no se cuenta.",
      "De 2 visitas no anotaste qué dijeron.",
      "El anuncio está vencido: renuévalo antes de contarle cómo va.",
      "Revisa la ficha: solo 2 fotos (mejor 6 o más) y sin precio.",
    ]);
    expect(i.hecho.join(" ")).not.toMatch(/Encuentra24/);
    expect(informe({ anuncios: [anuncio()] }).antes).toEqual([]);
    expect(informe({}).antes).toEqual(["Hoy no tiene anuncio publicado en Encuentra24."]);
    expect(informe({ casas: [casa({ estado: "inactiva" })] }).antes).toEqual([]);
  });
});

describe("el texto para WhatsApp", () => {
  it("lleva lo elegido, con el nombre del dueño si se sabe", () => {
    const i = informe(COMPLETA);
    expect(textoInforme(i, elegidoDe(i), "Carlos R.")).toBe(
      [
        "Hola, Carlos. Le cuento cómo va *Casa en Escazú*.",
        "Del 24 de noviembre al 23 de diciembre de 2026",
        "",
        "• 41 días publicada",
        "• 2 visitas hechas (3 desde septiembre)",
        "• 1 visita por venir",
        "• 2 personas interesadas hoy",
        "• 1 contacto desde el anuncio (2 desde noviembre)",
        "• 1 oferta en conversación",
        "",
        "*Qué dijeron quienes la vieron*",
        "• A quien la vio le encantó la terraza",
        "",
        "*Lo que hicimos*",
        "• Está publicada en Encuentra24 desde el 12 de noviembre.",
        "• Se muestra con 8 fotos.",
        "• Se la ofrecimos a una persona que busca algo así.",
        "",
        "*Lo que sigue*",
        "• Viene una visita: viernes 25 de diciembre a las 12:00 p. m.",
        "• Estamos conversando una oferta: le cuento los detalles en persona.",
        "• Seguimos hablando con 2 personas que ya la vieron.",
        "",
        "Cualquier duda, me dice.",
      ].join("\n"),
    );
  });
  it("saluda con el trato y el nombre: el trato solo no es nadie", () => {
    const i = informe({});
    const hola = (dueno: string) => textoInforme(i, elegidoDe(i), dueno).split(" Le cuento")[0];
    expect(hola("Doña Cecilia")).toBe("Hola, doña Cecilia.");
    expect(hola("don Luis Fernando Mora")).toBe("Hola, don Luis.");
    expect(hola("Sra. Rojas")).toBe("Hola, Sra. Rojas.");
    expect(hola("Familia Rojas Mora")).toBe("Hola, familia Rojas.");
    expect(hola("DORA CASTRO")).toBe("Hola, Dora.");
    expect(hola("María de los Ángeles")).toBe("Hola, María.");
    // Con el trato solo, o con el nombre de una empresa, mejor sin nombre.
    expect(hola("Doña")).toBe("Hola.");
    expect(hola("Inversiones Rojas S.A.")).toBe("Hola.");
  });
  it("sin lo que ella quitó", () => {
    const otras = [450_000, 480_000, 520_000].map((precio, n) => casa({ id: `o${n}`, codigo: `O-${n}`, titulo: `Otra ${n}`, precio }));
    const i = informe({ ...COMPLETA, casas: [casa(), ...otras] });
    expect(textoInforme(i, elegidoDe(i), null)).toMatch(/\*El precio\*\nSale a \$2\.000/);
    const corto = textoInforme(i, { comentarios: [" ", "Le gustó la cocina"], hecho: [], sigue: [], comparacion: false }, null);
    expect(corto).toMatch(/^Hola\. Le cuento/);
    expect(corto).toMatch(/• Le gustó la cocina\n\nCualquier duda/);
    expect(corto).not.toMatch(/Lo que (hicimos|sigue)|El precio/);
    expect(textoInforme(i, elegidoDe(i), "+506 8888 0000")).toMatch(/^Hola\. Le/);
  });
});

describe("nunca sale quién la vio, cómo encontrarlo ni cuánto ofreció", () => {
  const SECRETO = /laura|m[eé]ndez|robert|miller|diego|araya|8888|0011|305|0199|460|430|@|alcanzó/i;
  const raras = [...comoFue("c1", 8, "Laura Mendez (8888-0011) dice que con 460 mil la compra; su esposo Robert está de acuerdo"), nota("c3", 19, "Diego: laura.m@correo.com, $430.000")];

  it("en lo que arma el código, con cualquier periodo", () => {
    for (const periodo of ["30", "mes", "mes_pasado", "todo"] as const) {
      const i = informe({ ...COMPLETA, actividades: [...COMPLETA.actividades!, ...raras] }, periodo);
      const todo = `${JSON.stringify(i)} ${textoInforme(i, { ...elegidoDe(i), comentarios: i.comentarios.map((c) => c.texto) }, null)}`;
      expect(todo, periodo).not.toMatch(SECRETO);
    }
  });

  it("en lo que ella edita antes del PDF: se vuelve a limpiar y se le dice", () => {
    const nombres = compradoresDe(detalle(COMPLETA));
    expect([...nombres].sort()).toEqual(["Diego Araya", "Laura Méndez", "Robert Miller"]);
    const editado = { comentarios: ["A Laura Méndez le gustó, ofrece $460.000", "", "Le gustó la cocina"], hecho: ["Le mandamos el plano a Robert"], sigue: ["Le propongo bajarla a $480.000"], comparacion: true };
    const { elegido, quite } = revisarElegido(editado, nombres);
    expect(JSON.stringify(elegido)).not.toMatch(SECRETO);
    expect(elegido).toEqual({
      comentarios: ["A quien la vio le gustó, ofrece cierta cifra", "Le gustó la cocina"],
      hecho: ["Le mandamos el plano a quien la vio"],
      // El precio del que habla ella es el de la casa: eso sí va.
      sigue: ["Le propongo bajarla a $480.000"],
      comparacion: true,
    });
    expect(quite).toBe(true);
    expect(revisarElegido({ comentarios: ["le gustó la cocina  "], hecho: [], sigue: [], comparacion: false }, nombres)).toEqual({ elegido: { comentarios: ["Le gustó la cocina"], hecho: [], sigue: [], comparacion: false }, quite: false });
  });

  it("en lo que hicimos y lo que sigue tampoco: ni el teléfono ni cuánto ofrecieron", () => {
    const editado = { comentarios: [], hecho: ["Llamé a Laura al 8888-0011 y ofreció $460.000", "Está en https://www.encuentra24.com/1"], sigue: ["Escribirle a robert@correo.com"], comparacion: false };
    expect(revisarElegido(editado, compradoresDe(detalle(COMPLETA)))).toEqual({
      elegido: { comentarios: [], hecho: ["Llamé a quien la vio y ofreció cierta cifra", "Está en https://www.encuentra24.com/1"], sigue: ["Escribirle"], comparacion: false },
      quite: true,
    });
  });

  it("y lo que llega del navegador no puede ser un libro", () => {
    const { elegido } = revisarElegido({ comentarios: Array(40).fill("Le gustó"), hecho: Array(40).fill("x ".repeat(400)), sigue: [], comparacion: true }, []);
    expect(elegido.comentarios).toHaveLength(TOPES_INFORME.comentarios);
    expect(elegido.hecho).toHaveLength(TOPES_INFORME.lineas);
    expect(elegido.hecho[0]!.length).toBeLessThanOrEqual(TOPES_INFORME.letrasLinea);
  });
});
