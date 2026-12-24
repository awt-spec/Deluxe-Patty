import { describe, expect, it } from "vitest";
import {
  avisoAlDeshacer,
  avisoDelAnuncio,
  avisoDePrecio,
  avisoDeRecordatorios,
  avisoDeVisitas,
  dudaDeOtraVenta,
  dudaDeOtroNombre,
  dudaDePausar,
  dudaDePrecio,
  leerHasta,
  mensajeYaNoEsta,
  planearReserva,
  previaDe,
  quedaAbierto,
  type AlrededorDeLaCasa,
} from "../lib/crm/casas-ciclo";
import { yaSeLeConfirmo } from "../lib/agenda/mensaje-visita";
import { AHORA, ZONA, anuncio, casa, cliente, detalle, dia, hace, visita, type Entrada } from "./casas-base";

// Vender, reservar y pausar: qué queda abierto y cómo se cuenta. Lo que escribe está probado en tests/acciones/casas-ciclo.test.ts.

const alrededor = (x: Partial<AlrededorDeLaCasa> = {}): AlrededorDeLaCasa => ({ chats: new Map(), porGoogle: new Set(), comisionPct: 5, ahora: AHORA, zona: ZONA, ...x });
const previa = (e: Entrada, x: Partial<AlrededorDeLaCasa> = {}) => previaDe(detalle(e)!, alrededor(x));
const quiere = (id: string, x: Parameters<typeof cliente>[1] = {}) => cliente(id, { propiedad_interes_id: "k1", ...x });

describe("antes de vender", () => {
  it("propone primero a quien la reservó, luego a quien ofreció más y luego a los demás", () => {
    const p = previa({
      casas: [casa({ estado: "reservada" })],
      clientes: [
        quiere("nuevo", { etapa: "nuevo" }),
        quiere("ofrecio", { etapa: "negociando", oferta_monto: 450_000 }),
        quiere("reservo", { etapa: "negociando", oferta_monto: 440_000 }),
        quiere("perdido", { etapa: "perdido" }),
      ],
      visitas: [visita("v1", "ofrecio", 3, "realizada")],
      actividades: [{ contacto_id: "reservo", tipo: "nota", texto: "Reservó Casa en Escazú (P-001)", created_at: hace(1) }],
    });
    expect(p.candidatos.map((c) => c.id)).toEqual(["reservo", "ofrecio", "nuevo"]);
    expect(p.candidatos[0]).toMatchObject({ reservo: true, visito: false, oferta: { monto: 440_000, moneda: "USD" } });
    expect(p.candidatos[1]).toMatchObject({ reservo: false, visito: true });
    expect(p.quedaComo).toBe("vendida");
    expect(previa({ casas: [casa({ operacion: "alquiler" })] }).quedaComo).toBe("alquilada");
  });

  it("también cuenta a quien la vio aunque hoy le interese otra", () => {
    const p = previa({ casas: [casa(), casa({ id: "k2", codigo: "P-002", titulo: "Casa en Belén" })], clientes: [cliente("vio", { propiedad_interes_id: "k2" })], visitas: [visita("v1", "vio", 4, "realizada")] });
    expect(p.candidatos.map((c) => c.id)).toEqual(["vio"]);
    // Pero no se le ofrece otra casa por esta: la suya es otra.
    expect(p.otros).toEqual([]);
  });

  it("dice qué visitas vienen, a quién no se le puede escribir y a quién le llega por Google", () => {
    const p = previa(
      {
        clientes: [quiere("ana", { nombre: "Ana Mora" }), quiere("luis", { nombre: "Luis Solano" }), quiere("eva", { nombre: "Eva Ruiz" })],
        visitas: [visita("v1", "ana", -1, "confirmada"), visita("v2", "luis", -2, "agendada"), visita("v3", "eva", -3, "agendada"), visita("v4", "eva", 5, "realizada"), visita("v5", "ana", -4, "cancelada")],
      },
      { chats: new Map([["ana", { id: "chat-1", escribio: hace(0, 2) }], ["luis", { id: "chat-2", escribio: hace(3) }]]), porGoogle: new Set(["v2"]) },
    );
    expect(p.visitas.map((v) => v.id)).toEqual(["v1", "v2", "v3"]);
    expect(p.visitas[0]).toMatchObject({ cliente: "Ana Mora", cuando: "mañana, 12:00 p. m.", noSeLeEscribe: null, porGoogle: false });
    expect(p.visitas[0]!.mensaje).toBe(mensajeYaNoEsta({ inicio: new Date(hace(-1)), casa: "Casa en Escazú", zona: ZONA }));
    expect(p.visitas[1]!.noSeLeEscribe).toMatch(/hace más de un día/);
    expect(p.visitas[1]!.porGoogle).toBe(true);
    expect(p.visitas[2]!.noSeLeEscribe).toMatch(/todavía no ha escrito/);
  });

  it("una visita que ya empezó no se cancela", () => {
    const enCurso = { ...visita("v1", "ana", 0, "confirmada"), inicio: hace(0, 0.5), fin: hace(0, -0.5) };
    expect(previa({ clientes: [quiere("ana")], visitas: [enCurso] }).visitas).toEqual([]);
  });

  it("el anuncio solo sale si sigue puesto en Encuentra24", () => {
    expect(previa({ anuncios: [anuncio()] }).anuncio).toMatchObject({ id: "a1", url: "https://www.encuentra24.com/costa-rica-es/1" });
    expect(previa({ anuncios: [anuncio({ estado: "vencido", vence_en: dia(3) })] }).anuncio).not.toBeNull();
    expect(previa({ anuncios: [anuncio({ estado: "borrador", url: null, publicado_en: null, vence_en: null })] }).anuncio).toBeNull();
    expect(previa({ anuncios: [anuncio({ estado: "pausado" })] }).anuncio).toBeNull();
    // Solo el enlace en la ficha: el panel no lo puede pausar, pero hay que quitarlo.
    expect(previa({ casas: [casa({ url_e24: "https://www.encuentra24.com/costa-rica-es/7" })] }).anuncio).toMatchObject({ id: null, url: "https://www.encuentra24.com/costa-rica-es/7" });
  });

  it("los demás interesados dicen si ya tienen un recordatorio", () => {
    const p = previa({ clientes: [quiere("a", { nombre: "Ana" }), quiere("b", { nombre: "Luis", seguimiento_fecha: dia(-2) }), quiere("c", { etapa: "perdido" })] });
    expect(p.otros).toEqual(expect.arrayContaining([{ id: "a", nombre: "Ana", conRecordatorio: false }, { id: "b", nombre: "Luis", conRecordatorio: true }]));
    expect(p.otros).toHaveLength(2);
  });

  it("en una casa del sitio recuerda cambiarla también allá", () => {
    expect(previa({ casas: [casa({ codigo: "DP-AB12CD" })] }).enElSitio).toMatch(/también allá/);
    expect(previa({}).enElSitio).toBeNull();
  });

  it("si ya tiene la venta anotada, dice de quién y dónde se corrige", () => {
    const p = previa({ casas: [casa({ estado: "vendida" })], clientes: [cliente("c1", { nombre: "Marco Solís", etapa: "cerrado", cierre_propiedad_id: "k1", cierre_precio: 480_000, cierre_at: hace(5) })] });
    expect(p.yaAnotada).toEqual({ texto: "La venta ya está anotada: Marco Solís, $480.000.", href: "/panel/clientes/c1", cliente: "Marco Solís" });
    expect(previa({ casas: [casa({ estado: "vendida" })] }).yaAnotada).toBeNull();
  });
});

describe("lo que queda abierto según quién compra", () => {
  const p = previa({
    clientes: [quiere("ana", { nombre: "Ana Mora" }), quiere("luis", { nombre: "Luis Solano" })],
    visitas: [visita("v1", "ana", -1, "confirmada"), visita("v2", "luis", -2, "agendada")],
  });
  it("las visitas y el recordatorio de quien compra no se tocan", () => {
    const q = quedaAbierto(p, "ana");
    expect(q.visitas.map((v) => v.id)).toEqual(["v2"]);
    expect(q.suyas.map((v) => v.id)).toEqual(["v1"]);
    expect(q.otros.map((o) => o.id)).toEqual(["luis"]);
  });
  it("si la compró alguien de afuera, quedan todas", () => {
    const q = quedaAbierto(p, null);
    expect([q.visitas.length, q.suyas.length, q.otros.length]).toEqual([2, 0, 2]);
  });
});

describe("lo que se le escribe al cliente", () => {
  const inicio = new Date(hace(-1));
  const texto = mensajeYaNoEsta({ inicio, casa: "Casa en Escazú", zona: ZONA });
  it("va de usted, con la casa y la hora, y sin doble punto", () => {
    expect(texto).toBe("Le escribo para avisarle que Casa en Escazú ya no está disponible, así que la visita del jueves 24 de diciembre, 12:00 p. m. queda cancelada. Con gusto le ayudo a buscar otra opción.");
    expect(texto).not.toMatch(/\.\./);
  });
  it("si después se le vuelve a confirmar esa hora, cuenta como un cambio y se le confirma otra vez", () => {
    expect(yaSeLeConfirmo([texto, "Le confirmo su visita del jueves 24 de diciembre, 12:00 p. m."], inicio, ZONA)).toBe(false);
  });
});

describe("cómo se cuentan las visitas", () => {
  const p = previa({
    clientes: [quiere("ana", { nombre: "Ana Mora" }), quiere("luis", { nombre: "Luis Solano" })],
    visitas: [visita("v1", "ana", -1, "confirmada"), visita("v2", "luis", -2, "agendada")],
  });
  const [ana, luis] = p.visitas as [(typeof p.visitas)[number], (typeof p.visitas)[number]];
  const nada = { canceladas: [], fallaron: [], quedan: [], suyas: [] };

  it("canceladas y avisadas", () => {
    expect(avisoDeVisitas({ ...nada, canceladas: [{ ...ana, aviso: "si" }] })).toBe("Cancelé la visita de Ana Mora y le avisé por WhatsApp.");
    expect(avisoDeVisitas({ ...nada, canceladas: [{ ...ana, aviso: "si" }, { ...luis, aviso: "si" }] })).toBe("Cancelé 2 visitas y les avisé por WhatsApp.");
  });
  it("si a alguien no se le pudo avisar, dice a quién", () => {
    expect(avisoDeVisitas({ ...nada, canceladas: [{ ...ana, aviso: "si" }, { ...luis, aviso: "no" }] })).toBe("Cancelé 2 visitas. No le pude avisar a Luis Solano: escríbele tú.");
    expect(avisoDeVisitas({ ...nada, canceladas: [{ ...ana, aviso: "no" }, { ...luis, aviso: "no" }] })).toBe("Cancelé 2 visitas. No les pude avisar a Ana Mora y Luis Solano: escríbeles tú.");
    expect(avisoDeVisitas({ ...nada, canceladas: [{ ...ana, aviso: "no_se" }] })).toBe("Cancelé la visita de Ana Mora. No sé si le llegó el aviso: míralo en su chat.");
  });
  it("si no pidió avisar, lo dice, y también que Google sí les escribe", () => {
    expect(avisoDeVisitas({ ...nada, canceladas: [{ ...ana, aviso: null }] })).toBe("Cancelé la visita de Ana Mora: no le escribí.");
    expect(avisoDeVisitas({ ...nada, canceladas: [{ ...ana, aviso: null }, { ...luis, aviso: null, porGoogle: true }] })).toBe("Cancelé 2 visitas: no les escribí, pero a Luis Solano Google le manda la cancelación por correo.");
  });
  it("las que siguen en pie y la de quien compra", () => {
    expect(avisoDeVisitas({ ...nada, quedan: [ana, luis] })).toBe("Siguen en la agenda 2 visitas a esta casa: Ana Mora y Luis Solano.");
    expect(avisoDeVisitas({ ...nada, quedan: [luis], suyas: [ana] })).toBe("Sigue en la agenda la visita de Luis Solano. La de Ana Mora sigue.");
    expect(avisoDeVisitas({ ...nada, suyas: [ana] })).toBe("La visita de Ana Mora sigue en la agenda.");
    expect(avisoDeVisitas({ ...nada, fallaron: [ana] })).toBe("No pude cancelar la visita de Ana Mora: revísala en la agenda.");
    expect(avisoDeVisitas(nada)).toBe("");
  });

  // Se nombra a las personas, no a las visitas.
  const otraDeAna = { ...ana, id: "v3" };
  it("quien tiene dos visitas sale una sola vez, y en singular", () => {
    const deAna = (aviso: "si" | "no" | "no_se" | null, x: Partial<typeof ana> = {}) => [ana, otraDeAna].map((v) => ({ ...v, ...x, aviso }));
    expect(avisoDeVisitas({ ...nada, canceladas: deAna("si") })).toBe("Cancelé las 2 visitas de Ana Mora y le avisé por WhatsApp.");
    expect(avisoDeVisitas({ ...nada, canceladas: deAna("no") })).toBe("Cancelé las 2 visitas de Ana Mora. No le pude avisar: escríbele tú.");
    expect(avisoDeVisitas({ ...nada, canceladas: deAna("no_se") })).toBe("Cancelé las 2 visitas de Ana Mora. No sé si le llegó el aviso: míralo en su chat.");
    expect(avisoDeVisitas({ ...nada, canceladas: deAna(null) })).toBe("Cancelé las 2 visitas de Ana Mora: no le escribí.");
    expect(avisoDeVisitas({ ...nada, canceladas: deAna(null, { porGoogle: true }) })).toBe("Cancelé las 2 visitas de Ana Mora: no le escribí, pero Google le manda la cancelación por correo.");
    expect(avisoDeVisitas({ ...nada, canceladas: [...deAna("no"), { ...luis, aviso: "no" }] })).toBe("Cancelé 3 visitas. No les pude avisar a Ana Mora y Luis Solano: escríbeles tú.");
    expect(avisoDeVisitas({ ...nada, fallaron: [ana, otraDeAna] })).toBe("No pude cancelar las 2 visitas de Ana Mora: revísalas en la agenda.");
    expect(avisoDeVisitas({ ...nada, quedan: [ana, otraDeAna] })).toBe("Siguen en la agenda las 2 visitas de Ana Mora.");
    expect(avisoDeVisitas({ ...nada, quedan: [ana, otraDeAna, luis] })).toBe("Siguen en la agenda 3 visitas a esta casa: Ana Mora y Luis Solano.");
    expect(avisoDeVisitas({ ...nada, quedan: [luis], suyas: [ana, otraDeAna] })).toBe("Sigue en la agenda la visita de Luis Solano. Las de Ana Mora siguen.");
    expect(avisoDeVisitas({ ...nada, suyas: [ana, otraDeAna] })).toBe("Las 2 visitas de Ana Mora siguen en la agenda.");
  });
  it("dos que se llaman igual son dos personas", () => {
    const tocaya = { ...ana, clienteId: "ana2" };
    expect(avisoDeVisitas({ ...nada, canceladas: [ana, tocaya].map((v) => ({ ...v, aviso: "si" as const })) })).toBe("Cancelé 2 visitas y les avisé por WhatsApp.");
    expect(avisoDeVisitas({ ...nada, quedan: [ana, tocaya] })).toBe("Siguen en la agenda 2 visitas a esta casa: Ana Mora y Ana Mora.");
    expect(avisoAlDeshacer({ avisados: [ana, tocaya] })).toMatch(/ya les había avisado\.$/);
  });
  it("antes de pausarla dice de quién son y que no se cancelan", () => {
    expect(dudaDePausar([ana])).toBe("Tiene una visita por venir, la de Ana Mora. Pausarla no la cancela.");
    expect(dudaDePausar([ana, otraDeAna])).toBe("Tiene 2 visitas por venir, las de Ana Mora. Pausarla no las cancela.");
    expect(dudaDePausar([ana, luis])).toBe("Tiene 2 visitas por venir: Ana Mora y Luis Solano. Pausarla no las cancela.");
  });
});

describe("los recordatorios para ofrecerles otra", () => {
  it("dice a quiénes y, si nadie quedó con uno nuevo, quiénes ya tenían", () => {
    expect(avisoDeRecordatorios({ puestos: ["Ana Mora"], yaTenian: [] })).toBe("Mañana te recuerdo ofrecerle otra casa a Ana Mora.");
    // Al vender el aviso ya dice bastante: quien ya tenía uno solo se nombra si no se puso ninguno.
    expect(avisoDeRecordatorios({ puestos: ["Ana", "Luis"], yaTenian: ["Eva"] })).toBe("Mañana te recuerdo ofrecerles otra casa a Ana y Luis.");
    expect(avisoDeRecordatorios({ puestos: [], yaTenian: ["Eva", "Iris"] })).toBe("Eva e Iris ya tenían un recordatorio y sigue igual.");
    expect(avisoDeRecordatorios({ puestos: ["Ana", "Luis", "Eva", "Sofía", "Marta"], yaTenian: [] })).toBe("Mañana te recuerdo ofrecerles otra casa a Ana, Luis, Eva y 2 más.");
    expect(avisoDeRecordatorios({ puestos: [], yaTenian: [] })).toBe("");
  });
});

describe("hasta cuándo se reserva", () => {
  it("puede ir vacía; si no, de hoy a un año", () => {
    expect(leerHasta("", "2026-12-23")).toEqual({ ok: true, valor: null });
    expect(leerHasta("2026-12-23", "2026-12-23")).toEqual({ ok: true, valor: "2026-12-23" });
    expect(leerHasta("2027-01-15", "2026-12-23")).toEqual({ ok: true, valor: "2027-01-15" });
    expect(leerHasta("2026-12-22", "2026-12-23")).toMatchObject({ ok: false, motivo: expect.stringMatching(/ya pasó/) });
    expect(leerHasta("2062-01-15", "2026-12-23")).toMatchObject({ ok: false, motivo: expect.stringMatching(/año/) });
    expect(leerHasta("2027-02-30", "2026-12-23")).toMatchObject({ ok: false });
  });
});

describe("precios que hay que confirmar", () => {
  const lista = { precio: 500_000, moneda: "USD" as const, operacion: "venta" as const };
  it("un cero de más, uno de menos o el cambio de moneda", () => {
    expect(dudaDePrecio({ precio: 5_000_000, moneda: "USD" }, lista)).toMatch(/10 veces/);
    expect(dudaDePrecio({ precio: 50_000, moneda: "USD" }, lista)).toBe("Entendí $50.000 y hoy está en $500.000: baja más de la mitad. Revisa que no falte un cero.");
    expect(dudaDePrecio({ precio: 260_000_000, moneda: "CRC" }, lista)).toBe("Hoy está en dólares ($500.000) y quedaría en colones (₡260.000.000).");
  });
  it("una rebaja o una subida normal no preguntan, ni el primer precio", () => {
    expect(dudaDePrecio({ precio: 440_000, moneda: "USD" }, lista)).toBeNull();
    expect(dudaDePrecio({ precio: 620_000, moneda: "USD" }, lista)).toBeNull();
    expect(dudaDePrecio({ precio: 620_000, moneda: "USD" }, { ...lista, precio: null })).toBeNull();
  });
});

describe("cómo se cuenta el precio nuevo", () => {
  const casa = { precio: 500_000, moneda: "USD" as const, operacion: "venta" as const };
  it("cuánto bajó, a quién contarle y dónde más cambiarlo", () => {
    expect(avisoDePrecio({ precio: 480_000, moneda: "USD" }, casa, { interesados: ["Ana Mora", "Luis Solano"], anuncio: "publicado" })).toBe(
      "Listo: quedó en $480.000 (antes $500.000). Bajó 4\u00a0%: puedes contárselo a Ana Mora y Luis Solano. El anuncio de Encuentra24 sigue con el de antes: cámbialo allá.",
    );
  });
  it("si subió o cambió de moneda no manda a contarle a nadie", () => {
    expect(avisoDePrecio({ precio: 520_000, moneda: "USD" }, casa, { interesados: ["Ana Mora"], anuncio: "ninguno" })).toBe("Listo: quedó en $520.000 (antes $500.000). Subió 4\u00a0%.");
    expect(avisoDePrecio({ precio: 250_000_000, moneda: "CRC" }, casa, { interesados: ["Ana Mora"], anuncio: "vencido" })).toBe("Listo: quedó en ₡250.000.000 (antes $500.000).");
  });
  it("el primer precio y un alquiler", () => {
    expect(avisoDePrecio({ precio: 480_000, moneda: "USD" }, { ...casa, precio: null }, { interesados: ["Ana Mora"], anuncio: "ninguno" })).toBe("Listo: quedó en $480.000.");
    expect(avisoDePrecio({ precio: 1_450, moneda: "USD" }, { precio: 1_500, moneda: "USD", operacion: "alquiler" }, { interesados: [], anuncio: "ninguno" })).toBe("Listo: quedó en $1.450 al mes (antes $1.500). Bajó 3,3\u00a0%.");
  });
});

describe("el anuncio al cerrar", () => {
  it("aquí solo se pausa: quitarlo de Encuentra24 siempre le toca a ella", () => {
    expect(avisoDelAnuncio("publicado", "pausado")).toBe("Pausé el anuncio aquí: quítalo también de Encuentra24.");
    expect(avisoDelAnuncio("vencido", "pausado")).toBe("Pausé el anuncio aquí: quítalo también de Encuentra24.");
    expect(avisoDelAnuncio("por_vencer", "fallo")).toBe("No pude pausar el anuncio: páusalo en Anuncios y quítalo de Encuentra24.");
    expect(avisoDelAnuncio("solo_enlace", "ninguno")).toBe("El anuncio sigue publicado: quítalo de Encuentra24.");
    expect(avisoDelAnuncio("publicado", null)).toBe("El anuncio sigue publicado: quítalo de Encuentra24.");
  });
  it("uno que ya venció, pausado o sin publicar no hay que quitarlo", () => {
    for (const situacion of ["vencido", "pausado", "preparado", "ninguno"] as const) expect(avisoDelAnuncio(situacion, null)).toBeNull();
  });
});

describe("quien ya tiene una venta anotada", () => {
  const eva = { nombre: "Eva Ruiz", etapa: "cerrado" as const, cierre_propiedad_id: "k2", cierre_precio: 295_000, cierre_moneda: "USD" };
  it("si es de otra casa no se pisa: cada cliente lleva una sola", () => {
    expect(dudaDeOtraVenta(eva, "k1", { titulo: "Casa en Belén", operacion: "venta" })).toEqual({ esEsta: false, texto: "Eva Ruiz ya tiene anotada la venta de Casa en Belén, y cada cliente lleva una sola." });
    expect(dudaDeOtraVenta(eva, "k1", { titulo: "Apartamento", operacion: "alquiler" })!.texto).toMatch(/anotado el alquiler de Apartamento/);
    // La casa se borró: igual tiene una venta.
    expect(dudaDeOtraVenta(eva, "k1", null)!.texto).toBe("Eva Ruiz ya tiene anotada la venta de otra casa, y cada cliente lleva una sola.");
  });
  it("si no dice de qué casa es, se pregunta si es esta", () => {
    expect(dudaDeOtraVenta({ ...eva, cierre_propiedad_id: null }, "k1", null)).toEqual({ esEsta: true, texto: "Eva Ruiz ya tiene anotada una venta de $295.000 que no dice de qué casa es. ¿Es esta?" });
  });
  it("la de esta misma casa, una etapa Cerró sin precio o una venta anulada no preguntan", () => {
    expect(dudaDeOtraVenta(eva, "k2", { titulo: "Casa en Belén", operacion: "venta" })).toBeNull();
    expect(dudaDeOtraVenta({ ...eva, cierre_propiedad_id: null, cierre_precio: null }, "k1", null)).toBeNull();
    expect(dudaDeOtraVenta({ ...eva, etapa: "negociando" }, "k1", null)).toBeNull();
  });
});

describe("un teléfono que ya es de alguien", () => {
  it("no pregunta si se llaman parecido, con tildes, trato o apellido de más", () => {
    for (const [escrito, guardado] of [["don Luis", "Luis Solano"], ["MARIA JOSE", "María José Vargas"], ["Laura Mora", "Laura"], ["Sra. Rojas", "Ana Rojas"]] as const) {
      expect(dudaDeOtroNombre(escrito, guardado), `${escrito} / ${guardado}`).toBeNull();
    }
  });
  it("pregunta si es otra persona: el trato y el «de la» no la hacen la misma", () => {
    expect(dudaDeOtroNombre("Rosa Vega", "Emily Carter")).toBe("Ese teléfono es de Emily Carter, no de Rosa Vega. Revisa el número.");
    expect(dudaDeOtroNombre("Doña Marta", "Doña Cecilia")).not.toBeNull();
    expect(dudaDeOtroNombre("Ana de la Cruz", "Eva de la O")).not.toBeNull();
  });
});

describe("al deshacer", () => {
  it("dice lo que no volvió a como estaba", () => {
    expect(avisoAlDeshacer({})).toBe("Listo, quedó como estaba.");
    expect(avisoAlDeshacer({ nuevo: "Rosa Vega" })).toBe("Listo, quedó como estaba. Rosa Vega sigue en tus clientes.");
    const ana = { clienteId: "ana", cliente: "Ana Mora" };
    expect(avisoAlDeshacer({ avisados: [ana] })).toBe("Listo, quedó como estaba. La visita de Ana Mora sigue cancelada: ya le había avisado.");
    expect(avisoAlDeshacer({ avisados: [ana, ana] })).toBe("Listo, quedó como estaba. Las 2 visitas de Ana Mora siguen canceladas: ya le había avisado.");
    expect(avisoAlDeshacer({ avisados: [ana, ana, { clienteId: "luis", cliente: "Luis Solano" }] })).toBe("Listo, quedó como estaba. Las visitas de Ana Mora y Luis Solano siguen canceladas: ya les había avisado.");
    expect(avisoAlDeshacer({ sinReponer: [{ cliente: "Luis Solano", motivo: "A la hora de antes ya hay otra visita." }], anuncioSigue: true })).toBe(
      "Listo, quedó como estaba. La visita de Luis Solano sigue cancelada. A la hora de antes ya hay otra visita. El anuncio sigue pausado: cámbialo en Anuncios.",
    );
  });
  it("si lo de quien la compró no se pudo quitar, no dice que quedó como estaba", () => {
    expect(avisoAlDeshacer({ sinQuitar: "Marco Solís" })).toBe("La casa volvió a como estaba, pero no pude cambiar a Marco Solís: revisa su ficha.");
  });
});

describe("quien reserva", () => {
  const casa = { id: "k1", titulo: "Casa en Escazú", codigo: "P-001" };
  const ahora = "2026-12-23T18:00:00.000Z";
  const ana = { etapa: "visita" as const, propiedad_interes_id: "k1", oferta_monto: null, oferta_moneda: "USD" };
  const cambios = (cliente: Parameters<typeof planearReserva>[0]["cliente"]) => planearReserva({ cliente, casa, hasta: null, ahora }).cambios;

  it("pasa a Negociando y queda anotado hasta cuándo", () => {
    expect(planearReserva({ cliente: ana, casa, hasta: "2027-01-15", ahora })).toEqual({
      cambios: { etapa: "negociando", etapa_at: ahora },
      historia: [
        { tipo: "nota", texto: "Reservó Casa en Escazú (P-001) hasta el 15 de enero de 2027" },
        { tipo: "etapa", texto: "Pasó a Negociando" },
      ],
      aviso: null,
    });
    expect(cambios({ ...ana, etapa: "negociando" })).toEqual({});
    expect(cambios(null)).toEqual({ propiedad_interes_id: "k1", etapa: "negociando", etapa_at: ahora });
    expect(cambios({ ...ana, etapa: "perdido" })).toEqual({ etapa: "negociando", etapa_at: ahora, motivo_perdida: null });
  });
  it("si quería otra, ahora le interesa esta; y si había ofrecido por la otra, lo dice", () => {
    expect(cambios({ ...ana, etapa: "negociando", propiedad_interes_id: "k2" })).toEqual({ propiedad_interes_id: "k1" });
    expect(planearReserva({ cliente: { ...ana, propiedad_interes_id: "k2", oferta_monto: 300_000 }, casa, hasta: null, ahora }).aviso).toBe("Su oferta de $300.000 sigue anotada: cámbiala si era por otra casa.");
  });
  it("a quien ya compró una no se le toca nada: de ahí sale su venta", () => {
    const plan = planearReserva({ cliente: { ...ana, etapa: "cerrado", propiedad_interes_id: "k2" }, casa, hasta: null, ahora });
    expect(plan.cambios).toEqual({});
    expect(plan.historia).toHaveLength(1);
  });
});
