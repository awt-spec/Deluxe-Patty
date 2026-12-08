import { describe, expect, it } from "vitest";
import {
  armarPropuestas,
  clavePropuesta,
  enlaceWhatsApp,
  mensajePropuesta,
  paresResueltos,
  parPropuesta,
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
    expect(t).toContain("¿Te mando fotos o coordinamos una visita?");
  });

  it("en colones y alquiler, con su moneda", () => {
    const t = mensajePropuesta({ nombre: "Luis" }, casa("b", { operacion: "alquiler", precio: 450000, moneda: "CRC" }), { nombre_contacto: "Patricia" });
    expect(t).toContain("• Alquiler: CRC 450.000");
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
  it("la línea de la Historia lleva título y código", () => {
    expect(textoHistoria(casa("a"))).toBe("Le propuse Casa a (DP-a)");
  });
});
