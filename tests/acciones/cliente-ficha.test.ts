import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ficha } from "@/app/panel/clientes/[id]/armar";
import { planearCierre } from "@/lib/crm/cerrar";
import { textoFila } from "@/lib/crm/contable";
import { clavePropuesta } from "@/lib/crm/propuestas";
import { baseFalsa, type BaseFalsa } from "../base-falsa";
import { AHORA, MIO, OTRO, casa, conChat, corredor, deElla, hace, id, msj, propuesta, renglon, tablas, visita, type Tablas } from "../filas-chat";
import { estado } from "./entorno";

// La ficha de un cliente, de la base a lo que se ve: qué se lee (solo lo suyo, solo lo que se dijeron de verdad) y cómo se cuenta según
// la etapa. Con la base falsa que contesta como la de verdad, también con lo embebido.

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/cache", () => import("./mocks/cache"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));

const base = vi.hoisted(() => ({ backend: null as BaseFalsa | null }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => base.backend!.supabase }));

const { leerFicha } = await import("@/app/panel/clientes/[id]/leer");
const { armarFicha } = await import("@/app/panel/clientes/[id]/armar");
const { GET } = await import("@/app/panel/clientes/[id]/para-mandar/route");

type Fila = Record<string, unknown>;
const DIA = 24 * 60;
const YO = id(2, 1);
/** Lo que la ficha lee de una casa además de lo de siempre. */
const suCasa = (n: number, x: Fila = {}) => casa(n, { m2_construccion: 200, m2_terreno: 400, distrito: null, amenidades: [], "portada:fotos->0": null, ...x });

let t: Tablas & { correos_procesados: Fila[] };
let sesion: BaseFalsa;

/** El cliente `n` con su chat, con todo lo que trae en la base. */
const conCliente = (n: number, cliente: Fila = {}, mensajes: Fila[] = [], chat: Fila = {}) =>
  conChat(t, n, mensajes, {
    chat: { resumen: null, ...chat },
    cliente: { etapa_at: hace(DIA * 10), motivo_perdida: null, cierre_propiedad_id: null, cierre_precio: null, cierre_comision: null, cierre_moneda: null, cierre_at: null, oferta_moneda: "USD", ...cliente },
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  t = { ...tablas(), correos_procesados: [] };
  t.propiedades.push(suCasa(1, { titulo: "Casa en Escazú", precio: 500_000 }), suCasa(2, { titulo: "Casa en Jacó", zona: "Jacó", canton: "Garabito", precio: 420_000 }));
});
afterEach(() => vi.useRealTimers());

function entrar(errorEn: string[] = []) {
  sesion = baseFalsa(t, { sesion: MIO, errorEn });
  base.backend = baseFalsa(t);
  estado.sesion = { supabase: sesion.supabase as never, corredor: corredor({ comision_pct: 5 }) as never, usuario: { id: id(1, 7), email: "patricia@ejemplo.com" } };
}
async function ficha(cliente = YO): Promise<Ficha> {
  entrar();
  const leido = await leerFicha(cliente);
  expect(leido).not.toBeNull();
  return armarFicha(leido!, AHORA);
}
/** Todo lo que se ve de la ficha, para comprobar que algo no salga en ninguna parte. */
const todo = (f: Ficha) => JSON.stringify(f);

describe("lo que se dijeron", () => {
  it("cita lo último que escribió, no lo primero, aunque la base guarde los mensajes en otro orden", async () => {
    const mensajes = [msj(5, { contenido: "¿Alguna noticia de la oferta?" }), msj(DIA * 34, { contenido: "Vi la casa en Encuentra24" }), deElla(DIA * 33, { contenido: "Con gusto le cuento" })];
    conCliente(1, {}, mensajes, { estado: "escalada" });
    const f = await ficha();
    expect(f.dijo).toMatchObject({ texto: "«¿Alguna noticia de la oferta?»" });
    expect(f.pasos[0]).toMatchObject({ tipo: "contestar", que: "hablar", sobre: "«¿Alguna noticia de la oferta?»" });
  });

  it("lo que espera el visto bueno o no se mandó no sale en ninguna parte", async () => {
    conCliente(1, {}, [
      msj(60, { contenido: "¿Tiene piscina?" }),
      propuesta(50, { contenido: "Sí, tiene piscina" }),
      propuesta(DIA, { contenido: "Descartado por ella", estado_borrador: "descartado" }),
      deElla(DIA * 2, { contenido: "Corregido por ella", estado_borrador: "corregido" }),
    ]);
    const f = await ficha();
    expect(todo(f)).not.toMatch(/Sí, tiene piscina|Descartado por ella/u);
    expect(todo(f)).toContain("Corregido por ella");
    expect(f.pasos[0]).toMatchObject({ tipo: "contestar", que: "respuesta", sobre: "«¿Tiene piscina?»" });
  });

  it("a quien ya cerró, si escribe, también hay que contestarle", async () => {
    conCliente(1, { etapa: "cerrado", cierre_at: hace(DIA * 50), cierre_precio: 400_000, cierre_moneda: "USD" }, [msj(30, { contenido: "Se nos dañó el calentador" }), deElla(DIA * 60)], { control: "corredor" });
    const f = await ficha();
    expect(f.activo).toBe(false);
    expect(f.pasos[0]).toMatchObject({ tipo: "contestar", sobre: "«Se nos dañó el calentador»" });
  });
});

describe("de quién es", () => {
  it.each([
    ["de otro corredor", id(2, 9)],
    ["que no existe", id(2, 404)],
    ["con un código que no es", "1 or 1=1"],
  ])("un cliente %s no se abre, y no se escribe nada", async (_, cual) => {
    conCliente(1);
    conCliente(9, { nombre: "Laura Ajena" }, [msj(5, { contenido: "Un secreto de otro" })], { corredor_id: OTRO });
    entrar();
    expect(await leerFicha(cual)).toBeNull();
    expect([...sesion.escrituras(), ...base.backend!.escrituras()]).toEqual([]);
  });

  it("la fila de la propia corredora tampoco es un cliente", async () => {
    conCliente(1, { es_corredor: true });
    entrar();
    expect(await leerFicha(YO)).toBeNull();
  });

  it("lo de otro corredor no se cuela en la ficha de uno suyo", async () => {
    const laura = { nombre: "Laura Mora", email: "laura@ejemplo.com", propiedad_interes_id: id(5, 1) };
    conCliente(1, laura, [msj(5)]);
    conCliente(9, laura, [msj(5, { contenido: "Un secreto de otro" })], { corredor_id: OTRO });
    t.propiedades.push(suCasa(8, { corredor_id: OTRO, titulo: "Casa de otro" }));
    t.actividades.push(renglon(1, { corredor_id: OTRO, texto: "Nota de otro" }));
    t.citas.push(visita(8, { corredor_id: OTRO, propiedad_id: id(5, 8) }));
    const f = await ficha();
    expect(todo(f)).not.toMatch(/de otro/u);
    expect(f.repetido).toBeNull();
    expect(f.juego?.otros).toEqual([]);
    expect([...sesion.consultas].every((c) => c.filtros.some((x) => x === `corredor_id eq ${MIO}`))).toBe(true);
  });

  it("si la base no contesta no se ve como una ficha vacía", async () => {
    conCliente(1);
    entrar(["actividades"]);
    await expect(leerFicha(YO)).rejects.toThrow(/historia/u);
  });
});

describe("según la etapa", () => {
  it("nuevo: qué falta saber, y nada en juego que no se sepa", async () => {
    conCliente(1, { etapa: "nuevo", etapa_at: hace(DIA), created_at: hace(DIA), busca: { operacion: "venta", zonas: ["Escazú"] } });
    const f = await ficha();
    expect(f.falta.map((x) => x.dato)).toEqual(["presupuesto", "cuartos"]);
    expect(f.juego).toMatchObject({ casa: null, oferta: null, comision: null });
    expect(f.casas.sirven.map((c) => c.titulo)).toEqual(["Casa en Escazú"]);
    expect([f.cierre, f.perdida]).toEqual([null, null]);
  });

  it("negociando: lo que piden, lo que ofreció, lo que se gana, lo que ofreció antes y quién más la quiere", async () => {
    conCliente(1, { etapa: "negociando", propiedad_interes_id: id(5, 1), oferta_monto: 450_000, busca: { operacion: "venta" } });
    conCliente(2, { nombre: "Marco Arce", etapa: "negociando", propiedad_interes_id: id(5, 1), oferta_monto: 470_000 });
    t.actividades.push(
      renglon(1, { tipo: "oferta", texto: "Oferta de $450.000 por Casa en Escazú", created_at: hace(DIA * 5) }),
      renglon(2, { tipo: "oferta", texto: "Oferta de $430.000,00 por Casa en Escazú", created_at: hace(DIA * 8) }),
    );
    const f = await ficha();
    expect(f.juego).toMatchObject({
      alMes: false,
      segura: true,
      yaCerrada: false,
      casa: { pide: "$500.000" },
      oferta: { monto: "$450.000", contra: "10 % menos", cuando: "hace 5 días" },
      comision: { monto: "$22.500", regla: "5\u00a0% de lo que ofreció" },
      antes: [{ monto: "$430.000" }],
      otros: [{ nombre: "Marco Arce", detalle: "ofreció $470.000" }],
    });
    expect(f.pasos[0]).toMatchObject({ tipo: "oferta", texto: "Contéstale su oferta de $450.000" });
    expect(f.casas.suyas[0]).toMatchObject({ id: id(5, 1) });
  });

  it("negociando en colones por una casa en dólares: no se comparan ni se suman", async () => {
    conCliente(1, { etapa: "negociando", propiedad_interes_id: id(5, 1), oferta_monto: 200_000_000, oferta_moneda: "CRC", busca: { operacion: "venta" } });
    const f = await ficha();
    expect(f.juego).toMatchObject({ casa: { pide: "$500.000" }, oferta: { monto: "₡200.000.000", contra: null }, comision: { monto: "₡10.000.000" } });
    expect(todo(f)).not.toContain("CRC");
  });

  it("un alquiler se cuenta por mes y se gana un mes de renta", async () => {
    t.propiedades.push(suCasa(3, { titulo: "Apartamento en Lindora", operacion: "alquiler", precio: 2_800, tipo: "apartamento" }));
    conCliente(1, { propiedad_interes_id: id(5, 3), busca: { operacion: "alquiler" } });
    expect((await ficha()).juego).toMatchObject({ alMes: true, casa: { pide: "$2.800" }, comision: { monto: "$2.800", regla: "un mes de renta" } });
  });

  it("la casa ya se vendió: se avisa y no se promete la comisión", async () => {
    t.propiedades[0]!.estado = "vendida";
    conCliente(1, { propiedad_interes_id: id(5, 1), busca: { operacion: "venta" } });
    expect((await ficha()).juego).toMatchObject({ yaCerrada: true, casa: { aviso: "Ya se vendió" }, comision: null });
  });

  it("cerró: la cuenta, sin nada en juego ni casas que le sirvan; y si la casa sigue ofreciéndose, marcarla no cambia el cierre", async () => {
    const cierre = { cierre_propiedad_id: id(5, 1), cierre_precio: 480_000, cierre_comision: 24_000, cierre_moneda: "USD", cierre_at: hace(DIA * 5) };
    conCliente(1, { etapa: "cerrado", etapa_at: hace(DIA * 5), busca: { operacion: "venta", zonas: ["Escazú"] }, ...cierre });
    const f = await ficha();
    expect([f.juego, f.perdida, f.falta, f.interes]).toEqual([null, null, [], null]);
    expect(f.casas.sirven).toEqual([]);
    const cuenta = f.cierre!.cuenta!;
    expect(cuenta.filas.map((x) => textoFila(x, cuenta.moneda))).toEqual(expect.arrayContaining(["$500.000,00", "−\u00a0$20.000,00", "$480.000,00", "+\u00a0$24.000,00"]));
    const manda = f.cierre!.sigueEnOferta!;
    expect(manda).toMatchObject({ cliente: YO, casa: id(5, 1), casa_cerrada: "si" });
    // Marcarla vendida desde aquí manda el mismo cierre: el servidor lo tiene que ver igual, sin preguntar nada.
    const plan = planearCierre({
      escrito: { precio: manda.precio!, moneda: "USD", comision: manda.comision!, fecha: "" },
      cliente: t.contactos.find((c) => c.id === YO) as never,
      casa: t.propiedades[0] as never,
      operacionAntes: "venta",
      comisionPct: 5,
      ahora: AHORA,
      zona: "America/Costa_Rica",
    });
    expect(plan).toMatchObject({ ok: true, tipo: "igual", duda: null });
  });

  it("cerró sin el precio: lo dice en vez de poner ceros", async () => {
    conCliente(1, { etapa: "cerrado", etapa_at: hace(DIA * 5) });
    const f = await ficha();
    expect(f.cierre).toMatchObject({ casa: null, cuenta: null, sigueEnOferta: null, datos: [] });
    expect(todo(f)).not.toMatch(/\$0/u);
  });

  it("la tarjeta y sus casas dicen lo mismo: sin el precio, compró la que le interesaba; con el precio y sin casa, no se adivina cuál", async () => {
    const sinPrecio = { etapa: "cerrado", etapa_at: hace(DIA * 5), propiedad_interes_id: id(5, 1) };
    conCliente(1, sinPrecio);
    const una = await ficha();
    expect(una.cierre).toMatchObject({ casa: { titulo: "Casa en Escazú" }, cuenta: null });
    expect(una.casas.suyas).toMatchObject([{ id: id(5, 1), relacion: "cerro" }]);

    conCliente(2, { ...sinPrecio, cierre_precio: 480_000, cierre_moneda: "USD", cierre_at: hace(DIA * 5) });
    const otra = await ficha(id(2, 2));
    expect(otra.cierre!.casa).toBeNull();
    expect(otra.casas.suyas.filter((c) => c.relacion === "cerro")).toEqual([]);
  });

  it("se perdió: por qué, la casa que miraba, si volvió a escribir y las que entraron después y le sirven", async () => {
    t.propiedades.push(suCasa(4, { titulo: "Casa nueva en Escazú", precio: 480_000, created_at: hace(DIA) }), suCasa(5, { titulo: "Casa que no le gustó", precio: 480_000, created_at: hace(DIA) }));
    const busca = { operacion: "venta", zonas: ["Escazú"], presupuesto_max: 520_000, moneda: "USD" };
    conCliente(1, { etapa: "perdido", etapa_at: hace(DIA * 10), motivo_perdida: "Se fue del país", propiedad_interes_id: id(5, 1), busca }, [msj(60)]);
    t.alertas.push({ clave: clavePropuesta("no", MIO, YO, id(5, 5)), enviada_at: hace(60) });
    const f = await ficha();
    expect(f.perdida).toMatchObject({ motivo: "Se fue del país", casa: { titulo: "Casa en Escazú" }, volvio: "hace 1 h", nuevas: [{ titulo: "Casa nueva en Escazú", precio: "$480.000" }] });
    expect([f.juego, f.cierre]).toEqual([null, null]);
  });
});

describe("sus casas y sus visitas", () => {
  it("cada casa sale una sola vez, con lo que pasó con él, y las visitas dicen cómo salieron", async () => {
    conCliente(1, { propiedad_interes_id: id(5, 1), busca: { operacion: "venta", zonas: ["Escazú", "Jacó"] } });
    t.citas.push(visita(1, { inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z" }), visita(2, { propiedad_id: id(5, 2), inicio: hace(DIA * 2), fin: hace(DIA * 2 - 60) }));
    const f = await ficha();
    const ids = [...f.casas.suyas, ...f.casas.sirven, ...f.casas.no].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(f.casas.suyas.map((c) => c.id).sort()).toEqual([id(5, 1), id(5, 2)]);
    expect(f.visitas.vienen[0]).toMatchObject({ titulo: "Casa en Escazú", porConfirmar: true, cuando: "Mañana, 10:00\u00a0a.\u00a0m." });
    expect(f.visitas.pasadas[0]).toMatchObject({ titulo: "Casa en Jacó", falta: true });
    expect(f.porCancelar).toEqual(["jueves 24 de diciembre, 10:00 a. m."]);
  });

  it("mientras pasa la visita ya no se pide confirmarla ni anotar cómo salió", async () => {
    conCliente(1);
    t.citas.push(visita(1, { inicio: hace(20), fin: hace(-40) }));
    const f = await ficha();
    expect(f.pasos[0]).toMatchObject({ tipo: "visita", detalle: "Es ahora", tono: "verde", porConfirmar: false, ahora: true, anotar: null });
    expect(f.visitas.vienen[0]).toMatchObject({ porConfirmar: false, falta: false, estado: { texto: "Ahora" } });
    expect(f.porCancelar).toEqual([]);
  });

  it("una visita cancelada dice el día que iba a ser, aunque ese día no haya llegado", async () => {
    conCliente(1);
    t.citas.push(
      visita(1, { estado: "cancelada", inicio: "2026-12-31T21:15:00Z", fin: "2026-12-31T22:15:00Z" }),
      visita(2, { estado: "cancelada", inicio: hace(DIA), fin: hace(DIA - 60) }),
    );
    const { vienen, pasadas } = (await ficha()).visitas;
    expect(vienen).toEqual([]);
    expect(pasadas.map((v) => v.cuando)).toEqual(["El 31 dic, 3:15\u00a0p.\u00a0m.", "Ayer"]);
    expect(pasadas[0]).toMatchObject({ porConfirmar: false, falta: false, estado: { texto: "Cancelada" } });
  });
});

describe("para mandarle una casa", () => {
  const pedir = (cual: string) => GET(new Request("http://localhost/panel/clientes/x/para-mandar"), { params: Promise.resolve({ id: cual }) });

  it("trae las suyas y si WhatsApp deja escribirle, sin guardarse en ninguna parte ni escribir nada", async () => {
    conCliente(1, { busca: { operacion: "venta" } }, [msj(60)]);
    entrar();
    const r = await pedir(YO);
    const d = await r.json();
    expect(d.ventana.abierta).toBe(true);
    expect(d.casas.length).toBe(2);
    expect(r.headers.get("cache-control")).toMatch(/no-store/u);
    expect([...sesion.escrituras(), ...base.backend!.escrituras()]).toEqual([]);
  });

  it.each([
    ["de otro corredor", id(2, 9)],
    ["con un código que no es", "1 or 1=1"],
  ])("un cliente %s: 404, sin decir nada de él", async (_, cual) => {
    conCliente(9, { nombre: "Laura Ajena" }, [msj(5)], { corredor_id: OTRO });
    entrar();
    const r = await pedir(cual);
    expect(r.status).toBe(404);
    expect(await r.text()).not.toMatch(/Ajena/u);
    expect([...sesion.escrituras(), ...base.backend!.escrituras()]).toEqual([]);
  });
});
