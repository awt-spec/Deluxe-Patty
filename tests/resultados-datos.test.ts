import { describe, expect, it } from "vitest";
import { rangoDe, type Periodo } from "@/lib/panel/periodos";
import { asistenteDe, resultadosDe } from "@/lib/panel/resultados-datos";
import type { Tipo } from "@/lib/crm/resultados";
import { baseFalsa } from "./base-falsa";
import { AHORA, base, cliente, CLIENTES, contacto, corredor, tablas, tablasConAjeno, YO, ZONA, type Fila } from "./resultados-ejemplo";

// Lo que lee "Resultados": solo lo de su corredor, completo (más de 1.000 filas también) y con los mismos números que las reglas.

const mensaje = (id: string, conversacion_id: string, created_at: string, x: Fila = {}): Fila => ({ id, corredor_id: YO, conversacion_id, direccion: "entrante", autor: "cliente", tipo: "texto", created_at, contenido: "Hola", estado_borrador: null, estado_entrega: null, ...x });
const chat = (contacto_id: string, x: Fila = {}): Fila => ({ id: `chat-${contacto_id}`, corredor_id: YO, contacto_id, estado: "abierta", control: "asistente", ultimo_mensaje_cliente_at: null, ...x });
const suya = (id: string, conversacion_id: string, created_at: string, estado_borrador: string | null = "aprobado", x: Fila = {}) => mensaje(id, conversacion_id, created_at, { direccion: "saliente", autor: "asistente", estado_borrador, ...x });

const leer = (t: Record<string, Fila[]>, periodo: Periodo = "anio", tipo: Tipo = "todos") => {
  const { supabase, consultas } = baseFalsa(t);
  return { consultas, datos: resultadosDe(supabase, corredor, { periodo, tipo, ahora: AHORA }) };
};

describe("los datos de Resultados", () => {
  it("da lo mismo que las reglas y cada consulta va con su corredor", async () => {
    const { datos, consultas } = leer(tablas());
    const d = await datos;
    const esperado = base("anio").r;
    expect(d.base.r.ganado).toEqual(esperado.ganado);
    expect(d.base.r.pasos.map((p) => p.n)).toEqual(esperado.pasos.map((p) => p.n));
    expect(d.anuncios.map((a) => a.nombre)).toEqual(["Casa alquilada", "Casa grande con vista", "Sin saber por cuál anuncio"]);
    expect(d.listas.map((l) => l.clave)).toEqual(expect.arrayContaining(["cierres", "terminaron", "origen-anuncio", "anuncios", "anuncio-a1"]));
    expect(d.base.primero).toBe("2026-07-07T18:00:00Z");
    expect(consultas.filter((c) => !c.filtros.includes(`corredor_id eq ${YO}`))).toEqual([]);
  });

  it("nada de otro corredor entra en las cuentas", async () => {
    const [solo, conAjeno] = await Promise.all([leer(tablas()).datos, leer(tablasConAjeno()).datos]);
    expect(conAjeno.base.r).toEqual(solo.base.r);
    expect(conAjeno.listas).toEqual(solo.listas);
  });

  it("con más de mil clientes no se pierde ningún cierre", async () => {
    const muchos = Array.from({ length: 1_230 }, (_, i) => contacto(cliente(`c${String(i).padStart(4, "0")}`, { etapa: "cerrado", cierre_at: "2026-12-10T18:00:00Z", cierre_precio: 100_000, cierre_comision: 100 })));
    const d = await leer(tablas({ contactos: muchos, citas: [], actividades: [] }), "mes").datos;
    expect(d.base.r.cierres.filas).toHaveLength(1_230);
    expect(d.base.r.ganado.montos.USD).toBe(123_000);
  });

  it("separa a los que llegaron por el sitio web, sin quitárselos a Encuentra24", async () => {
    const pidio = (contacto_id: string) => ({ id: `s-${contacto_id}`, corredor_id: YO, contacto_id, tipo: "otro", texto: "Pidió la visita desde el sitio web. Comentario: ¿hay parqueo?", created_at: "2026-12-01T18:00:00Z" });
    const t = tablas();
    t.actividades!.push(pidio("Marco"), pidio("Valeria"));
    t.conversaciones = [chat("Nadia"), chat("Andrea")];
    t.mensajes = [
      mensaje("m1", "chat-Nadia", "2026-12-03T18:00:00Z", { contenido: "Hola, me interesa la propiedad DP-000001 (Casa) que vi en su sitio web." }),
      // Lo que escribe el corredor no cuenta.
      mensaje("m2", "chat-Andrea", "2026-12-03T18:00:00Z", { direccion: "saliente", autor: "corredor", contenido: "La que vi en su sitio web es otra." }),
    ];
    const { datos } = leer(t);
    const d = await datos;
    expect(d.listas.find((l) => l.clave === "origen-sitio")).toMatchObject({ titulo: "Tu sitio web", total: 2 });
    expect(d.listas.find((l) => l.clave === "origen-sitio")!.renglones.map((x) => x.titulo).sort()).toEqual(["Marco", "Nadia"]);
    expect(d.listas.find((l) => l.clave === "origen-anuncio")!.renglones.map((x) => x.titulo)).toContain("Valeria");
  });

  it("si la base no contesta se nota: nunca sale una pantalla en cero", async () => {
    for (const tabla of ["contactos", "actividades", "anuncios_e24", "citas"]) {
      const { supabase } = baseFalsa(tablas(), { errorEn: [tabla] });
      await expect(resultadosDe(supabase, corredor, { periodo: "mes", tipo: "todos", ahora: AHORA }), tabla).rejects.toThrow("tardó demasiado");
    }
  });
});

describe("lo que hizo la asistente", () => {
  const t = () =>
    tablas({
      contactos: [...CLIENTES.map((c) => contacto(c)), contacto(cliente("Patricia"), { es_corredor: true })],
      conversaciones: [chat("Valeria"), chat("Robert"), chat("Nadia"), chat("Patricia")],
      mensajes: [
        mensaje("v1", "chat-Valeria", "2026-12-05T18:00:00Z"),
        suya("v2", "chat-Valeria", "2026-12-05T18:13:00Z"),
        mensaje("r1", "chat-Robert", "2026-10-01T18:00:00Z"),
        mensaje("r2", "chat-Robert", "2026-12-01T18:00:00Z"),
        suya("r3", "chat-Robert", "2026-12-01T18:10:00Z", "corregido"),
        mensaje("n1", "chat-Nadia", "2026-12-20T18:00:00Z"), // domingo, sin respuesta
        // El chat del propio corredor: ahí la asistente le habla a él.
        mensaje("p1", "chat-Patricia", "2026-12-06T18:00:00Z"),
        suya("p2", "chat-Patricia", "2026-12-06T18:01:00Z", null),
        { ...suya("x1", "chat-Valeria", "2026-12-06T18:01:00Z"), corredor_id: "otro" },
      ],
    });
  const pedir = async (periodo: Periodo, tipo: Tipo = "todos", filas = t()) => {
    const { supabase, consultas } = baseFalsa(filas);
    const d = await resultadosDe(supabase, corredor, { periodo, tipo, ahora: AHORA });
    consultas.length = 0;
    return { consultas, d: await asistenteDe(supabase, corredor, { ...d.base, rango: d.base.r.rango }) };
  };

  it("cuenta solo los chats de clientes, y a cada uno desde la primera vez que escribió", async () => {
    const { d, consultas } = await pedir("mes");
    expect(d.cuentas).toMatchObject({ enviados: 2, recibidos: 3, sinCambios: 1, corregidas: 1, solas: 0, fuera: { veces: 1, contestadas: 0 } });
    // Robert escribió por primera vez en octubre: en diciembre no es nuevo.
    expect(d.cuentas.primera).toMatchObject({ nuevos: 2, contestados: 1, enUnaHora: 1, sinRespuesta: ["Nadia"] });
    expect(consultas.filter((c) => !c.filtros.includes(`corredor_id eq ${YO}`))).toEqual([]);
  });

  it("no cuenta como «no enviada» la respuesta que se retiró sola porque el cliente volvió a escribir", async () => {
    const filas = t();
    filas.mensajes!.push(suya("e1", "chat-Robert", "2026-12-01T18:20:00Z", "descartado", { wa_message_id: null }), suya("e2", "chat-Robert", "2026-12-01T18:30:00Z", "descartado", { wa_message_id: "retirada:e2" }));
    expect((await pedir("mes", "todos", filas)).d.cuentas).toMatchObject({ enviados: 2, recibidos: 3, sinCambios: 1, corregidas: 1, descartadas: 1 });
  });

  it("sigue el filtro de ventas o alquileres", async () => {
    // Valeria alquiló: es la única de alquileres con chat.
    expect((await pedir("mes", "alquileres")).d.cuentas).toMatchObject({ enviados: 1, recibidos: 1 });
    expect((await pedir("mes", "ventas")).d.cuentas).toMatchObject({ enviados: 1, recibidos: 2 });
  });

  it("un periodo largo mira solo el último año y lo dice", async () => {
    const { d } = await pedir("todo");
    expect(d.recortado).toBe(true);
    expect(d.tramo.hasta).toEqual(AHORA);
    expect((d.tramo.hasta.getTime() - d.tramo.desde.getTime()) / 86_400_000).toBe(366);
    expect(d.cuentas.recibidos).toBe(4);
    expect((await pedir("anio")).d.recortado).toBe(false);
  });

  it("un mes con más de mil mensajes se lee entero", async () => {
    const muchos = t();
    muchos.mensajes!.push(...Array.from({ length: 2_300 }, (_, i) => mensaje(`z${i}`, "chat-Robert", new Date(Date.parse("2026-12-02T15:00:00Z") + i * 60_000).toISOString())));
    expect((await pedir("mes", "todos", muchos)).d.cuentas.recibidos).toBe(2_303);
  });

  it("para un mes que ya pasó busca la respuesta unos días más allá", async () => {
    const filas = t();
    filas.mensajes = [mensaje("a", "chat-Nadia", "2026-12-01T05:00:00Z"), suya("b", "chat-Nadia", "2026-12-02T15:00:00Z")];
    const { d } = await pedir("mes_pasado", "todos", filas);
    expect(d.tramo.hasta).toEqual(rangoDe("mes_pasado", AHORA, ZONA).hasta);
    expect(d.cuentas.primera).toMatchObject({ nuevos: 1, contestados: 1, sinRespuesta: [] });
  });

  it("a quien le contestaron semanas después no lo da por callado", async () => {
    const filas = t();
    filas.mensajes = [
      mensaje("a", "chat-Nadia", "2026-11-03T15:00:00Z"),
      suya("b", "chat-Nadia", "2026-12-15T15:00:00Z"),
      mensaje("c", "chat-Valeria", "2026-11-04T15:00:00Z"),
      // Una respuesta que nunca salió no es una respuesta.
      suya("d", "chat-Valeria", "2026-12-15T15:00:00Z", "descartado"),
    ];
    const { d, consultas } = await pedir("mes_pasado", "todos", filas);
    expect(d.cuentas.primera).toMatchObject({ nuevos: 2, contestados: 1, sinRespuesta: ["Valeria"] });
    // Lo que se mandó después del periodo no se le suma al periodo.
    expect(d.cuentas).toMatchObject({ enviados: 0, recibidos: 2 });
    expect(consultas.filter((c) => !c.filtros.includes(`corredor_id eq ${YO}`))).toEqual([]);
  });
});
