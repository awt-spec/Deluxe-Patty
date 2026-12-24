import { describe, expect, it } from "vitest";
import { casasDelCliente, paraComparar } from "@/app/panel/clientes/[id]/reglas/casas";
import { comparar } from "@/app/panel/clientes/[id]/reglas/comparar";
import type { CasaCompleta, FilaActividad, FilaChat, VisitaSuya } from "@/app/panel/clientes/[id]/reglas/filas";
import { buscaCuartos, filtrar } from "@/app/panel/clientes/[id]/opciones";
import { cuandoOfrecio, historiaDe, ofertasDe } from "@/app/panel/clientes/[id]/reglas/historia";
import { comoLlego, despuesDePerderse, faltaSaber, interesEn, queHayEnJuego, queQuiere, queRecordar } from "@/app/panel/clientes/[id]/reglas/resumen";
import { pedirRecomendado, queSigue } from "@/app/panel/clientes/[id]/reglas/sigue";
import { repartirVisitas, visitasSuyas } from "@/app/panel/clientes/[id]/reglas/visitas";
import { etiquetaHorario } from "@/lib/agenda/formato";
import type { Cliente, FilaVisita } from "@/lib/crm/cartera";
import { ORIGENES } from "@/lib/crm/datos-cliente";
import { nombreOrigen } from "@/lib/panel/resultados-reglas";

const ZONA = "America/Costa_Rica";
/** Miércoles 23 de diciembre de 2026, 1:00 p. m. */
const AHORA = new Date("2026-12-23T19:00:00Z");
const hace = (dias: number, hora = "15:00") => new Date(Date.parse(`2026-12-23T${hora}:00Z`) - dias * 86_400_000).toISOString();
const C = "cliente";
const E = "casa-escazu";
const S = "casa-santa-ana";

const casa = (campos: Partial<CasaCompleta> = {}): CasaCompleta => ({
  id: E, codigo: "P-001", titulo: "Casa en Escazú", tipo: "casa", operacion: "venta", precio: 1_250_000, moneda: "USD", zona: "Escazú", canton: "Escazú",
  habitaciones: 4, banos: 3.5, m2_construccion: 400, m2_terreno: 800, estado: "activa", created_at: hace(40), foto: null, ...campos,
});
const visita = (campos: Partial<VisitaSuya> = {}): VisitaSuya => ({ id: "v1", casa: E, titulo: "Casa en Escazú", inicio: hace(9), fin: hace(9, "16:00"), estado: "realizada", comoFue: null, ...campos });
let n = 0;
const act = (tipo: string, texto: string, dias = 5, autor = "corredor"): FilaActividad => ({ id: `a${++n}`, tipo, texto, autor, created_at: hace(dias) });
const cliente = (campos: Partial<Cliente> = {}): Cliente =>
  ({ id: C, activo: true, etapa: "interesado", etapa_at: hace(20), busca: {}, paso: { tipo: "ninguno" }, recordatorio: null, seguimiento_fecha: null, oferta_monto: null, oferta_moneda: null, propiedad_interes_id: null, cierre_propiedad_id: null, operacion: "venta", comision: { monto: 0, moneda: "USD" }, ...campos }) as Cliente;

describe("visitas del cliente", () => {
  const casas = new Map([[E, { titulo: "Casa en Escazú" }], [S, { titulo: "Casa en Santa Ana" }]]);
  const fila = (id: string, casaId: string, inicio: string, estado: string, contacto = C): FilaVisita => ({ id, contacto_id: contacto, propiedad_id: casaId, inicio, fin: new Date(Date.parse(inicio) + 3_600_000).toISOString(), estado });

  it("lleva solo las suyas, de la más nueva a la más vieja, con lo que contó de cada una", () => {
    const visitas = [fila("a", E, hace(10), "realizada"), fila("b", S, hace(3), "realizada"), fila("ajena", E, hace(1), "realizada", "otro")];
    const actividades = [act("nota", "Cómo fue la visita: Le encantó la cocina", 3), act("nota", "Cómo fue la visita: Le pareció lejos", 9)];
    const suyas = visitasSuyas({ cliente: C, visitas, casas, actividades, zona: ZONA });
    expect(suyas.map((v) => [v.id, v.comoFue])).toEqual([["b", "Le encantó la cocina"], ["a", "Le pareció lejos"]]);
  });

  it("canceló y volvió a agendar a la misma hora: por qué no fue queda en la cancelada y lo que le pareció, en la que sí hizo", () => {
    // La misma casa y la misma hora: solo cómo quedó cada una dice de cuál habla lo que contó.
    const visitas = [fila("cancelada", E, hace(3), "cancelada"), fila("hecha", E, hace(3), "realizada")];
    const laVisita = `Visita a Casa en Escazú del ${etiquetaHorario(new Date(hace(3)), ZONA)}`;
    const actividades = [
      act("nota", "Cómo fue la visita: Le encantó la cocina", 3.1),
      act("visita", `${laVisita}, corregida: se hizo antes de esa hora`, 3.1),
      act("nota", "Cómo fue la visita: Se le enfermó un hijo", 4),
      act("visita", `${laVisita} cancelada`, 4),
    ];
    for (const orden of [visitas, [...visitas].reverse()]) {
      const suyas = visitasSuyas({ cliente: C, visitas: orden, casas, actividades, zona: ZONA });
      expect(Object.fromEntries(suyas.map((v) => [v.id, v.comoFue]))).toEqual({ cancelada: "Se le enfermó un hijo", hecha: "Le encantó la cocina" });
    }
  });

  it("separa las que vienen (la más próxima primero) de las que ya pasaron, y marca la que falta anotar", () => {
    const v = (id: string, dias: number, estado: VisitaSuya["estado"]) => visita({ id, inicio: hace(dias), fin: hace(dias, "16:00"), estado });
    const { vienen, pasadas } = repartirVisitas([v("lejos", -9, "agendada"), v("cerca", -1, "confirmada"), v("cancelada", -2, "cancelada"), v("sin", 2, "agendada"), v("hecha", 5, "realizada")], AHORA);
    expect(vienen.map((x) => x.id)).toEqual(["cerca", "lejos"]);
    expect(pasadas.map((x) => [x.id, x.falta])).toEqual([["cancelada", false], ["sin", true], ["hecha", false]]);
  });
});

describe("qué sigue", () => {
  const base = { espera: null, visitas: [], ofrecio: null, ahora: AHORA, zona: ZONA };
  const tipos = (e: Partial<Parameters<typeof queSigue>[0]>) => queSigue({ cliente: cliente(), ...base, ...e }).map((p) => p.tipo);

  it("lo que dice la cartera va primero y lo demás no lo tapa: contestar, la visita de hoy y el recordatorio", () => {
    const espera = { tipo: "contestar" as const, que: "hablar" as const, desde: hace(0) };
    const pasos = queSigue({
      ...base,
      cliente: cliente({ paso: espera, recordatorio: { cuando: "hoy", dias: 0, nota: "Llamar por la oferta" }, seguimiento_fecha: "2026-12-23" }),
      espera,
      visitas: [visita({ id: "hoy", inicio: hace(0, "22:00"), fin: hace(0, "23:00"), estado: "confirmada" }), visita({ id: "enero", inicio: hace(-12), fin: hace(-12, "16:00"), estado: "agendada" })],
    });
    expect(pasos.map((p) => p.tipo)).toEqual(["contestar", "visita", "recordatorio"]);
    expect(pasos[1]).toMatchObject({ visita: "hoy" });
  });

  it("avisa de una oferta quieta solo si no hay nada puesto que la siga", () => {
    const negociando = cliente({ etapa: "negociando", oferta_monto: 1_100_000, paso: { tipo: "enfriado", dias: 6 } });
    expect(tipos({ cliente: negociando, ofrecio: hace(6) })).toEqual(["oferta"]);
    expect(tipos({ cliente: negociando, ofrecio: hace(2) })).toEqual(["enfriado"]);
    expect(tipos({ cliente: negociando, ofrecio: hace(6), visitas: [visita({ inicio: hace(-2), fin: hace(-2, "16:00"), estado: "confirmada" })] })).toEqual(["visita"]);
  });

  it("si no hay nada por hacer lo dice, y en quien cerró no inventa un paso", () => {
    expect(tipos({})).toEqual(["ninguno"]);
    expect(tipos({ cliente: cliente({ activo: false, etapa: "cerrado", paso: null }) })).toEqual([]);
    expect(tipos({ cliente: cliente({ activo: false, etapa: "perdido", paso: null }), espera: { tipo: "contestar", que: "sin_contestar", desde: hace(0) } })).toEqual(["contestar"]);
  });
});

describe("pedirle que recomiende a quien cerró", () => {
  const dice = (cerro: string | null, textos: string[] = [], dias = 1) => pedirRecomendado(cerro, textos.map((t) => act("nota", t, dias)), AHORA);

  it("espera un mes, y no insiste con quien ya recomendó o a quien ya se le pidió", () => {
    expect([dice(null), dice(hace(3)), dice(hace(130))]).toEqual([null, "luego", "ya"]);
    expect(dice(hace(130), ["Todo bien. Me recomendó con un compañero"])).toBeNull();
    expect(dice(hace(130), ["Hecho: Pedirle que te recomiende"])).toBeNull();
    // Cómo llegó él no cuenta: eso fue antes de cerrar.
    expect(dice(hace(130), ["Lo recomendó su hermana"], 200)).toBe("ya");
  });
});

describe("Historia", () => {
  const datos = { actividades: [], correos: [], chats: [], visitas: [], llego: { cuando: hace(60), frase: "Llegó por WhatsApp", detalle: null }, asistente: "Patty", ahora: AHORA, zona: ZONA };
  const historia = (e: Partial<Parameters<typeof historiaDe>[0]>) => historiaDe({ ...datos, ...e });
  const titulos = (e: Partial<Parameters<typeof historiaDe>[0]>) => historia(e).map((h) => h.titulo);

  it("cada visita sale una vez, en su fecha y con cómo salió, aunque haya dejado varios renglones", () => {
    const v = visita({ comoFue: "Le encantó la cocina" });
    const h = historia({
      visitas: [v],
      actividades: [
        act("nota", "Cómo fue la visita: Le encantó la cocina", 8),
        act("visita", "Fue a ver la casa Casa en Escazú", 8),
        act("visita", "Visita agendada a Casa en Escazú para el lunes 14 de diciembre, 9:00 a. m.", 12),
      ],
    });
    expect(h.map((x) => [x.titulo, x.detalle])).toEqual([["Vio Casa en Escazú", "Le encantó la cocina"], ["Llegó por WhatsApp", null]]);
    expect(h[0]).toMatchObject({ cuando: v.inicio, href: "/panel/agenda/visita/v1", fecha: "14 dic" });
  });

  it("la que se canceló va en el día en que se canceló, y la que viene no sale", () => {
    const futura = visita({ id: "f", inicio: "2026-12-30T16:00:00.000Z", fin: "2026-12-30T17:00:00.000Z", estado: "cancelada" });
    const sinRenglon = historia({ visitas: [futura, visita({ id: "viene", inicio: hace(-3), fin: hace(-3, "16:00"), estado: "confirmada" })] });
    expect(sinRenglon.map((h) => h.clave)).toEqual(["llego"]);
    const cancelo = act("visita", "Visita a Casa en Escazú del miércoles 30 de diciembre, 10:00 a. m. cancelada", 1);
    expect(historia({ visitas: [futura], actividades: [cancelo] })[0]).toMatchObject({ titulo: "Se canceló la visita a Casa en Escazú", cuando: cancelo.created_at, detalle: "Era el miércoles 30 de diciembre, 10:00\u00a0a.\u00a0m." });
  });

  it("no repite: la oferta tapa «Pasó a Negociando» de ese día y el correo leído tapa el renglón del mismo día", () => {
    expect(titulos({ actividades: [act("etapa", "Pasó a Negociando", 4), act("oferta", "Oferta de $1.100.000,00 por Casa en Escazú", 4)] })).toEqual(["Ofreció $1.100.000 por Casa en Escazú", "Llegó por WhatsApp"]);
    expect(titulos({ actividades: [act("etapa", "Pasó a Negociando", 4)] })[0]).toBe("Pasó a Negociando");
    const correos = [{ gmail_id: "g1", asunto: "Pregunta", resumen: "Quiere ver los planos", created_at: hace(6) }];
    expect(historia({ correos, actividades: [act("correo", "Escribió por correo: quiere ver los planos", 6, "asistente")] }).slice(0, -1)).toMatchObject([{ titulo: "Te escribió un correo", detalle: "Quiere ver los planos" }]);
  });

  it("dice las cosas en segunda persona, sin centavos ni códigos", () => {
    const actividades = [
      act("llamada", "Lo llamé: pidió una rebaja", 1),
      act("mensaje", "Le propuse Casa en Santa Ana (P-002)", 2),
      act("cierre", "Cerró Casa en Escazú en $372.000,00 · comisión $18.600,00 (5 %)", 3),
      act("etapa", "Pasó a Perdido: Compró con otro corredor", 4),
      act("otro", "Pidió la visita desde el sitio web. Comentario: ¿tiene piscina?", 5, "asistente"),
      act("nota", "Hecho: mandarle el plano", 6),
      act("nota", "Se quitó su oferta de $440.000,00", 7),
      act("visita", "Lo vi en persona: en la feria", 8),
      act("otro", "Ya lo atendí: le mandé la ubicación", 9),
    ];
    expect(historia({ actividades }).map((h) => [h.titulo, h.detalle])).toEqual([
      ["Llamada", "Pidió una rebaja"],
      ["Le propusiste Casa en Santa Ana", null],
      ["Cerró Casa en Escazú en $372.000", "Comisión $18.600 (5 %)"],
      ["Se perdió", "Compró con otro corredor"],
      ["Pidió una visita desde tu sitio web", "¿tiene piscina?"],
      ["Hecho", "Mandarle el plano"],
      ["Se quitó su oferta de $440.000", null],
      ["Se vieron", "En la feria"],
      ["Le contestaste", "Le mandé la ubicación"],
      ["Llegó por WhatsApp", null],
    ]);
  });

  it("los montos se leen igual en los renglones de ahora que en los de antes, que llevaban centavos", () => {
    const de = (centavos: string) => [
      act("oferta", `Oferta de $1.100.000${centavos} por Casa · Escazú`, 2),
      act("cierre", `Cerró Casa · Escazú en $1.150.000${centavos} · comisión $57.500${centavos} (5 %) · el viernes 18 de diciembre`, 3),
      act("nota", `Se quitó su oferta de ₡172.000.000${centavos}`, 4),
    ];
    const leidos = (centavos: string) => historia({ actividades: de(centavos) }).slice(0, -1).map((h) => [h.titulo, h.detalle]);
    expect(leidos("")).toEqual([
      ["Ofreció $1.100.000 por Casa · Escazú", null],
      ["Cerró Casa · Escazú en $1.150.000", "Comisión $57.500 (5 %) · el viernes 18 de diciembre"],
      ["Se quitó su oferta de ₡172.000.000", null],
    ]);
    expect(leidos(",00")).toEqual(leidos(""));
    // La misma oferta anotada antes y después del cambio cuenta una sola vez.
    expect(ofertasDe([de("")[0]!, { ...de(",00")[0]!, created_at: hace(5) }], AHORA, ZONA)).toMatchObject([{ monto: "$1.100.000", casa: "Casa · Escazú" }]);
    expect(historia({ actividades: [act("oferta", "Oferta de $950.000,50")] })[0]?.titulo).toBe("Ofreció $950.000,50");
  });

  it("un renglón por día de WhatsApp, con lo último que dijo él", () => {
    const m = (direccion: "entrante" | "saliente", autor: "cliente" | "asistente" | "corredor" | "sistema", contenido: string, cuando: string): FilaChat["mensajes"][number] => ({ direccion, autor, tipo: "texto", contenido, created_at: cuando });
    const chats: FilaChat[] = [{
      id: "chat", resumen: null,
      mensajes: [
        m("saliente", "asistente", "Con gusto le ayudo", hace(0, "17:00")), m("entrante", "cliente", "¿Sigue disponible?", hace(0, "16:58")), m("entrante", "cliente", "Hola", hace(0, "16:57")),
        m("saliente", "corredor", "Le mando la ubicación", hace(3)), m("saliente", "sistema", "aviso interno", hace(5)),
      ],
    }];
    expect(historia({ chats }).map((h) => [h.titulo, h.detalle, h.href])).toEqual([
      ["Te mandó 2 mensajes", "«¿Sigue disponible?»", "/panel/conversaciones/chat"],
      ["Le escribiste", "«Le mando la ubicación»", "/panel/conversaciones/chat"],
      ["Llegó por WhatsApp", null, null],
    ]);
  });

  it("los filtros separan lo que anoté, las visitas, el dinero y los mensajes", () => {
    const h = historia({ visitas: [visita({ comoFue: "Bien" }), visita({ id: "v2", inicio: hace(2), fin: hace(2, "16:00"), estado: "no_asistio" })], actividades: [act("llamada", "Lo llamé"), act("oferta", "Oferta de $900.000,00"), act("etapa", "Pasó a Visita")] });
    expect(filtrar(h, "anotado").map((x) => x.titulo)).toEqual(["Llamada", "Vio Casa en Escazú"]);
    expect(filtrar(h, "visitas").map((x) => x.titulo)).toEqual(["No llegó a ver Casa en Escazú", "Vio Casa en Escazú"]);
    expect(filtrar(h, "dinero").map((x) => x.titulo)).toEqual(["Ofreció $900.000"]);
    expect(filtrar(h, "mensajes")).toEqual([]);
    expect(filtrar(h, "todo")).toHaveLength(h.length);
  });

  it("la oferta en pie es la última anotada, y las anteriores salen de la más nueva a la más vieja", () => {
    const actividades = [act("oferta", "Oferta de $1.100.000,00 por Casa en Escazú", 2), act("oferta", "Oferta de $1.000.000,00 por Casa en Escazú", 9)];
    expect(cuandoOfrecio(actividades)).toBe(actividades[0]!.created_at);
    expect(ofertasDe(actividades, AHORA, ZONA).map((o) => [o.monto, o.fecha])).toEqual([["$1.100.000", "Lunes"], ["$1.000.000", "14 dic"]]);
    expect(cuandoOfrecio([])).toBeNull();
  });
});

describe("casas del cliente", () => {
  const base = { visitas: [], actividades: [], anuncio: null, marcas: { propuestas: new Map<string, string>(), descartadas: new Set<string>() }, ofrecio: null, ahora: AHORA, zona: ZONA };
  const busca = { operacion: "venta" as const, zonas: ["Escazú"], presupuesto_max: 1_300_000, moneda: "USD" as const, habitaciones: 3 };
  const lista = (e: Partial<Parameters<typeof casasDelCliente>[0]>) => casasDelCliente({ cliente: cliente({ busca }), casas: [casa()], ...base, ...e });

  it("cada casa sale una vez con lo más avanzado que pasó con ella", () => {
    const casas = [casa(), casa({ id: S, codigo: "P-002", titulo: "Casa en Santa Ana", zona: "Santa Ana", canton: "Santa Ana" }), casa({ id: "x", codigo: "P-003", titulo: "Loft en Escazú", created_at: hace(3) }), casa({ id: "y", codigo: "P-004", titulo: "Otra en Escazú" })];
    const r = lista({
      casas,
      cliente: cliente({ busca, propiedad_interes_id: E, oferta_monto: 1_100_000, oferta_moneda: "USD" }),
      visitas: [visita({ comoFue: "Le encantó" }), visita({ id: "v2", casa: S, titulo: "Casa en Santa Ana", inicio: hace(4), fin: hace(4, "16:00") })],
      actividades: [act("mensaje", "Le propuse Otra en Escazú (P-004)", 2)],
      ofrecio: hace(2),
    });
    expect(r.suyas.map((c) => [c.titulo, c.chip.nombre])).toEqual([["Casa en Escazú", "Ofertó"], ["Casa en Santa Ana", "La vio"], ["Otra en Escazú", "Se la propusiste"]]);
    expect(r.suyas[0]).toMatchObject({ detalle: "Ofreció $1.100.000 (12 % menos) hace 2 días · La vio hace 9 días", dijo: "Le encantó", precio: "$1.250.000", suya: true });
    expect(r.sirven.map((c) => c.titulo)).toEqual(["Loft en Escazú"]);
  });

  it("si nadie anotó cómo salió la visita, no dice que la vio", () => {
    const sinAnotar = visita({ estado: "agendada", inicio: hace(1), fin: hace(1, "16:00") });
    expect(lista({ visitas: [sinAnotar] }).suyas[0]).toMatchObject({ relacion: "tenia", chip: { nombre: "Tenía visita" }, detalle: "Ayer, falta anotar cómo salió" });
    expect(lista({ visitas: [sinAnotar], cliente: cliente({ busca, propiedad_interes_id: E }) }).suyas[0]?.detalle).toBe("Tenía visita ayer, falta anotar cómo salió");
  });

  it("lo que dijo que no se guarda aparte, salvo que ahora sea la que le interesa", () => {
    const marcas = { propuestas: new Map([[E, hace(4)]]), descartadas: new Set([E]) };
    expect(lista({ marcas }).no).toHaveLength(1);
    const r = lista({ marcas, cliente: cliente({ busca, propiedad_interes_id: E }) });
    expect([r.no.length, r.suyas[0]?.relacion]).toEqual([0, "interesa"]);
  });

  it("solo ofrece las que están activas y calzan, y a quien ya cerró no le ofrece ninguna", () => {
    expect(lista({ casas: [casa({ estado: "vendida" })] }).sirven).toEqual([]);
    expect(lista({ casas: [casa({ precio: 2_000_000 })] }).sirven).toEqual([]);
    const cerro = lista({ cliente: cliente({ activo: false, etapa: "cerrado", busca, propiedad_interes_id: E, cierre_propiedad_id: E }), casas: [casa({ estado: "vendida" }), casa({ id: S, codigo: "P-002" })] });
    expect([cerro.suyas.map((c) => [c.chip.nombre, c.aviso]), cerro.sirven]).toEqual([[["La compró", null]], []]);
  });

  it("quien ya la compró tiene una visita a su casa; no «va a verla»", () => {
    const entrega = visita({ estado: "confirmada", inicio: hace(-6), fin: hace(-6, "16:00") });
    const detalle = (campos: Partial<Cliente>) => lista({ visitas: [entrega], cliente: cliente({ busca, propiedad_interes_id: E, ...campos }) }).suyas[0]?.detalle;
    expect(detalle({ activo: false, etapa: "cerrado", cierre_propiedad_id: E })).toBe("Visita el martes, 9:00\u00a0a.\u00a0m.");
    expect(detalle({ oferta_monto: 1_100_000, oferta_moneda: "USD" })).toContain("Va a verla el martes, 9:00\u00a0a.\u00a0m.");
  });

  it("avisa si la casa que le interesa ya no se puede ofrecer", () => {
    const r = lista({ casas: [casa({ estado: "reservada" })], cliente: cliente({ busca, propiedad_interes_id: E }) });
    expect(r.suyas[0]).toMatchObject({ aviso: "Está reservada", activa: false });
  });
});

describe("comparar casas", () => {
  const de = (campos: Partial<CasaCompleta>, busca = {}) => paraComparar(casa(campos), busca, AHORA, ZONA);
  const fila = (casas: ReturnType<typeof de>[], nombre: string) => comparar(casas).find((f) => f.nombre === nombre);

  it("marca el mejor precio solo si están en la misma moneda y del mismo negocio", () => {
    const barata = de({ id: S, precio: 900_000 });
    expect(fila([de({}), barata], "Precio")?.celdas.map((c) => c.mejor)).toEqual([null, "la más barata"]);
    expect(fila([de({}), de({ id: S, precio: 450_000_000, moneda: "CRC" })], "Precio")?.celdas.every((c) => c.mejor === null)).toBe(true);
    expect(fila([de({}), de({ id: S, precio: 2_800, operacion: "alquiler" })], "Precio")?.celdas.map((c) => c.dice)).toEqual([["$1.250.000"], ["$2.800 al mes"]]);
  });

  it("no marca nada si empatan, dice lo que falta y no pone un renglón vacío", () => {
    const casas = [de({ m2_terreno: null }), de({ id: S, m2_terreno: null, m2_construccion: null })];
    expect(fila(casas, "Cuartos")?.celdas.map((c) => c.mejor)).toEqual([null, null]);
    expect(fila(casas, "Construcción")?.celdas).toEqual([{ dice: ["400 m²"], mejor: null }, { dice: [], mejor: null }]);
    expect(fila(casas, "Terreno")).toBeUndefined();
  });

  it("el medio baño se escribe ½", () => {
    expect(fila([de({}), de({ id: S, banos: 4 })], "Baños")?.celdas).toEqual([{ dice: ["3½"], mejor: null }, { dice: ["4"], mejor: "la que más tiene" }]);
  });

  it("dice qué cumple de lo que busca", () => {
    const pide = { zonas: ["Escazú"], presupuesto_max: 1_200_000, habitaciones: 4 };
    expect(fila([de({}, pide), de({ id: S, zona: "Jacó", canton: "Garabito" }, {})], "Lo que pide")?.celdas.map((c) => c.dice)).toEqual([["Busca en Escazú", "Se pasa 5 % de su presupuesto", "Tiene los 4 cuartos que pide"], []]);
  });
});

describe("resumen", () => {
  it("dice de dónde llegó, también si fue por el sitio web", () => {
    expect(comoLlego("anuncio", false).corto).toBe("Encuentra24");
    expect(comoLlego("whatsapp", true)).toEqual({ corto: "Tu sitio web", frase: "Llegó desde tu sitio web" });
    // En «Tus cierres», su Excel y su PDF decía «Llamada o en persona».
    expect(nombreOrigen({ origen: "sitio" })).toBe("Tu sitio web");
    expect(comoLlego("referido", true).corto).toBe("Recomendado");
  });

  it("de dónde vino se dice igual en su ficha, en la lista y en los cierres; por teléfono no es «en persona»", () => {
    for (const { valor } of ORIGENES) expect([valor, nombreOrigen({ origen: valor })]).toEqual([valor, comoLlego(valor, false).corto]);
    expect(comoLlego("otro", false)).toEqual({ corto: "Llamada o en persona", frase: "Te llamó o se conocieron" });
  });

  it("el interés siempre dice por qué, también el de quien no ha hecho nada", () => {
    expect(interesEn({ puntos: 80, nivel: "caliente", razones: ["Ofertó"] })).toEqual({ nombre: "Caliente", tono: "verde", razones: ["Ofertó"] });
    expect(interesEn({ puntos: 10, nivel: "frio", razones: [] })).toMatchObject({ nombre: "Frío", razones: ["Todavía no ha escrito ni ha visto casas"] });
    expect(interesEn(null)).toBeNull();
  });

  it("junta lo que quiere en una frase y dice qué falta saber", () => {
    expect(queQuiere({ operacion: "venta", tipo: "Casa", zonas: ["Escazú", "Santa Ana"], habitaciones: 3, presupuesto_max: 1_150_000, moneda: "USD" })).toBe("Comprar casa en Escazú o Santa Ana, 3 cuartos, hasta $1.150.000");
    expect(queQuiere({ operacion: "alquiler", presupuesto_max: 850_000, moneda: "CRC" })).toBe("Alquilar, hasta ₡850.000 al mes");
    expect(queQuiere({})).toBeNull();
    expect(faltaSaber({ tipo: "lote", operacion: "venta" }).map((f) => f.dato)).toEqual(["zonas", "presupuesto"]);
    expect([buscaCuartos({ tipo: "Local" }), buscaCuartos({ tipo: "casa" }), buscaCuartos({})]).toEqual([false, true, true]);
    expect(faltaSaber({}).map((f) => f.dato)).toEqual(["operacion", "zonas", "presupuesto", "cuartos"]);
  });

  it("recuerda sus notas y, sin ellas, lo que resumió la asistente, dicho así", () => {
    expect(queRecordar("Habla inglés.\n\nCompra de contado.\nTercera", [], "Patty")).toEqual({ texto: "Habla inglés. · Compra de contado.", segun: null });
    expect(queRecordar(" ", [{ resumen: null }, { resumen: "Busca para vivir con su mamá" }], "Patty")).toEqual({ texto: "Busca para vivir con su mamá", segun: "según Patty" });
    expect(queRecordar(null, [], "Patty")).toBeNull();
  });

  it("lo que está en juego no compara dólares con colones", () => {
    const c = cliente({ oferta_monto: 1_100_000, oferta_moneda: "USD", comision: { monto: 55_000, moneda: "USD" } });
    expect(queHayEnJuego(c, casa())).toBe("Ofreció $1.100.000 (12 % menos) · ganas $55.000");
    expect(queHayEnJuego(c, casa({ precio: 600_000_000, moneda: "CRC" }))).toBe("Ofreció $1.100.000 · ganas $55.000");
    expect(queHayEnJuego(cliente(), casa())).toBe("Casa en Escazú · pide $1.250.000");
    // Un nombre largo se corta entre palabras: el monto siempre se ve.
    expect(queHayEnJuego(cliente(), casa({ titulo: "Casa moderna con vista al Valle Central y piscina" }))).toBe("Casa moderna con vista al Valle… · pide $1.250.000");
    expect(queHayEnJuego(cliente(), null)).toBeNull();
  });

  it("de quien se perdió dice si volvió a escribir y qué casas entraron después que le sirven", () => {
    const perdido = cliente({ etapa: "perdido", etapa_at: hace(30), busca: { zonas: ["Escazú"] } });
    const casas = [casa({ created_at: hace(3) }), casa({ id: S, created_at: hace(50) }), casa({ id: "z", created_at: hace(2), estado: "vendida" })];
    expect(despuesDePerderse(perdido, hace(1), casas)).toMatchObject({ volvio: hace(1), nuevas: [{ id: E }] });
    expect(despuesDePerderse(perdido, hace(40), [])).toEqual({ volvio: null, nuevas: [] });
    expect(despuesDePerderse(cliente(), hace(1), casas)).toEqual({ volvio: null, nuevas: [] });
  });
});
