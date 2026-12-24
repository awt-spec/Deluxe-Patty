import { describe, expect, it } from "vitest";
import type { Etapa } from "@/lib/crm/perfil";
import type { Corredor, EstadoCita } from "@/lib/datos/tipos";
import { minutosEntre } from "@/lib/agenda/zonas";
import type { Agenda, VisitaAgenda } from "@/lib/panel/agenda-datos";
import { diaPrevisto } from "@/lib/panel/dia-previsto";
import {
  avisoDeCasa,
  casasPara,
  comoAvisar,
  comoSeLlama,
  contraSuPresupuesto,
  enTitulo,
  losUltimos,
  momentoDe,
  opcionesDeCasa,
  opcionesDeCliente,
  primerNombre,
  queDecir,
  textoDeGuardar,
  sinPartir,
  yaTieneVisita,
  type CasaParaElegir,
  type ClienteParaElegir,
} from "@/lib/panel/visita-reglas";

// Las reglas de la visita, agendar y mover. Es miércoles 23 de diciembre de 2026, 9:00 a. m. en Costa Rica.

const local = (t: string) => `${t}:00-06:00`;
const AHORA = new Date(local("2026-12-23T09:00"));

const cliente = (id: string, extra: Partial<ClienteParaElegir> = {}): ClienteParaElegir => ({
  id,
  nombre: id,
  telefono: "+50688880001",
  etapa: "interesado",
  busca: {},
  interes: null,
  cerro: null,
  chat: "c",
  escribio: local("2026-12-23T08:00"),
  ...extra,
});
const casa = (id: string, extra: Partial<CasaParaElegir> = {}): CasaParaElegir => ({
  id,
  codigo: `DP-${id}`,
  titulo: `Casa ${id}`,
  tipo: "casa",
  operacion: "venta",
  precio: 300_000,
  moneda: "USD",
  zona: "Escazú",
  canton: "Escazú",
  habitaciones: 3,
  banos: 2,
  estado: "activa",
  created_at: local("2026-12-01T08:00"),
  foto: null,
  ...extra,
});

describe("Elegir al cliente", () => {
  it("F22: dos con el mismo nombre se distinguen por el teléfono y la etapa, y se buscan por su número", () => {
    const [a, b] = opcionesDeCliente([cliente("1", { nombre: "Ana Solís" }), cliente("2", { nombre: "Ana Solís", telefono: "+50670112233", etapa: "negociando" })]);
    expect([a!.nombre, b!.nombre]).toEqual(["Ana Solís", "Ana Solís"]);
    expect(a!.detalle).toMatch(/8888-?\s?0001 · /);
    expect(b!.detalle).toMatch(/7011-?\s?2233 · Negociando/);
    expect(b!.buscar).toBe("+50670112233");
  });

  it("F1: quien ya cerró o se perdió se puede elegir, aparte y al final", () => {
    const opciones = opcionesDeCliente([cliente("Carlos", { etapa: "cerrado" }), cliente("Laura"), cliente("Pedro", { etapa: "perdido" })]);
    expect(opciones.map((o) => [o.nombre, o.grupo])).toEqual([
      ["Laura", "Tus clientes"],
      ["Carlos", "Cerraron o se perdieron"],
      ["Pedro", "Cerraron o se perdieron"],
    ]);
    expect(opciones.every((o) => !o.apagada)).toBe(true);
  });

  it("si ya tiene una visita en pie se dice, con el día y la casa; con varias, cuántas y cuál es la próxima", () => {
    const jueves = { cuando: "jueves 31 de diciembre, 2:00 p. m.", casa: "Casa moderna" };
    expect(yaTieneVisita("doña Cecilia", [])).toBeNull();
    expect(yaTieneVisita("doña Cecilia", [jueves])).toBe("Doña Cecilia ya tiene visita el jueves 31 de diciembre, 2:00 p. m., para ver Casa moderna.");
    // Sin casa termina en «p. m.», que ya trae su punto.
    expect(yaTieneVisita("Laura", [{ ...jueves, casa: null }])).toBe("Laura ya tiene visita el jueves 31 de diciembre, 2:00 p. m.");
    expect(yaTieneVisita("Laura", [jueves, { cuando: "lunes 4 de enero, 9:00 a. m.", casa: null }])).toBe("Laura ya tiene 2 visitas. La próxima es el jueves 31 de diciembre, 2:00 p. m., para ver Casa moderna.");
  });

  it("los que escribieron hace poco van a la mano; nunca los que cerraron ni los que no han escrito", () => {
    const de = (id: string, h: string | null, etapa: Etapa = "interesado") => cliente(id, { etapa, escribio: h && local(`2026-12-2${h}`) });
    expect(losUltimos([de("viejo", "0T08:00"), de("nunca", null), de("cerró", "3T08:30", "cerrado"), de("hoy", "3T08:00"), de("ayer", "2T08:00")], 2).map((c) => c.id)).toEqual(["hoy", "ayer"]);
  });

  it("en una frase se le nombra como se le diría: con su trato si lo tiene, nunca «Doña» sola", () => {
    const de = (nombre: string | null) => primerNombre({ nombre, telefono: "+50688880001" });
    expect(["Laura María Mora", "Doña Cecilia Mora", "Sr. Rojas", "MARÍA PÉREZ", "Inversiones del Este", "Don"].map(de)).toEqual(["Laura", "doña Cecilia", "Sr. Rojas", "María", "Inversiones del Este", "Don"]);
    // Al empezar la frase va con mayúscula.
    expect(comoAvisar({ nombre: de("Doña Cecilia Mora"), chat: null, escribio: null }, AHORA)).toMatchObject({ porque: expect.stringMatching(/^Doña Cecilia no te ha escrito/) });
  });

  it("sin nombre se le dice por su teléfono, y un nombre larguísimo no desarma las frases", () => {
    for (const nombre of [null, "", "  "]) {
      expect(comoSeLlama({ nombre, telefono: "+50688880001" })).toMatch(/8888/);
      expect(primerNombre({ nombre, telefono: "+50688880001" })).toMatch(/8888/);
    }
    expect(primerNombre({ nombre: "x".repeat(120), telefono: "" })).toHaveLength(25);
    expect(primerNombre({ nombre: "Inversiones Turísticas y Agropecuarias del Este", telefono: "" })).toBe("Inversiones Turísticas y…");
  });

  it("un nombre con muchos emojis no se corta a la mitad de uno: salía «�» y la página del mes se volvía a dibujar entera", () => {
    // Con media figura, encodeURIComponent falla.
    for (const n of [5, 6, 7, 8]) expect(() => encodeURIComponent(primerNombre({ nombre: `${"👩‍👩‍👧‍👦"}${"🏡".repeat(n)}`, telefono: "" }))).not.toThrow();
    expect(primerNombre({ nombre: "🏡".repeat(20), telefono: "" })).toBe(`${"🏡".repeat(12)}…`);
    // En WhatsApp muchos empiezan su nombre con uno: se le dice por el nombre, no por el dibujo.
    expect(primerNombre({ nombre: "🌸 Ana López 🌸", telefono: "" })).toBe("Ana");
  });

  it("ni un teléfono en el título ni una hora o unos minutos se parten en dos renglones; un nombre sí puede", () => {
    expect(enTitulo({ nombre: null, telefono: "+50688880001" })).not.toContain(" ");
    expect(enTitulo({ nombre: " Laura María Mora ", telefono: "+50688880001" })).toBe("Laura María Mora");
    expect(sinPartir("Sal de Lindora a las 9:35 a. m. (25 min)")).toBe("Sal de Lindora a las 9:35\u00a0a.\u00a0m. (25\u00a0min)");
  });
});

describe("Elegir la casa", () => {
  const casas = [
    casa("A", { titulo: "Lote en Jacó", tipo: "lote", zona: "Jacó", canton: "Garabito" }),
    casa("B", { titulo: "Casa cara", precio: 900_000 }),
    casa("C", { titulo: "Casa buena" }),
    casa("D", { titulo: "Casa reservada", estado: "reservada" }),
    casa("E", { titulo: "Casa pausada", estado: "inactiva" }),
  ];
  const laura = { busca: { operacion: "venta" as const, zonas: ["Escazú"], presupuesto_max: 350_000 }, interes: null };

  it("primero las que le sirven; una reservada también, pero después de las libres", () => {
    const { leSirven, lasDemas } = casasPara(laura, casas);
    expect(leSirven.map((c) => c.id)).toEqual(["C", "D"]);
    expect(lasDemas.map((c) => c.id)).toEqual(["B", "A", "E"]);
  });

  it("la que le interesa va de primera, aunque se pase de lo que buscaba", () => {
    expect(casasPara({ ...laura, interes: "B" }, casas).leSirven.map((c) => c.id)).toEqual(["B", "C", "D"]);
  });

  it("sin cliente todavía, todas en orden y sin prometer que le sirven a nadie", () => {
    expect(casasPara(null, casas).leSirven).toEqual([]);
    expect(opcionesDeCasa(null, casas).every((o) => o.grupo === undefined)).toBe(true);
  });

  it("F29: la reservada y la pausada se pueden elegir, y su estado se ve antes", () => {
    const opciones = opcionesDeCasa({ ...laura, nombre: "Laura" }, casas);
    expect(opciones[0]).toMatchObject({ nombre: "Casa buena", grupo: "Le sirven a Laura", detalle: expect.stringMatching(/^Escazú · .*300[.,\s]000.* · DP-C$/) });
    expect(opciones.find((o) => o.valor === "D")!.detalle).toMatch(/^Reservada · /);
    expect(opciones.find((o) => o.valor === "E")!.detalle).toMatch(/^Pausada · /);
    expect(opciones.every((o) => !o.apagada)).toBe(true);
    const aviso = (estado: string) => avisoDeCasa({ id: "D", estado }, { ...laura, nombre: "Laura", etapa: "interesado", cerro: null });
    expect([aviso("activa"), aviso("inventado")]).toEqual([null, null]);
    for (const [estado, tono, dice] of [["reservada", "ambar", /Puedes enseñarla igual/], ["inactiva", "rojo", /pausada/], ["vendida", "rojo", /ya se vendió/], ["alquilada", "rojo", /ya se alquiló/]] as const)
      expect(aviso(estado)).toEqual({ tono, texto: expect.stringMatching(dice) });
  });

  it("a quien la está negociando, o ya cerró con ella, no se le dice que hay otro interesado", () => {
    const con = (estado: string, c: Partial<Pick<ClienteParaElegir, "etapa" | "interes" | "cerro">>) => avisoDeCasa({ id: "D", estado }, { nombre: "doña Cecilia", etapa: "negociando", interes: "D", cerro: null, ...c });
    expect(con("reservada", {})).toEqual({ tono: "azul", texto: "Esta casa está reservada y doña Cecilia la está negociando." });
    // Negocia otra, o esta solo le interesa: la reserva es de alguien más.
    for (const c of [{ interes: "C" }, { etapa: "visita" as const }]) expect(con("reservada", c)).toMatchObject({ tono: "ambar" });
    const cerro = { etapa: "cerrado" as const, interes: "C", cerro: "D" };
    expect([con("vendida", cerro), con("alquilada", cerro), con("reservada", cerro)]).toEqual([
      { tono: "azul", texto: "Doña Cecilia ya la compró." },
      { tono: "azul", texto: "Doña Cecilia ya la alquiló." },
      { tono: "azul", texto: "Esta casa está reservada y doña Cecilia ya cerró con ella." },
    ]);
    expect(con("vendida", {})).toMatchObject({ tono: "rojo" });
  });
});

describe("Avisarle al cliente", () => {
  it("solo si tiene chat y escribió en las últimas 24 horas; si no, dice por qué con su nombre", () => {
    const con = (chat: string | null, escribio: string | null) => comoAvisar({ nombre: "Laura", chat, escribio }, AHORA);
    expect(con("c", local("2026-12-23T08:00"))).toEqual({ puede: true });
    expect(con("c", local("2026-12-22T08:00"))).toMatchObject({ puede: false, porque: expect.stringMatching(/^Laura te escribió hace más de un día/) });
    expect(con(null, null)).toMatchObject({ puede: false, porque: expect.stringMatching(/^Laura no te ha escrito/) });
    expect(comoAvisar(null, AHORA)).toMatchObject({ puede: false });
  });

  it("F7: «le confirmo» solo si ya dijo que sí; al mover, siempre que se movió", () => {
    expect([queDecir(false, false), queDecir(false, true), queDecir(true, false), queDecir(true, true)]).toEqual(["proponer", "agendar_confirmada", "mover", "mover"]);
  });
  it("el botón dice si hay una duda y si al cliente le llega un mensaje: después de avisarle ya no se deshace", () => {
    const dice = (conDudas: boolean, leAviso: boolean, corto = false) => textoDeGuardar("Agendar", { conDudas, leAviso, corto });
    expect([dice(false, false), dice(false, true), dice(true, false), dice(true, true)]).toEqual(["Agendar", "Agendar y avisarle", "Agendar igual", "Agendar igual y avisarle"]);
    expect([dice(false, true, true), dice(true, true, true)]).toEqual(["Agendar y avisar", "Agendar igual y avisar"]);
    expect(textoDeGuardar("Moverla", { conDudas: true, leAviso: true })).toBe("Moverla igual y avisarle");
  });
});

describe("Qué toca con la visita", () => {
  const momento = (estado: EstadoCita, inicio: string) => momentoDe({ estado, inicio: local(inicio) }, AHORA);

  it("según su estado y la hora: confirmar, ir, contar cómo fue o nada", () => {
    expect(momento("agendada", "2026-12-23T16:00")).toBe("confirmar");
    expect(momento("confirmada", "2026-12-23T16:00")).toBe("ir");
    // Desde que empieza, también si nadie la confirmó.
    expect(momento("confirmada", "2026-12-23T09:00")).toBe("anotar");
    expect(momento("agendada", "2026-12-22T09:00")).toBe("anotar");
    expect(momento("cancelada", "2026-12-23T16:00")).toBe("cancelada");
    for (const estado of ["realizada", "no_asistio", "cancelada"] as const) expect(momento(estado, "2026-12-22T09:00")).toBe("lista");
  });

  it("el precio contra su presupuesto: nunca convierte monedas ni adivina lo que falta", () => {
    const contra = (busca: Parameters<typeof contraSuPresupuesto>[0], precio: number | null, moneda = "USD", operacion = "venta") => contraSuPresupuesto(busca, { precio, moneda, operacion });
    expect(contra({ presupuesto_max: 350_000 }, 300_000)).toMatchObject({ alcanza: true });
    expect(contra({ presupuesto_max: 350_000 }, 375_000)).toMatchObject({ alcanza: false, texto: expect.stringMatching(/^Esta casa se pasa .*25[.,\s]000/) });
    expect(contra({ presupuesto_max: 350_000 }, 180_000_000, "CRC")).toBeNull();
    expect(contra({ presupuesto_max: 350_000, moneda: "CRC" }, 300_000)).toBeNull();
    expect(contra({ presupuesto_max: 2_000, operacion: "alquiler" }, 300_000)).toBeNull();
    expect([contra({}, 300_000), contra({ presupuesto_max: 350_000 }, null), contraSuPresupuesto({ presupuesto_max: 1 }, null)]).toEqual([null, null, null]);
  });
});

describe("Cómo queda ese día", () => {
  const corredor = { zona_horaria: "America/Costa_Rica", zona_base: "Lindora", duracion_visita_min: 60, margen_visitas_min: 30, anticipacion_min_horas: 3 } as unknown as Corredor;
  const horarios = [0, 1, 2, 3, 4, 5, 6].flatMap((d) => [
    { dia_semana: d, hora_inicio: "08:00:00", hora_fin: "12:00:00" },
    { dia_semana: d, hora_inicio: "13:00:00", hora_fin: "17:00:00" },
  ]);
  const visita = (id: string, de: string, a: string, zona: string | null, extra: Partial<VisitaAgenda> = {}) =>
    ({ id, inicio: local(`2026-12-24T${de}`), fin: local(`2026-12-24T${a}`), estado: "confirmada", cliente: { nombre: `Cliente ${id}`, telefono: "+50688880001" }, casa: zona && { zona, canton: null }, ...extra }) as unknown as VisitaAgenda;
  // Las horas salen con espacios que no se parten («9:00 a. m.» nunca queda en dos renglones); aquí se comparan las palabras.
  const plano = <T,>(x: T): T => JSON.parse(JSON.stringify(x).replaceAll("\u00a0", " "));
  const dia = (...x: Parameters<typeof conEspaciosDuros>) => plano(conEspaciosDuros(...x));
  const conEspaciosDuros = (hora: string, casaZona: string | null, agenda: Partial<Agenda> = {}, extra: { minutos?: number; mover?: string; fecha?: string } = {}) =>
    diaPrevisto({
      agenda: { visitas: [], apartado: [], horarios, ...agenda },
      corredor,
      inicio: new Date(local(`${extra.fecha ?? "2026-12-24"}T${hora}`)),
      minutos: extra.minutos ?? 60,
      casa: casaZona ? { zona: casaZona, canton: null } : null,
      mover: extra.mover,
      ahora: AHORA,
    });

  it("la nueva entra en su lugar de la ruta y no se le pone nombre: la pantalla ya sabe de quién es", () => {
    const d = dia("10:30", "Escazú", { visitas: [visita("tarde", "15:00", "16:00", "Santa Ana"), visita("temprano", "08:00", "09:00", "Escazú")] });
    expect(d.dia).toBe("jueves 24 de diciembre");
    expect(d.paradas.map((p) => [p.id, p.esta, p.quien, p.hora])).toEqual([
      ["temprano", false, "Cliente temprano", "8:00 a. m."],
      ["nueva", true, null, "10:30 a. m."],
      ["tarde", false, "Cliente tarde", "3:00 p. m."],
    ]);
    expect(d.paradas[0]!.salida).toMatch(/^Sal de Lindora a las \d/);
    expect(d.vuelta).toMatch(/^Vuelves a Lindora cerca de las \d.*\.$/);
    expect([d.problema, d.dudas]).toEqual([null, []]);
  });

  it("encima de otra visita no se puede: lo dice con su nombre y su rato, sin dudas de más", () => {
    const d = dia("10:30", "Escazú", { visitas: [visita("a", "10:00", "11:00", "Escazú")] });
    expect(d.problema).toBe("A esa hora ya tienes la visita de Cliente a, de 10:00 a. m. a 11:00 a. m.");
    expect(d.dudas).toEqual([]);
    // Tampoco dice que llega tarde de una a la otra: no se puede estar en las dos.
    expect(d.paradas.map((p) => [p.id, p.tarde, !!p.salida])).toEqual([
      ["a", false, true],
      ["nueva", false, false],
    ]);
    // Justo cuando termina la otra, sí. Una cancelada no ocupa.
    expect(dia("11:00", "Escazú", { visitas: [visita("a", "10:00", "11:00", "Escazú")] }).problema).toBeNull();
    expect(dia("10:30", "Escazú", { visitas: [visita("a", "10:00", "11:00", "Escazú", { estado: "cancelada" })] }).problema).toBeNull();
  });

  it("F5: si no da tiempo de llegar, o cae en lo apartado o fuera de su horario, lo pregunta antes", () => {
    const camino = minutosEntre("Jacó", "Escazú")!;
    const tarde = dia("11:00", "Escazú", { visitas: [visita("a", "10:00", "11:00", "Jacó")] });
    expect(tarde.dudas).toEqual([expect.stringContaining(`Llegarías unos ${camino} min tarde`)]);
    expect(tarde.paradas.find((p) => p.esta)!.tarde).toBe(true);
    const apartado = [{ id: "b", inicio: local("2026-12-24T18:00"), fin: local("2026-12-24T20:00"), motivo: null }];
    expect(dia("18:30", "Escazú", { apartado }).dudas).toEqual(["Eso cae fuera de tu horario de visitas y en un rato que apartaste."]);
    expect(dia("18:30", "Escazú", { apartado }).apartado).toHaveLength(1);
  });

  it("ninguna hora se parte en dos renglones", () => {
    const apartado = [{ id: "b", inicio: local("2026-12-24T10:00"), fin: local("2026-12-24T12:00"), motivo: null }];
    const d = conEspaciosDuros("10:30", "Escazú", { visitas: [visita("a", "10:00", "11:00", "Escazú"), visita("b", "15:00", "16:00", "Santa Ana")], apartado });
    const textos = [d.problema, d.vuelta, ...d.apartado, ...d.paradas.flatMap((p) => [p.hora, p.hasta, p.salida])].filter((t) => t !== null);
    expect(textos.length).toBeGreaterThan(8);
    for (const t of textos) expect(t).not.toMatch(/\d [ap]\. ?m\./);
  });

  it("hasta qué hora, como se dice: «la 1:00» y «las 2:00»", () => {
    const d = dia("14:00", "Escazú", { visitas: [visita("a", "12:00", "13:00", "Escazú")] });
    expect(d.paradas.map((p) => p.hasta)).toEqual(["la 1:00 p. m.", "las 3:00 p. m."]);
  });

  it("al mover, la de antes no cuenta ni choca con ella misma", () => {
    const d = dia("10:30", "Escazú", { visitas: [visita("m", "10:00", "11:00", "Escazú")] }, { mover: "m" });
    expect(d.problema).toBeNull();
    expect(d.paradas.map((p) => p.id)).toEqual(["nueva"]);
  });

  it("una hora que ya pasó no se puede, y sin casa no inventa el camino", () => {
    expect(dia("08:00", "Escazú", {}, { fecha: "2026-12-23" }).problema).toBe("Esa hora ya pasó. Elige una más tarde.");
    expect(dia("10:00", null).paradas[0]).toMatchObject({ donde: null, salida: null, tarde: false });
  });
});
