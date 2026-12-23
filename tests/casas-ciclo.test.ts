import { describe, expect, it } from "vitest";
import {
  avisoDeRecordatorios,
  avisoDeVisitas,
  dudaDePrecio,
  leerHasta,
  mensajeYaNoEsta,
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
    expect(p.visitas[2]!.noSeLeEscribe).toMatch(/no te ha escrito/);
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
    expect(avisoDeVisitas({ ...nada, quedan: [luis], suyas: [ana] })).toBe("Sigue en la agenda la visita de Luis Solano. La de Ana Mora, que la compró, no la toqué.");
    expect(avisoDeVisitas({ ...nada, suyas: [ana] })).toBe("La visita de Ana Mora sigue en la agenda.");
    expect(avisoDeVisitas({ ...nada, fallaron: [ana] })).toBe("No pude cancelar la visita de Ana Mora: revísala en la agenda.");
    expect(avisoDeVisitas(nada)).toBe("");
  });
});

describe("los recordatorios para ofrecerles otra", () => {
  it("dice a quiénes y quiénes ya tenían uno", () => {
    expect(avisoDeRecordatorios({ puestos: ["Ana Mora"], yaTenian: [] })).toBe("Mañana te recuerdo ofrecerle otra casa a Ana Mora.");
    expect(avisoDeRecordatorios({ puestos: ["Ana", "Luis"], yaTenian: ["Eva"] })).toBe("Mañana te recuerdo ofrecerles otra casa a Ana y Luis. Eva ya tenía un recordatorio y sigue igual.");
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
