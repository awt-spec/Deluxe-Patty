import { describe, expect, it } from "vitest";
import {
  armarPropuestas,
  casasParaCliente,
  casasQueConoce,
  chatParaEscribir,
  clavePropuesta,
  enlaceWhatsApp,
  mensajePropuesta,
  paresResueltos,
  parPropuesta,
  porQueEncaja,
  propuestasPorCasa,
  textoHistoria,
  ventanaDelCliente,
  type CasaPropuesta,
  type ClientePropuesta,
} from "@/lib/crm/propuestas";

const AHORA = new Date("2026-11-16T15:00:00Z");
const dias = (n: number) => new Date(AHORA.getTime() - n * 24 * 3600_000).toISOString();
const horas = (n: number) => new Date(AHORA.getTime() - n * 3600_000).toISOString();

const casa = (id: string, extra: Partial<CasaPropuesta> = {}): CasaPropuesta => ({
  id,
  codigo: `DP-${id}`,
  titulo: `Casa ${id}`,
  tipo: "casa",
  operacion: "venta",
  precio: 250000,
  moneda: "USD",
  zona: "Escazú",
  canton: "Escazú",
  habitaciones: 3,
  banos: 2,
  estado: "activa",
  created_at: dias(2),
  foto: null,
  ...extra,
});
const cliente = (id: string, extra: Partial<ClientePropuesta> = {}): ClientePropuesta => ({
  id,
  nombre: `Cliente ${id}`,
  telefono: "50688880001",
  etapa: "interesado",
  busca: { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 260000, moneda: "USD" },
  ultimo_mensaje_cliente_at: horas(3),
  ...extra,
});
const base = { resueltos: new Set<string>(), ahora: AHORA };

describe("armarPropuestas", () => {
  it("junta casas activas de los últimos 14 días con clientes a quienes les encajan", () => {
    const r = armarPropuestas({ ...base, casas: [casa("a")], clientes: [cliente("c1"), cliente("c2", { busca: { operacion: "alquiler" } })] });
    expect(r.map((p) => p.cliente.id)).toEqual(["c1"]);
  });

  it("ignora casas viejas (más de 14 días) o que no están activas", () => {
    const r = armarPropuestas({
      ...base,
      casas: [casa("vieja", { created_at: dias(15) }), casa("limite", { created_at: dias(13) }), casa("pausada", { estado: "pausada" })],
      clientes: [cliente("c1")],
    });
    expect(r.map((p) => p.casa.id)).toEqual(["limite"]);
  });

  it("ignora clientes cerrados, perdidos o sin nada que buscar", () => {
    const r = armarPropuestas({
      ...base,
      casas: [casa("a")],
      clientes: [cliente("c1", { etapa: "cerrado" }), cliente("c2", { etapa: "perdido" }), cliente("c3", { busca: {} }), cliente("c4", { busca: null }), cliente("c5")],
    });
    expect(r.map((p) => p.cliente.id)).toEqual(["c5"]);
  });

  it("deja fuera lo ya propuesto o descartado, solo para ese par", () => {
    const resueltos = paresResueltos(
      [clavePropuesta("enviada", "K", "c1", "a"), clavePropuesta("no", "K", "c2", "a"), clavePropuesta("enviada", "OTRO", "c3", "a")],
      "K",
    );
    const r = armarPropuestas({ ...base, resueltos, casas: [casa("a"), casa("b")], clientes: [cliente("c1"), cliente("c2"), cliente("c3")] });
    const pares = r.map((p) => parPropuesta(p.cliente.id, p.casa.id)).sort();
    expect(pares).toEqual(["c1:b", "c2:b", "c3:a", "c3:b"]);
  });

  it("las marcas de otro corredor no cuentan", () => {
    expect(paresResueltos([clavePropuesta("enviada", "OTRO", "c1", "a")], "K").size).toBe(0);
  });

  it("primero la casa más nueva y, dentro de ella, el mejor encaje", () => {
    const r = armarPropuestas({
      ...base,
      casas: [casa("vieja", { created_at: dias(5) }), casa("nueva", { created_at: dias(1) })],
      clientes: [cliente("flojo", { busca: { zonas: ["Escazú"] } }), cliente("justo", { busca: { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 300000, habitaciones: 3 } })],
    });
    expect(r.map((p) => `${p.casa.id}/${p.cliente.id}`)).toEqual(["nueva/justo", "nueva/flojo", "vieja/justo", "vieja/flojo"]);
  });

  it("respeta el tope", () => {
    const clientes = Array.from({ length: 30 }, (_, i) => cliente(`c${i}`));
    expect(armarPropuestas({ ...base, casas: [casa("a")], clientes }).length).toBe(20);
    expect(armarPropuestas({ ...base, casas: [casa("a")], clientes, limite: 5 }).length).toBe(5);
  });

  it("no cruza monedas: un presupuesto en colones no descarta ni acepta por el precio en dólares", () => {
    const r = armarPropuestas({ ...base, casas: [casa("a", { precio: 250000, moneda: "USD" })], clientes: [cliente("c1", { busca: { presupuesto_max: 100, moneda: "CRC", zonas: ["Escazú"] } })] });
    expect(r.length).toBe(1);
    expect(r[0].puntaje).toBe(1);
  });
});

describe("por qué le sirve", () => {
  const busca = { operacion: "venta" as const, zonas: ["Escazú", "Santa Ana"], presupuesto_max: 260000, moneda: "USD" as const, habitaciones: 3 };

  it("dice la zona, el presupuesto y los cuartos que pidió", () => {
    expect(porQueEncaja(busca, casa("a", { habitaciones: 4 }))).toEqual(["Busca en Escazú", "Entra en su presupuesto", "Pide 3 cuartos y tiene 4"]);
    expect(porQueEncaja({ habitaciones: 1 }, casa("a", { habitaciones: 2 }))).toEqual(["Pide 1 cuarto y tiene 2"]);
  });

  it("con los cuartos justos no suena a que tiene de más", () => {
    expect(porQueEncaja({ habitaciones: 3 }, casa("a"))).toEqual(["Tiene los 3 cuartos que pide"]);
    expect(porQueEncaja({ habitaciones: 1 }, casa("a", { habitaciones: 1 }))).toEqual(["Tiene el cuarto que pide"]);
  });

  it("si se pasa un poco del presupuesto, lo dice en vez de darlo por bueno", () => {
    expect(porQueEncaja({ presupuesto_max: 240000 }, casa("a"))).toEqual(["Se pasa 5 % de su presupuesto"]);
    expect(porQueEncaja({ presupuesto_max: 249900 }, casa("a"))).toEqual(["Se pasa 1 % de su presupuesto"]);
  });

  it("lo que la ficha no trae, o en otra moneda, no se afirma; siempre queda al menos una razón", () => {
    expect(porQueEncaja({ operacion: "venta", presupuesto_max: 100, moneda: "CRC", habitaciones: 3 }, casa("a", { habitaciones: null }))).toEqual(["Quiere comprar"]);
    expect(porQueEncaja({ operacion: "alquiler", tipo: "Apartamento" }, casa("a", { operacion: "alquiler", tipo: "apartamento" }))).toEqual(["Busca apartamento para alquilar"]);
    expect(porQueEncaja({ tipo: "casa" }, casa("a"))).toEqual(["Busca casa"]);
  });

  it("cada propuesta lo trae", () => {
    const [p] = armarPropuestas({ ...base, casas: [casa("a")], clientes: [cliente("c1")] });
    expect(p!.porque).toEqual(["Busca en Escazú", "Entra en su presupuesto"]);
  });
});

describe("las casas que un cliente ya conoce", () => {
  it("la que le interesa, las que visitó o tiene agendadas (también si canceló) y la del anuncio por el que escribió", () => {
    const conoce = casasQueConoce({
      propiedad_interes_id: "a",
      citas: [{ propiedad_id: "b" }, { propiedad_id: null }, { propiedad_id: "a" }],
      anuncio: { propiedad_id: "c" },
    });
    expect(Object.fromEntries(conoce)).toEqual({ a: "interes", b: "visita", c: "interes" });
    // Escribió por el anuncio de una casa y después la visitó: eso dice más.
    expect(casasQueConoce({ propiedad_interes_id: null, citas: [{ propiedad_id: "c" }], anuncio: { propiedad_id: "c" } }).get("c")).toBe("visita");
    expect(casasQueConoce({ propiedad_interes_id: null, citas: [], anuncio: null }).size).toBe(0);
  });
});

describe("propuestasPorCasa", () => {
  it("cada casa una vez, con todos a los que les sirve y en el mismo orden", () => {
    const lista = armarPropuestas({ ...base, casas: [casa("a", { created_at: dias(5) }), casa("b", { created_at: dias(1) })], clientes: [cliente("c1"), cliente("c2")] });
    const r = propuestasPorCasa(lista);
    expect(r.map((x) => [x.casa.id, x.clientes.map((c) => c.cliente.id)])).toEqual([
      ["b", ["c1", "c2"]],
      ["a", ["c1", "c2"]],
    ]);
    expect(r[0]!.clientes[0]).toEqual({ cliente: lista[0]!.cliente, porque: lista[0]!.porque, ventana: lista[0]!.ventana, puntaje: lista[0]!.puntaje });
    expect(propuestasPorCasa([])).toEqual([]);
  });
});

describe("casasParaCliente (Mandar una casa)", () => {
  const armar = (casas: CasaPropuesta[], extra: Partial<Parameters<typeof casasParaCliente>[0]> = {}) =>
    casasParaCliente({
      casas: casas.map((c) => ({ ...c, fotos: 6 })),
      cliente: cliente("c1"),
      conoce: new Map(),
      hechas: new Set(),
      descartadas: new Set(),
      corredor: { nombre_contacto: "Patricia Vargas" },
      ahora: AHORA,
      ...extra,
    });

  it("primero las que le sirven y no conoce; las demás quedan al final, sin inventar por qué", () => {
    const r = armar([casa("lejos", { zona: "Jacó", canton: "Garabito" }), casa("vista"), casa("justa", { created_at: dias(40) })], { conoce: new Map([["vista", "visita" as const]]) });
    expect(r.map((x) => [x.casa.id, x.leSirve, x.ya])).toEqual([
      ["justa", true, null],
      ["vista", true, "visita"],
      ["lejos", false, null],
    ]);
    expect(r[0]!.porque).toEqual(["Busca en Escazú", "Entra en su presupuesto"]);
    expect(r[2]!.porque).toEqual([]);
  });

  it("avisa si ya se la mandó o si dijo que no; que sea su casa de interés pesa más", () => {
    const par = (c: string) => parPropuesta("c1", c);
    const r = armar([casa("a"), casa("b"), casa("c")], { hechas: new Set([par("a"), par("b"), par("c")]), descartadas: new Set([par("b")]), conoce: new Map([["c", "interes" as const]]) });
    expect(Object.fromEntries(r.map((x) => [x.casa.id, x.ya]))).toEqual({ a: "propuesta", b: "no", c: "interes" });
  });

  it("dice cuántas fotos van, con el tope", () => {
    expect(armar([casa("a")])[0]!.fotos).toBe(4);
    expect(armar([]).length).toBe(0);
  });

  it("el mensaje no dice que acaba de entrar una casa vieja, ni que le contó algo que no contó, ni saluda a quien ya está hablando", () => {
    const uno = (extra: Partial<Parameters<typeof casasParaCliente>[0]>, c: CasaPropuesta) => armar([c], extra)[0]!.mensaje.split("\n").slice(0, 2).join("|");
    const vieja = casa("v", { created_at: dias(60) });
    expect(uno({ cliente: cliente("c1", { nombre: "Laura Mora" }) }, vieja)).toBe("Hola Laura, te comparto una casa que creo que te puede gustar, por lo que me contaste que buscas:|");
    expect(uno({ cliente: cliente("c1", { nombre: "Laura Mora", busca: null, ultimo_mensaje_cliente_at: null }) }, vieja)).toBe("Hola Laura, te escribe Patricia.|Te comparto una casa que creo que te puede gustar:");
    expect(uno({ cliente: cliente("c1", { nombre: null }) }, casa("n", { tipo: "lote" }))).toBe("Hola, acaba de entrar una propiedad que creo que te puede gustar, por lo que me contaste que buscas:|");
    // No le calza con lo que pidió: no se le dice que sí.
    expect(uno({ cliente: cliente("c1", { nombre: "Laura Mora" }) }, casa("j", { zona: "Jacó", canton: "Garabito" }))).toBe("Hola Laura, acaba de entrar una casa que creo que te puede gustar:|");
  });

  it("de una casa que ya conoce no se le habla como si fuera nueva para él", () => {
    const [r] = armar([casa("a")], { cliente: cliente("c1", { nombre: "Laura Mora" }), conoce: new Map([["a", "interes" as const]]) });
    expect(r!.mensaje.split("\n")[0]).toBe("Hola Laura, te paso los datos de esta casa:");
  });
});

describe("chatParaEscribir", () => {
  const chat = (id: string, estado: string, ultimo: string | null) => ({ id, estado, ultimo_mensaje_cliente_at: ultimo });
  it("el que está abierto; si todos están archivados, el último en que escribió", () => {
    expect(chatParaEscribir([chat("viejo", "cerrada", horas(1)), chat("abierto", "escalada", horas(30))])?.id).toBe("abierto");
    expect(chatParaEscribir([chat("nunca", "cerrada", null), chat("antes", "cerrada", horas(30)), chat("ultimo", "cerrada", horas(2))])?.id).toBe("ultimo");
    expect(chatParaEscribir([])).toBeNull();
  });
});

describe("ventanaDelCliente", () => {
  it("abierta con un mensaje del cliente de hace menos de 24 horas", () => {
    expect(ventanaDelCliente(horas(23), AHORA)).toEqual({ abierta: true, razon: null });
  });
  it("cerrada pasado un día, con la razón en palabras claras", () => {
    const v = ventanaDelCliente(horas(25), AHORA);
    expect(v.abierta).toBe(false);
    expect(v.razon).toBe("Te escribió hace más de un día: WhatsApp no deja escribirle primero desde aquí. Ábrelo en tu WhatsApp.");
  });
  it("cerrada si nunca escribió", () => {
    expect(ventanaDelCliente(null, AHORA).abierta).toBe(false);
  });
});

describe("mensajePropuesta", () => {
  it("usa solo datos de la ficha, con el precio formateado y su moneda", () => {
    const t = mensajePropuesta({ nombre: "Ana María Solís" }, casa("a"), { nombre_contacto: "Patricia Vargas" });
    expect(t).toContain("Hola Ana, te escribe Patricia.");
    expect(t).toContain("Casa a");
    expect(t).toContain("• Zona: Escazú");
    expect(t).toContain("• Venta: $250.000");
    expect(t).toContain("3 cuartos · 2 baños");
    expect(t).toContain("• Código: DP-a");
    // Desde el panel sale con sus fotos: no se le ofrece mandárselas.
    expect(t.split("\n").at(-1)).toBe("¿Qué te parece? Si te gusta, coordinamos una visita.");
  });

  it("saluda con el nombre, nunca con el trato solo; a una empresa o a quien no se sabe cómo se llama, sin nombre", () => {
    const hola = (nombre: string | null, yaHablan = false) => mensajePropuesta({ nombre }, casa("a"), { nombre_contacto: "Patricia Vargas" }, { yaHablan }).split("\n")[0];
    expect(hola("Doña Cecilia Mora")).toBe("Hola doña Cecilia, te escribe Patricia.");
    expect(hola("Sr. Rojas")).toBe("Hola Sr. Rojas, te escribe Patricia.");
    expect(hola("Doña Cecilia Mora", true)).toMatch(/^Hola doña Cecilia, acaba de entrar una casa/);
    for (const nadie of [null, "  ", "Doña", "Inversiones del Sol S.A."]) expect(hola(nadie)).toBe("Hola, te escribe Patricia.");
  });

  it("en colones y alquiler, con su moneda", () => {
    const t = mensajePropuesta({ nombre: "Luis" }, casa("b", { operacion: "alquiler", precio: 450000, moneda: "CRC" }), { nombre_contacto: "Patricia" });
    expect(t).toContain("• Alquiler: ₡450.000");
  });

  it("no inventa lo que la ficha no trae: sin precio, zona, cuartos ni baños no hay esas líneas", () => {
    const t = mensajePropuesta({ nombre: null }, casa("c", { precio: null, zona: null, habitaciones: null, banos: null }), {});
    expect(t.startsWith("Hola.")).toBe(true);
    expect(t).not.toMatch(/Zona|Venta|Alquiler|cuarto|baño/);
    expect(t).toContain("Código: DP-c");
  });

  it("todas las cifras del texto salen de la ficha", () => {
    const c = casa("d", { precio: 189000, habitaciones: 4, banos: 3 });
    const t = mensajePropuesta({ nombre: "Rosa" }, c, { nombre_contacto: "Pati" });
    const cifras = (t.match(/\d[\d.]*/g) ?? []).map((x) => x.replace(/\./g, ""));
    for (const n of cifras) expect(["189000", "4", "3"]).toContain(n);
  });
});

describe("enlaces y Historia", () => {
  it("wa.me con el texto ya escrito y solo los dígitos del teléfono", () => {
    expect(enlaceWhatsApp("+506 8888-0001", "Hola Ana\n¿Fotos?")).toBe("https://wa.me/50688880001?text=Hola%20Ana%0A%C2%BFFotos%3F");
  });
  it("sin texto abre el chat vacío, sin un «?text=» suelto", () => {
    expect(enlaceWhatsApp("+506 8888-0001")).toBe("https://wa.me/50688880001");
    expect(enlaceWhatsApp("+506 8888-0001", "  ")).toBe("https://wa.me/50688880001");
  });
  it("la línea de la Historia lleva título y código", () => {
    expect(textoHistoria(casa("a"))).toBe("Le propuse Casa a (DP-a)");
  });
});
