import { describe, expect, it } from "vitest";
import { direccionDeLista } from "@/app/panel/conversaciones/lista-reglas";
import { porQueEncaja, type CasaPropuesta, type ClientePropuesta } from "@/lib/crm/propuestas";
import { cuantosSon, type AvisoPanel } from "@/lib/panel/atencion-reglas";
import type { Chat } from "@/lib/panel/chat";
import { aFormulario, bien, esSeguro, mal, type Resultado } from "@/lib/panel/resultado";
import { abrirEnFila, altoDeCaja, anclaDeCasa, casaPedida, casasDeRevisar, conEscrito, cuantoBaja, desdeCual, hechosDe, listaDeCodigos, loDeAntes, loQueSigue, nombresRepetidos, parDe, RENGLONES_DE_AVISO, resumenRevisar, resumenSobre, siguienteDe, sinPreguntarDosVeces, textosPorChat, vistaDe, type DudaLeida, type GrupoDeCasa } from "@/lib/panel/revisar-reglas";
import { contadoresDe } from "@/lib/panel/secciones";

// Miércoles 23 de diciembre de 2026, 11:00 a. m. en Costa Rica.
const AHORA = new Date("2026-12-23T17:00:00Z");
const ZONA = "America/Costa_Rica";

const casa = (id: string, extra: Partial<CasaPropuesta> = {}): CasaPropuesta => ({
  id,
  codigo: `DP-${id}`,
  titulo: `Casa ${id}`,
  tipo: "casa",
  operacion: "venta",
  precio: 520000,
  moneda: "USD",
  zona: "Escazú",
  canton: "Escazú",
  habitaciones: 3,
  banos: 2.5,
  estado: "activa",
  created_at: "2026-12-20T17:00:00Z",
  foto: null,
  ...extra,
});
const cliente = (id: string, extra: Partial<ClientePropuesta> = {}): ClientePropuesta => ({
  id,
  nombre: `Cliente ${id}`,
  telefono: "+50688880001",
  etapa: "interesado",
  busca: { operacion: "venta", zonas: ["Escazú"] },
  ultimo_mensaje_cliente_at: "2026-12-23T12:00:00Z",
  ...extra,
});
const con = (c: ClientePropuesta, porque = ["Busca en Escazú"], razon: string | null = null) => ({ cliente: c, porque, ventana: { abierta: razon === null, razon } });
const grupo = (c: CasaPropuesta, ...clientes: GrupoDeCasa["clientes"]): GrupoDeCasa => ({ casa: c, clientes });

describe("qué pestaña se abre", () => {
  const hay = { respuestas: 2, casas: 3 };
  it("la que se pide manda, aunque esté vacía", () => {
    expect(vistaDe({ ver: "casas" }, { respuestas: 5, casas: 0 })).toBe("casas");
    expect(vistaDe({ ver: "respuestas" }, { respuestas: 0, casas: 3 })).toBe("respuestas");
  });
  it("la dirección de siempre (#casas-para-clientes) lleva a las casas", () => expect(vistaDe({ ancla: "#casas-para-clientes" }, hay)).toBe("casas"));
  it("también la de una sola casa, la que enlaza Inicio", () => {
    expect(vistaDe({ ancla: `#${anclaDeCasa("0b5a27bb")}` }, hay)).toBe("casas");
    expect(vistaDe({ ancla: "#casado" }, hay)).toBe("respuestas");
  });
  it("baja hasta esa casa solo cuando su pestaña ya se ve: escondida no hay a dónde bajar", () => {
    const ancla = `#${anclaDeCasa("0b5a27bb")}`;
    expect(casaPedida("casas", ancla)).toBe("casa-0b5a27bb");
    expect(casaPedida("respuestas", ancla)).toBeNull();
    expect(casaPedida("casas", "#casas-para-clientes")).toBeNull();
    expect(casaPedida("casas", "")).toBeNull();
  });
  it("con ?chat= abre a esa persona, aunque ya no espere nada", () => expect(vistaDe({ chat: "x" }, { respuestas: 0, casas: 3 })).toBe("respuestas"));
  it("sin pedir nada: primero quien espera; si nadie espera, las casas", () => {
    expect(vistaDe({}, hay)).toBe("respuestas");
    expect(vistaDe({}, { respuestas: 0, casas: 3 })).toBe("casas");
    expect(vistaDe({}, { respuestas: 0, casas: 0 })).toBe("respuestas");
  });
  it("una pestaña que no existe no rompe nada", () => expect(vistaDe({ ver: "otra" }, hay)).toBe("respuestas"));
});

describe("lo que sigue cuando ya no queda nadie por revisar", () => {
  const aviso = (tipo: AvisoPanel["tipo"], urgencia: AvisoPanel["urgencia"], cuantos?: number): AvisoPanel => ({ clave: `${tipo}-${urgencia}`, tipo, urgencia, titulo: tipo, href: "/panel", accion: "Ver", ...(cuantos ? { cuantos } : {}) });
  const avisos = [
    aviso("hablar", "ya"),
    aviso("sin_contestar", "ya"),
    aviso("respuesta", "ya"),
    aviso("visita_hoy", "hoy"),
    aviso("visita_sin_confirmar", "hoy"),
    aviso("seguimiento", "hoy", 12),
    aviso("visita_sin_resultado", "pronto", 3),
  ];
  it("ni los que esperan, que van arriba, ni las visitas de hoy ya confirmadas, que no piden nada", () =>
    expect(loQueSigue(avisos).map((a) => a.tipo)).toEqual(["visita_sin_confirmar", "seguimiento", "visita_sin_resultado"]));
  it("lo de hoy cuenta igual que la campana y el menú", () => {
    const deHoy = loQueSigue(avisos).filter((a) => a.urgencia === "hoy");
    // La campana suma además a los que esperan.
    expect(cuantosSon(deHoy) + 3).toBe(contadoresDe(avisos).avisos?.n);
  });
});

describe("quién sigue al resolver uno", () => {
  it("el que le seguía en la fila, no el primero", () => expect(siguienteDe(["a", "b", "c", "d"], ["a", "c", "d"], "b")).toBe("c"));
  it("si era el último, el de antes", () => expect(siguienteDe(["a", "b", "c"], ["a", "b"], "c")).toBe("b"));
  it("si el que seguía también salió, el que venga después", () => expect(siguienteDe(["a", "b", "c", "d"], ["a", "d"], "b")).toBe("d"));
  it("sirve también antes de que la fila se ponga al día", () => expect(siguienteDe(["a", "b", "c"], ["a", "b", "c"], "a")).toBe("b"));
  it("sin nadie más, null", () => {
    expect(siguienteDe(["a"], [], "a")).toBeNull();
    expect(siguienteDe(["a"], ["a"], "a")).toBeNull();
  });
  it("si solo quedan los que acaban de llegar, el primero de ellos", () => expect(siguienteDe(["a"], ["z", "y"], "a")).toBe("z"));
});

describe("a quién se abre cuando cambia la fila o la dirección", () => {
  const antes = { ids: ["a", "b", "c"], pedida: "b", elegida: "b" };
  it("si sigue esperando, no se mueve, aunque lleguen otros o cambie el orden", () => {
    expect(abrirEnFila(antes, { ids: ["z", "b", "a", "c"], pedida: "b" }, null)).toBeNull();
    expect(abrirEnFila(antes, { ids: antes.ids, pedida: null }, null)).toBeNull();
  });
  it("si la resolvió ella, pasa a la que sigue sin decir nada", () => expect(abrirEnFila(antes, { ids: ["a", "c"], pedida: "b" }, "b")).toEqual({ elegida: "c", seFue: null }));
  it("si salió sola (la atendió en otro lado), pasa a la que sigue y dice quién se fue", () =>
    expect(abrirEnFila(antes, { ids: ["a", "c"], pedida: "b" }, null)).toEqual({ elegida: "c", seFue: "b" }));
  it("al resolver la última no queda nadie", () => expect(abrirEnFila({ ids: ["b"], pedida: "b", elegida: "b" }, { ids: [], pedida: "b" }, "b")).toEqual({ elegida: null, seFue: null }));
  it("con ?chat= de otra persona, abre a esa", () => expect(abrirEnFila(antes, { ids: antes.ids, pedida: "c" }, null)).toEqual({ elegida: "c", seFue: null }));
  it("con ?chat= de alguien que ya no espera, se queda en la que estaba y lo dice", () => expect(abrirEnFila(antes, { ids: antes.ids, pedida: "x" }, null)).toEqual({ elegida: "b", seFue: "x" }));
  it("la dirección que se pone al día sola (la que ya está abierta) no cambia nada", () =>
    expect(abrirEnFila({ ids: ["a", "c"], pedida: "b", elegida: "c" }, { ids: ["a", "c"], pedida: "c" }, "b")).toBeNull());
  it("si no había nadie y llega alguien, se abre", () => {
    expect(abrirEnFila({ ids: [], pedida: null, elegida: null }, { ids: ["n"], pedida: null }, "b")).toEqual({ elegida: "n", seFue: null });
    expect(abrirEnFila({ ids: [], pedida: null, elegida: null }, { ids: [], pedida: null }, "b")).toBeNull();
  });
});

describe("nombres repetidos", () => {
  it("dos personas distintas con el mismo nombre, sin importar tildes ni mayúsculas", () =>
    expect([...nombresRepetidos([{ id: "1", nombre: "Natalia Quesada" }, { id: "2", nombre: "natália quesada " }, { id: "3", nombre: "Laura" }])].sort()).toEqual(["1", "2"]));
  it("la misma persona en dos casas no se repite, y quien no tiene nombre tampoco", () =>
    expect(nombresRepetidos([{ id: "1", nombre: "Laura" }, { id: "1", nombre: "Laura" }, { id: "2", nombre: null }, { id: "3", nombre: null }]).size).toBe(0));
});

describe("las casas para mostrar", () => {
  it("con su precio, sus datos y cuándo entró, en la hora de la corredora", () => {
    // 10:30 p. m. del 22 en Costa Rica ya es 23 en UTC: entró ayer, no hoy.
    const [c] = casasDeRevisar([grupo(casa("a", { created_at: "2026-12-23T04:30:00Z" }), con(cliente("1")))], AHORA, ZONA);
    expect(c).toMatchObject({ precio: "$520.000", datos: ["Escazú", "3 cuartos", "2½ baños"], entro: "ayer" });
  });
  it("los alquileres dicen que es al mes, los colones van con ₡ y sin precio lo dice", () => {
    const precios = casasDeRevisar(
      [grupo(casa("a", { operacion: "alquiler", precio: 850000, moneda: "CRC" }), con(cliente("1"))), grupo(casa("b", { precio: null, zona: " ", habitaciones: 1, banos: null }), con(cliente("1")))],
      AHORA,
      ZONA,
    );
    expect(precios.map((c) => c.precio)).toEqual(["₡850.000 al mes", "Sin precio"]);
    expect(precios[1]!.datos).toEqual(["1 cuarto"]);
  });
  it("una casa que ya no le sirve a nadie no sale", () => expect(casasDeRevisar([grupo(casa("a"))], AHORA, ZONA)).toEqual([]));
  it("cada cliente con por qué le sirve; si no hay razones, lo que busca", () => {
    const [c] = casasDeRevisar([grupo(casa("a"), con(cliente("1")), con(cliente("2", { nombre: "  " }), []))], AHORA, ZONA);
    expect(c!.clientes[0]).toMatchObject({ porque: [{ texto: "Busca en Escazú", ojo: false }], cerrada: null, repetido: false });
    expect(c!.clientes[1]).toMatchObject({ nombre: null, porque: [{ texto: "Compra · Escazú", ojo: false }] });
  });
  it("si la casa se pasa de su presupuesto, esa razón va como advertencia", () => {
    const porque = porQueEncaja({ operacion: "venta", zonas: ["Escazú"], presupuesto_max: 490_000, moneda: "USD" }, casa("a"));
    const [c] = casasDeRevisar([grupo(casa("a"), con(cliente("1"), porque))], AHORA, ZONA);
    expect(c!.clientes[0]!.porque).toEqual([
      { texto: "Busca en Escazú", ojo: false },
      { texto: "Se pasa 7 % de su presupuesto", ojo: true },
    ]);
  });
  it("con WhatsApp cerrado dice por qué, y marca a los que se llaman igual aunque estén en otra casa", () => {
    const casas = casasDeRevisar(
      [grupo(casa("a"), con(cliente("1", { nombre: "Natalia Quesada" }), [], "Te escribió hace más de un día.")), grupo(casa("b"), con(cliente("2", { nombre: "Natalia Quesada" })))],
      AHORA,
      ZONA,
    );
    expect(casas[0]!.clientes[0]).toMatchObject({ cerrada: "Te escribió hace más de un día.", repetido: true });
    expect(casas[1]!.clientes[0]).toMatchObject({ cerrada: null, repetido: true });
  });
  it("marca a quien se llama igual que otro cliente que no está en ninguna de estas casas", () => {
    const todos = [cliente("1", { nombre: "Natalia Quesada" }), cliente("2", { nombre: "Natalia Quesada" }), cliente("3", { nombre: "Laura" })];
    const [c] = casasDeRevisar([grupo(casa("a"), con(todos[0]!), con(todos[2]!))], AHORA, ZONA, nombresRepetidos(todos));
    expect(c!.clientes.map((x) => x.repetido)).toEqual([true, false]);
  });
});

describe("«Sobre X» en una línea", () => {
  const de = (cliente: Partial<Chat["cliente"]>, extra: object = {}) =>
    resumenSobre({ recordatorio: null, casa: null, oferta: null, historia: [], ...extra, cliente: { notas: null, busca: {}, ...cliente } } as unknown as Chat);
  it("primero lo que ella anotó de él", () => {
    expect(de({ notas: "  Habla solo inglés.\nPaga de contado. ", busca: { operacion: "venta" } })).toBe("Habla solo inglés. Paga de contado.");
    expect(de({}, { recordatorio: { fecha: "2026-12-24", nota: "Mandarle el plano" } })).toBe("Mandarle el plano");
    expect(de({ notas: "a".repeat(200) })).toHaveLength(91);
  });
  it("sin notas, dice qué hay dentro", () => {
    expect(de({})).toBe("Su teléfono");
    expect(de({ busca: { operacion: "venta" } }, { casa: { titulo: "Villa" }, historia: [{}] })).toBe("Lo que busca, la casa que le interesa, lo último que pasó y su teléfono");
  });
});

describe("la línea de arriba", () => {
  const casas = casasDeRevisar([grupo(casa("a"), con(cliente("1")), con(cliente("2"))), grupo(casa("b"), con(cliente("2")))], AHORA, ZONA);
  const dice = (d: Parameters<typeof resumenRevisar>[0]) => resumenRevisar(d).map((x) => x.texto).join(" · ");
  it("cuenta personas, no pares: quien sale en dos casas cuenta una", () => expect(dice({ esperan: 5, sinContestar: 0, casas })).toBe("5 clientes te esperan · 2 casas para 2 clientes"));
  it("en singular", () => expect(dice({ esperan: 1, sinContestar: 0, casas: casas.slice(1) })).toBe("1 cliente te espera · 1 casa para 1 cliente"));
  it("los que siguen sin contestar no se callan, y llevan a Chats", () => {
    expect(dice({ esperan: 5, sinContestar: 3, casas: [] })).toBe("5 por revisar · 3 sin contestar");
    expect(dice({ esperan: 0, sinContestar: 1, casas: [] })).toBe("1 cliente sin contestar");
    expect(resumenRevisar({ esperan: 5, sinContestar: 3, casas: [] })[1]!.href).toBe(direccionDeLista("esperan"));
  });
  it("sin nadie", () => expect(dice({ esperan: 0, sinContestar: 0, casas: [] })).toBe("Nadie te espera"));
  it("dice cuál es de las casas: en el teléfono ya está en su pestaña", () => expect(resumenRevisar({ esperan: 2, sinContestar: 0, casas }).map((x) => !!x.deCasas)).toEqual([false, true]));
});

describe("lo que pesa para contestarle", () => {
  const de = (extra: Partial<Pick<Chat, "oferta" | "casa" | "proximaVisita">>, busca: Chat["cliente"]["busca"] = {}) =>
    hechosDe({ oferta: null, casa: null, proximaVisita: null, ...extra, cliente: { busca } as Chat["cliente"] }, ZONA);
  const villa = { titulo: "Villa en Lindora" } as NonNullable<Chat["casa"]>;
  const visita = { inicio: "2026-12-24T21:00:00Z", confirmada: false } as NonNullable<Chat["proximaVisita"]>;
  it("la oferta con su moneda y la casa", () => expect(de({ oferta: { monto: 1_100_000, moneda: "USD" }, casa: villa })).toEqual(["Ofreció $1.100.000 por Villa en Lindora"]));
  it("los colones, con ₡", () => expect(de({ oferta: { monto: 95_000_000, moneda: "CRC" } })[0]).toContain("₡95.000.000"));
  it("sin oferta, la casa que le interesa y su visita en la hora de la corredora", () => {
    const [interes, cita] = de({ casa: villa, proximaVisita: visita });
    expect(interes).toBe("Le interesa Villa en Lindora");
    expect(cita).toBe("Visita: jue 24 dic · 3:00 p. m., sin confirmar");
    expect(de({ proximaVisita: { ...visita, confirmada: true } })[0]).toBe("Visita: jue 24 dic · 3:00 p. m.");
  });
  it("si no hay nada de eso, lo que busca; y si tampoco, nada", () => {
    expect(de({}, { operacion: "venta", zonas: ["Escazú"] })[0]).toMatch(/^Busca: /);
    expect(de({})).toEqual([]);
  });
});

describe("desde qué mensaje se muestra", () => {
  /** "c" lo dijo el cliente y "p" la asistente, uno por minuto desde las 12:00. */
  const m = (quienes: string) => [...quienes].map((q, i) => ({ cuando: `2026-12-23T12:0${i}:00Z`, autor: q === "c" ? ("cliente" as const) : ("asistente" as const) }));
  const a = (minuto: number) => `2026-12-23T12:${String(minuto).padStart(2, "0")}:00Z`;
  it("lo último que se le dijo y todo lo que escribió después", () => expect(desdeCual(m("cpcc"), a(2))).toEqual({ desde: 1, previo: true }));
  it("si escribió primero, desde el principio", () => expect(desdeCual(m("cc"), a(0))).toEqual({ desde: 0, previo: false }));
  it("si espera desde antes de lo que se leyó, todo", () => expect(desdeCual(m("pcpc"), "2026-12-22T12:00:00Z")).toEqual({ desde: 0, previo: false }));
  it("lo último que dijo sale siempre, aunque ya se le haya contestado algo", () => {
    expect(desdeCual(m("cp"), a(5))).toEqual({ desde: 0, previo: false });
    expect(desdeCual(m("cpccp"), a(9))).toEqual({ desde: 1, previo: true });
  });
  it("con la caja alta, solo lo que él escribió; si no ha escrito, algo se ve igual", () => {
    expect(desdeCual(m("cpcc"), a(2), true)).toEqual({ desde: 2, previo: false });
    expect(desdeCual(m("cc"), a(0), true)).toEqual({ desde: 0, previo: false });
    expect(desdeCual(m("pp"), a(9), true)).toEqual({ desde: 1, previo: false });
  });
  it("si solo le han escrito a él, lo último que se le dijo; y sin mensajes, nada", () => {
    expect(desdeCual(m("pp"), a(9))).toEqual({ desde: 1, previo: false });
    expect(desdeCual([], a(9))).toEqual({ desde: 0, previo: false });
  });
});

describe("cuánto ocupa la caja en un teléfono", () => {
  const lista = { texto: "Qué gusto, Laura. En la mañana Patricia tiene libre el lunes 28 a las 9:00 a. m. ¿Le sirve?", pasa: null, vieja: false, anterior: null, impedimento: null };
  it("si la escribe ella, o la respuesta es corta, siempre cabe con los botones", () => {
    expect(altoDeCaja(null)).toBeUndefined();
    expect(altoDeCaja(lista)).toBeUndefined();
    expect(altoDeCaja({ ...lista, texto: "" })).toBeUndefined();
  });
  it("una mediana, o la que además agenda, ya no cabe en un teléfono chico", () => {
    expect(altoDeCaja({ ...lista, texto: "a".repeat(200) })).toBe("algo");
    expect(altoDeCaja({ ...lista, texto: "Hola\n\nLe cuento:\n• Uno\n• Dos" })).toBe("algo");
    expect(altoDeCaja({ ...lista, pasa: "También agenda su visita." })).toBe("algo");
    expect(altoDeCaja(null, RENGLONES_DE_AVISO)).toBe("algo");
  });
  it("una larga, o con algo que leer antes, en ninguno", () => {
    expect(altoDeCaja({ ...lista, texto: "a".repeat(300) })).toBe("mucho");
    expect(altoDeCaja({ ...lista, pasa: "También agenda su visita." }, RENGLONES_DE_AVISO)).toBe("mucho");
    expect(altoDeCaja({ ...lista, vieja: true })).toBe("mucho");
    expect(altoDeCaja({ ...lista, impedimento: "Esa hora ya pasó." })).toBe("mucho");
    expect(altoDeCaja({ ...lista, anterior: { mensaje: "m1", texto: "Sí", pasa: "Agendaba su visita." } })).toBe("mucho");
  });
});

describe("cuánto baja la pantalla al abrir a alguien", () => {
  // «‹ Chats», el paso de persona a persona, «3 sin contestar» y las pestañas, en un teléfono de 360 px.
  const cabecera = [{ arriba: 89, abajo: 133 }, { arriba: 131, abajo: 175 }, { arriba: 166, abajo: 191 }, { arriba: 205, abajo: 249 }];
  const d = { pie: { arriba: 454, abajo: 676 }, libre: 676, tope: 197, barra: 54, cabecera };
  it("nada si ya se ve todo", () => {
    expect(cuantoBaja({ ...d, dicho: 440 })).toBe(0);
  });
  it("lo que la caja tapa de lo último que dijo", () => {
    expect(cuantoBaja({ ...d, dicho: 480 })).toBe(26);
  });
  it("lo que falta para ver los botones", () => {
    expect(cuantoBaja({ ...d, dicho: 499, pie: { arriba: 499, abajo: 640 }, libre: 600 })).toBe(40);
  });
  it("si algo de arriba quedaría cortado, la persona queda de primera", () => {
    expect(cuantoBaja({ ...d, dicho: 454 + 66 })).toBe(197); // de «‹ Chats» se verían 13 px
    expect(cuantoBaja({ ...d, dicho: 454 + 82 })).toBe(82); // «‹ Chats» ya no se ve; el paso, completo
    expect(cuantoBaja({ ...d, dicho: 454 + 146 })).toBe(197); // el paso, mitad detrás de la barra y mitad fuera de la ventana
  });
  it("sin esconder quién es, ni subir si ya se bajó de más", () => {
    expect(cuantoBaja({ ...d, dicho: 1400 })).toBe(197);
    expect(cuantoBaja({ ...d, dicho: 1400, tope: -30 })).toBe(0);
  });
});

describe("lo guardado en la pestaña", () => {
  it("las respuestas a medio escribir, por chat; lo que no parece eso se descarta", () => {
    const bueno = { "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b": "Claro que sí, Laura.\n¿Te sirve a las 3?" };
    expect(textosPorChat(bueno)).toEqual(bueno);
    expect(textosPorChat({})).toEqual({});
    for (const malo of [null, [], "x", { "<b>": "x" }, { "0a1b": 3 }, { "0a1b": "x".repeat(10_001) }]) expect(textosPorChat(malo)).toBeNull();
  });
  it("lo último que escribió va al final y solo quedan los 50 más recientes", () => {
    expect(Object.entries(conEscrito({ a: "Hola", b: "Buenas" }, "a", "Hola, Laura"))).toEqual([["b", "Buenas"], ["a", "Hola, Laura"]]);
    const muchos = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`c${i}`, "x"]));
    const van = Object.keys(conEscrito(muchos, "nuevo", "x"));
    expect([van.length, van[0], van.at(-1)]).toEqual([50, "c1", "nuevo"]);
  });
  it("si la respuesta cambió mientras la corregía, se queda lo suyo hasta que mire la nueva", () => {
    const suyo = { r1: "Laura, a las 9 mejor." };
    expect(loDeAntes(suyo, "r1", "r2")).toBe("Laura, a las 9 mejor.");
    // Es la misma, ya escribió sobre la nueva, o no había cambiado nada.
    expect(loDeAntes(suyo, "r1", "r1")).toBeUndefined();
    expect(loDeAntes({ ...suyo, r2: "" }, "r1", "r2")).toBeUndefined();
    expect(loDeAntes({}, "r1", "r2")).toBeUndefined();
  });
  it("solo códigos: cualquier otra cosa se descarta", () => {
    const par = parDe("6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d");
    expect(listaDeCodigos([par])).toEqual([par]);
    for (const malo of [null, {}, "x", [1], ["<script>"], [`${"a".repeat(81)}`]]) expect(listaDeCodigos(malo)).toBeNull();
  });
});

describe("una duda se pregunta una vez", () => {
  const DUDA = mal("Diego escribió después de esta respuesta.", undefined, { seguir: "Mandarla igual" });
  const mandando = (contesta: (f: FormData) => Resultado) => {
    const salieron: string[] = [];
    const leida: { current: DudaLeida | null } = { current: null };
    const accion = async (f: FormData) => {
      const r = contesta(f);
      if (r.ok) salieron.push(String(f.get("texto")));
      return r;
    };
    return { salieron, manda: (datos: Record<string, string>) => sinPreguntarDosVeces(accion, aFormulario(datos), leida) };
  };
  const pregunta = (f: FormData) => (esSeguro(f) ? bien("Enviado a Diego.") : DUDA);

  it("la primera vez pregunta, y tocar «Mandar» otra vez sin cambiar nada no se la salta", async () => {
    const { manda, salieron } = mandando(pregunta);
    expect(await manda({ texto: "El martes a las 11" })).toEqual(DUDA);
    expect(await manda({ texto: "El martes a las 11" })).toEqual(DUDA);
    expect(salieron).toEqual([]);
  });
  it("si al leerla corrigió el texto, sale lo corregido", async () => {
    const { manda, salieron } = mandando(pregunta);
    await manda({ texto: "El martes a las 11" });
    expect(await manda({ texto: "¿Te sirve el miércoles?" })).toEqual(bien("Enviado a Diego."));
    expect(salieron).toEqual(["¿Te sirve el miércoles?"]);
  });
  it("si mientras tanto la duda es otra, esa también se pregunta", async () => {
    let van = 0;
    const otra = mal("Diego escribió 2 veces después de esta respuesta.", undefined, { seguir: "Mandarla igual" });
    const { manda, salieron } = mandando((f) => (esSeguro(f) ? bien() : van++ ? otra : DUDA));
    await manda({ texto: "El martes a las 11" });
    expect(await manda({ texto: "¿Te sirve el miércoles?" })).toEqual(otra);
    expect(salieron).toEqual([]);
  });
  it("un error que no es una duda se dice las veces que haga falta", async () => {
    const vacio = mal("Escribe el mensaje.", "texto");
    const { manda, salieron } = mandando((f) => (f.get("texto") ? pregunta(f) : vacio));
    expect(await manda({ texto: "" })).toEqual(vacio);
    expect(await manda({ texto: "Hola" })).toEqual(DUDA);
    expect(await manda({ texto: "" })).toEqual(vacio);
    expect(await manda({ texto: "Hola, Diego" })).toEqual(DUDA);
    expect(salieron).toEqual([]);
  });
});
