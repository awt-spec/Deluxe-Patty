import { describe, expect, it } from "vitest";
import { pendientesDe, porRevisar } from "../lib/panel/pendientes";
import { baseFalsa } from "./base-falsa";
import { AHORA, casa, conChat, corredor, deElla, dePatty, hace, id, MIO, msj, OTRO, propuesta, tablas, visita, type Tablas } from "./filas-chat";

const cola = (t: Tablas) => pendientesDe(baseFalsa(t, { sesion: MIO }).supabase, MIO, AHORA);
const revisar = (t: Tablas, chat?: string) => porRevisar(baseFalsa(t, { sesion: MIO }).supabase, corredor(), { chat, ahora: AHORA });
const agenda = { tipo: "crear_cita" as const, inicio: "2026-12-24T16:00:00Z", fin: "2026-12-24T17:00:00Z", propiedad_id: null, reemplaza_cita_id: null };
const escalada = { chat: { estado: "escalada" } };

describe("la cola de lo que espera a la corredora", () => {
  it("una por cliente: con varias respuestas sin mandar, la última; si pidió hablar, una sola y con esa respuesta a mano", async () => {
    const t = tablas();
    conChat(t, 1, [msj(30), propuesta(29, { contenido: "Vieja" }), msj(10, { contenido: "¿Y el jueves?" }), propuesta(9, { contenido: "Nueva" })]);
    conChat(t, 2, [msj(20, { contenido: "Quiero hablar con Patricia" }), propuesta(19, { contenido: "Ya le aviso" })], escalada);
    const p = await cola(t);
    expect(p).toHaveLength(2);
    expect(p.find((x) => x.conversacionId === id(3, 1))).toMatchObject({ tipo: "respuesta", propuesta: "Nueva", dijo: "¿Y el jueves?", abierta: true });
    expect(p.find((x) => x.conversacionId === id(3, 2))).toMatchObject({ tipo: "hablar", dijo: "Quiero hablar con Patricia" });
  });

  it("orden: quiere hablar y hay plata en juego, quiere hablar, toca una visita, las demás; en cada grupo quien lleva más esperando", async () => {
    const t = tablas();
    conChat(t, 1, [msj(500), propuesta(499)]);
    conChat(t, 2, [msj(900), propuesta(899)]);
    conChat(t, 3, [msj(5), propuesta(4, { accion: agenda })]);
    conChat(t, 4, [msj(60)], escalada);
    conChat(t, 5, [msj(3)], { ...escalada, cliente: { etapa: "negociando" } });
    conChat(t, 6, [deElla(300), msj(80), msj(2)], { ...escalada, cliente: { oferta_monto: "172000000", oferta_moneda: "CRC" } });
    // Una oferta de quien ya compró, o ya se fue, no es plata en juego.
    conChat(t, 7, [msj(70)], { ...escalada, cliente: { etapa: "perdido", oferta_monto: 100 } });
    const p = await cola(t);
    expect(p.map((x) => x.conversacionId)).toEqual([6, 5, 7, 4, 3, 2, 1].map((n) => id(3, n)));
    // Desde el primer mensaje sin contestar, no desde el último.
    expect(p[0]!.desde).toBe(hace(80));
  });

  it("lo que dijo sale de cada chat aunque otro tenga mucho movimiento, y los archivos con su nombre", async () => {
    const t = tablas();
    conChat(t, 1, [...Array.from({ length: 260 }, (_, i) => msj(i + 2)), propuesta(1)]);
    conChat(t, 2, [msj(5000, { tipo: "audio", contenido: "Nota de voz: ¿a qué hora?" })], escalada);
    expect((await cola(t)).find((x) => x.conversacionId === id(3, 2))!.dijo).toBe("Nota de voz: ¿a qué hora?");
  });

  it("no entran los archivados, el chat de ella con Patty ni los de otro corredor", async () => {
    const t = tablas();
    conChat(t, 1, [msj(9), propuesta(8)], { chat: { estado: "cerrada" } });
    conChat(t, 2, [msj(9), propuesta(8)], { cliente: { es_corredor: true } });
    conChat(t, 3, [msj(9)], { cliente: { es_corredor: true }, ...escalada });
    conChat(t, 4, [msj(9), propuesta(8)], { chat: { corredor_id: OTRO, estado: "escalada" } });
    expect(await cola(t)).toEqual([]);
    const { supabase, consultas } = baseFalsa(t);
    expect(await pendientesDe(supabase, MIO, AHORA)).toEqual([]);
    expect(consultas.every((c) => c.filtros.includes(`corredor_id eq ${MIO}`))).toBe(true);
  });

  it("si la base no contesta, lo dice: antes salía «Todo al día» con gente esperando", async () => {
    const t = tablas();
    conChat(t, 1, [msj(9), propuesta(8)]);
    for (const errorEn of [["mensajes"], ["conversaciones"]]) {
      await expect(pendientesDe(baseFalsa(t, { errorEn }).supabase, MIO, AHORA)).rejects.toMatchObject({ name: "ErrorDatos", codigo: "57014" });
    }
  });
});

describe("las tarjetas de Revisar", () => {
  const datos = () => {
    const t = tablas();
    t.propiedades.push(casa(1, { titulo: "Villa blanca" }));
    t.citas.push(visita(1, { contacto_id: id(2, 2) }));
    conChat(t, 1, [...Array.from({ length: 9 }, (_, i) => (i % 2 ? dePatty : msj)(100 - i)), msj(10, { contenido: "El jueves me sirve" }), propuesta(9, { contenido: "Le agendo el jueves", accion: { ...agenda, propiedad_id: id(5, 1) } })], {
      cliente: { nombre: "Laura Méndez", busca: { zonas: ["Escazú"] }, notas: "Tiene perro", propiedad_interes_id: id(5, 1) },
    });
    conChat(t, 2, [msj(30)], { ...escalada, cliente: { nombre: "Marco Arce", etapa: "negociando", oferta_monto: 665000, oferta_moneda: "USD" } });
    conChat(t, 3, [msj(40), deElla(35)], { cliente: { nombre: "Ana Solís" } });
    return t;
  };

  it("traen con qué decidir sin abrir el chat", async () => {
    const { tarjetas, elegida, yaNoEspera } = await revisar(datos());
    expect(tarjetas.map((x) => [x.cliente.nombre, x.tipo])).toEqual([["Marco Arce", "hablar"], ["Laura Méndez", "respuesta"]]);
    expect(elegida).toBe(id(3, 2));
    expect(yaNoEspera).toBeNull();
    const laura = tarjetas[1]!;
    expect(laura.mensajes).toHaveLength(6);
    expect(laura.mensajes.at(-1)!.cuerpo).toEqual({ tipo: "texto", texto: "El jueves me sirve" });
    expect(laura).toMatchObject({
      // Ya llevaba un mensaje sin respuesta antes del último.
      desde: hace(92),
      sinContestar: { cuantos: 2, desde: hace(92) },
      propuesta: { texto: "Le agendo el jueves", pasa: "También agenda su visita a Villa blanca el jueves 24 de diciembre, 10:00 a. m." },
      cliente: { etapa: "interesado", notas: "Tiene perro", busca: { zonas: ["Escazú"] } },
      casa: { titulo: "Villa blanca" },
    });
    expect(tarjetas[0]).toMatchObject({ oferta: { monto: 665000, moneda: "USD" }, proximaVisita: { casa: "Villa blanca" } });
  });

  it("se abre en la persona que se tocó, sin cambiar el orden de la cola", async () => {
    const { tarjetas, elegida } = await revisar(datos(), id(3, 1));
    expect(elegida).toBe(id(3, 1));
    expect(tarjetas.map((x) => x.id)).toEqual([id(3, 2), id(3, 1)]);
  });

  it("si esa persona ya no espera nada, lo dice y sigue con la primera; si no es suya o no existe, sigue sin más", async () => {
    const r = await revisar(datos(), id(3, 3));
    expect(r.yaNoEspera).toEqual({ id: id(3, 3), nombre: "Ana Solís", telefono: "+50688000003" });
    expect(r.elegida).toBe(id(3, 2));
    const t = datos();
    conChat(t, 8, [msj(1)], { chat: { corredor_id: OTRO } });
    for (const chat of [id(3, 8), id(3, 9), "x"]) expect(await revisar(t, chat)).toMatchObject({ yaNoEspera: null, elegida: id(3, 2) });
  });

  it("sin nada que revisar no hay a quién abrir", async () => {
    expect(await revisar(tablas())).toEqual({ tarjetas: [], total: 0, elegida: null, yaNoEspera: null });
  });
});
