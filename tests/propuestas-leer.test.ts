import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planearOferta } from "@/lib/crm/oferta";
import { clavePropuesta } from "@/lib/crm/propuestas";
import { casasConClientes, casasParaMandar, propuestasDe } from "@/lib/panel/propuestas";
import { baseFalsa } from "./base-falsa";
import { AHORA, MIO, OTRO, casa, conChat, corredor, hace, id, msj, renglon, tablas, visita, type Tablas } from "./filas-chat";

// Qué casas se le proponen a cada cliente y cuáles se le pueden mandar desde su chat, leídas de la base como la sesión y el backend.

vi.mock("server-only", () => ({}));

const DIA = 24 * 60;
const FOTOS = [2, 1, 3, 4, 5].map((orden) => ({ url: `https://fotos.ejemplo/${orden}.jpg`, orden, mejorada_url: "https://fotos.ejemplo/mejorada.jpg" }));
const BUSCA = { operacion: "venta", zonas: ["Escazú"] };

let t: Tablas;
let caidas: string[];
let registro: ReturnType<typeof vi.spyOn>;

const sesion = () => baseFalsa(t, { sesion: MIO, errorEn: caidas }).supabase;
const backend = () => baseFalsa(t, { errorEn: caidas }).supabase;
const pares = async () => (await propuestasDe(sesion(), backend(), MIO, AHORA)).map((p) => `${p.cliente.nombre} → ${p.casa.titulo}`);
const marcar = (marca: "enviada" | "no", cliente: number, laCasa: number, cuando = hace(60), de = MIO) => t.alertas.push({ clave: clavePropuesta(marca, de, id(2, cliente), id(5, laCasa)), enviada_at: cuando });
const cliente = (n: number) => t.contactos.find((c) => c.id === id(2, n))!;
/** Su oferta por esa casa queda en la Historia como la anota la ficha del cliente. */
const oferto = (n: number, titulo: string) => {
  const plan = planearOferta({
    cliente: { etapa: "visita", busca: null, oferta_monto: null, oferta_moneda: null, propiedad_interes_id: null },
    casa: { id: "la-casa", codigo: "CASA-1", titulo, precio: 300000, moneda: "USD", operacion: "venta", estado: "activa" },
    oferta: { monto: "280000", moneda: "USD" },
    ahora: AHORA.toISOString(),
  });
  if (!plan.ok) throw new Error(plan.motivo);
  t.actividades.push(...plan.historia.map((h) => renglon(t.actividades.length + 1, { contacto_id: id(2, n), ...h })));
};

beforeEach(() => {
  registro = vi.spyOn(console, "error").mockImplementation(() => {});
  t = tablas();
  caidas = [];
  t.propiedades.push(casa(1, { titulo: "Casa nueva", created_at: hace(2 * DIA), fotos: FOTOS }));
  conChat(t, 1, [msj(30)], { cliente: { nombre: "Laura", busca: BUSCA } });
});
afterEach(() => registro.mockRestore());

describe("a quién se le propone cada casa nueva", () => {
  it("a quien le calza, con la portada original, por qué y si se le puede escribir", async () => {
    const [p, ...resto] = await propuestasDe(sesion(), backend(), MIO, AHORA);
    expect(resto).toEqual([]);
    expect(p).toMatchObject({
      casa: { id: id(5, 1), foto: "https://fotos.ejemplo/1.jpg" },
      cliente: { id: id(2, 1), ultimo_mensaje_cliente_at: hace(30) },
      porque: ["Busca en Escazú"],
      ventana: { abierta: true, razon: null },
    });
  });

  it("no a quien ya la visitó, la tiene agendada, la canceló, es su casa de interés o escribió por su anuncio", async () => {
    conChat(t, 2, [], { cliente: { nombre: "Ya la visitó", busca: BUSCA } });
    conChat(t, 3, [], { cliente: { nombre: "La tiene agendada", busca: BUSCA } });
    conChat(t, 4, [], { cliente: { nombre: "Canceló", busca: BUSCA } });
    conChat(t, 5, [], { cliente: { nombre: "Ofertó por ella", busca: BUSCA, propiedad_interes_id: id(5, 1), oferta_monto: 280000, oferta_moneda: "USD" } });
    conChat(t, 6, [], { cliente: { nombre: "Vino por el anuncio", busca: BUSCA, anuncio_id: id(8, 1) } });
    conChat(t, 7, [], { cliente: { nombre: "Visitó otra", busca: BUSCA } });
    t.anuncios_e24.push({ id: id(8, 1), corredor_id: MIO, propiedad_id: id(5, 1) });
    for (const [n, x] of [[2, { estado: "realizada" }], [3, {}], [4, { estado: "cancelada" }], [7, { propiedad_id: id(5, 99) }]] as const) t.citas.push(visita(n, { contacto_id: id(2, n), ...x }));
    expect(await pares()).toEqual(["Laura → Casa nueva", "Visitó otra → Casa nueva"]);
  });

  it("tampoco a quien ofertó por ella y después se interesó en otra; lo que ofreció por otra casa no la esconde", async () => {
    conChat(t, 2, [], { cliente: { nombre: "Ofertó por ella", busca: BUSCA, propiedad_interes_id: id(5, 99) } });
    conChat(t, 3, [], { cliente: { nombre: "Ofertó por otra", busca: BUSCA, propiedad_interes_id: id(5, 99) } });
    oferto(2, "Casa nueva");
    oferto(3, "Casa nueva de dos plantas");
    // Una nota que la nombra no es una oferta.
    t.actividades.push(renglon(90, { contacto_id: id(2, 1), tipo: "nota", texto: "Preguntó por Casa nueva" }));
    expect(await pares()).toEqual(["Laura → Casa nueva", "Ofertó por otra → Casa nueva"]);
  });

  it("no vuelve la que ya se le mandó o se descartó, aunque hayan pasado días; lo de otro corredor no esconde nada", async () => {
    marcar("enviada", 1, 1, hace(10 * DIA), OTRO);
    expect(await pares()).toHaveLength(1);
    marcar("no", 1, 1, hace(10 * DIA));
    expect(await pares()).toEqual([]);
  });

  it("con más de mil marcas no se le olvida ninguna", async () => {
    for (let n = 0; n < 1500; n++) marcar("no", 1000 + n, 2);
    marcar("enviada", 1, 1);
    expect(await pares()).toEqual([]);
  });

  it("si el chat está archivado, cuenta cuándo escribió por última vez", async () => {
    t.conversaciones[0]!.estado = "cerrada";
    expect((await propuestasDe(sesion(), backend(), MIO, AHORA))[0]!.ventana).toEqual({ abierta: true, razon: null });
    t.conversaciones[0]!.ultimo_mensaje_cliente_at = hace(26 * 60);
    expect((await propuestasDe(sesion(), backend(), MIO, AHORA))[0]!.ventana.razon).toContain("hace más de un día");
  });

  it("nada de otro corredor, ni casas viejas o pausadas", async () => {
    t.propiedades.push(casa(2, { corredor_id: OTRO, created_at: hace(DIA) }), casa(3, { created_at: hace(20 * DIA) }), casa(4, { created_at: hace(DIA), estado: "inactiva" }));
    conChat(t, 9, [], { chat: { corredor_id: OTRO }, cliente: { nombre: "Ajeno", busca: BUSCA } });
    expect(await pares()).toEqual(["Laura → Casa nueva"]);
  });

  it.each(["propiedades", "contactos", "alertas"])("si la base no contesta por %s, no propone nada, la pantalla sigue y queda en el registro sin datos de nadie", async (tabla) => {
    caidas.push(tabla);
    expect(await pares()).toEqual([]);
    expect(registro).toHaveBeenCalledOnce();
    expect(String(registro.mock.calls[0]![0])).toContain("error_propuestas");
    expect(String(registro.mock.calls[0]![0])).not.toContain("Laura");
  });
});

describe("casasConClientes (Revisar)", () => {
  it("cada casa una vez con todos los que la quieren, sin tope", async () => {
    for (let n = 2; n <= 30; n++) conChat(t, n, [], { cliente: { busca: BUSCA } });
    t.propiedades.push(casa(2, { titulo: "Casa de hoy", created_at: hace(60) }));
    const r = await casasConClientes(sesion(), backend(), MIO, AHORA);
    expect(r.map((g) => [g.casa.titulo, g.clientes.length])).toEqual([
      ["Casa de hoy", 30],
      ["Casa nueva", 30],
    ]);
  });
});

describe("casasParaMandar (desde el chat o la ficha)", () => {
  const paraLaura = () => casasParaMandar(sesion(), backend(), corredor(), id(2, 1), AHORA);

  it("todas las activas, también las que llevan meses, con el mensaje listo y cuántas fotos van", async () => {
    t.propiedades.push(casa(2, { titulo: "En Jacó", zona: "Jacó", canton: "Garabito" }), casa(3, { titulo: "Vendida", estado: "vendida" }), casa(4, { titulo: "Ajena", corredor_id: OTRO }));
    const r = await paraLaura();
    expect(r.map((x) => [x.casa.titulo, x.leSirve, x.fotos, x.ya])).toEqual([
      ["Casa nueva", true, 4, null],
      ["En Jacó", false, 0, null],
    ]);
    expect(r[0]!.mensaje).toContain("Casa nueva");
    expect(r[0]!.mensaje).toMatch(/^Hola Laura, acaba de entrar una casa/);
  });

  it("dice lo que ya pasó con cada una", async () => {
    for (const n of [2, 3, 4, 5, 6]) t.propiedades.push(casa(n, { titulo: `Casa ${n}` }));
    cliente(1).propiedad_interes_id = id(5, 2);
    t.citas.push(visita(1, { propiedad_id: id(5, 3) }));
    marcar("enviada", 1, 4);
    marcar("no", 1, 5);
    marcar("enviada", 7, 1);
    oferto(1, "Casa 6");
    expect(Object.fromEntries((await paraLaura()).map((x) => [x.casa.titulo, x.ya]))).toEqual({ "Casa nueva": null, "Casa 2": "interes", "Casa 3": "visita", "Casa 4": "propuesta", "Casa 5": "no", "Casa 6": "interes" });
  });

  it("también a un cliente que ya cerró o que nunca dijo qué busca", async () => {
    Object.assign(cliente(1), { etapa: "cerrado", busca: {} });
    expect((await paraLaura()).map((x) => [x.casa.titulo, x.leSirve])).toEqual([["Casa nueva", false]]);
  });

  it("de un cliente ajeno, que no existe o con un código raro no devuelve nada", async () => {
    conChat(t, 9, [], { chat: { corredor_id: OTRO }, cliente: { busca: BUSCA } });
    for (const n of [id(2, 9), id(2, 77), "x"]) expect(await casasParaMandar(sesion(), backend(), corredor(), n, AHORA)).toEqual([]);
  });

  it("si no se puede leer lo que ya se le mandó, las casas salen igual", async () => {
    caidas.push("alertas");
    expect((await paraLaura()).map((x) => x.ya)).toEqual([null]);
    expect(registro).toHaveBeenCalledOnce();
  });
});
