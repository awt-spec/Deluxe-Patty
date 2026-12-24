import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Cerebro } from "@/lib/asistente/cerebro";
import type { Corredor } from "@/lib/datos/tipos";
import { todas } from "@/lib/datos/todas";
import { comoSuena, cuentasCerebro, datosActividad, datosMapa, datosProbarla, datosResumen, datosSaber, leerCorrecciones } from "@/lib/panel/cerebro-datos";
import { CORRECCIONES_EN_USO, MAX_AL_CONTESTAR } from "@/lib/panel/cerebro-saber";
import { ESTADO_INICIAL, simularTurno } from "@/lib/simulador/simulador";
import { baseFalsa } from "./base-falsa";
import { corredorBase, repoEnMemoria } from "./dobles";
import { AHORA, conChat, corredor as corredorConChats, dePatty, MIO, msj, propuesta, tablas } from "./filas-chat";

// Lo que lee el Cerebro de IA: siempre lo del corredor de la sesión, y si algo no se puede leer se dice (no sale en cero).

const corredor = { id: "corredor-1", zona_horaria: "America/Costa_Rica", tono: "Cercana", reglas_escalamiento: ["ofertas"], respuesta_automatica: false } as unknown as Corredor;
const ahora = new Date("2026-12-23T18:00:00Z");

/** Supabase de mentira que anota qué tabla se lee y con qué filtros; `falla`: la tabla que no se puede leer. */
function espia(falla?: string) {
  const pedidos: { tabla: string; filtros: Record<string, unknown> }[] = [];
  const db = {
    from(tabla: string) {
      const pedido = { tabla, filtros: {} as Record<string, unknown> };
      pedidos.push(pedido);
      const resultado = () => (tabla === falla ? { data: null, count: null, error: { code: "XX000", message: "no se pudo" } } : { data: [], count: 0, error: null });
      const cadena: unknown = new Proxy(() => {}, {
        get(_, metodo) {
          if (metodo === "then") return (listo: (r: unknown) => unknown) => Promise.resolve(resultado()).then(listo);
          return (...args: unknown[]) => {
            if (metodo === "eq") pedido.filtros[String(args[0])] = args[1];
            if (metodo === "maybeSingle" || metodo === "single") return Promise.resolve({ ...resultado(), data: null });
            return cadena;
          };
        },
      });
      return cadena;
    },
  };
  return { db: db as unknown as SupabaseClient, pedidos };
}

const lecturas: [string, (db: SupabaseClient) => Promise<unknown>][] = [
  ["la cabecera", (db) => cuentasCerebro(db, corredor.id)],
  ["el Resumen", (db) => datosResumen(db, corredor, "7", ahora)],
  ["lo que hizo", (db) => datosActividad(db, corredor, "30", ahora)],
  ["Enseñarle", (db) => datosSaber(db, corredor.id)],
  ["el mapa", (db) => datosMapa(db, corredor.id)],
  ["las correcciones", (db) => leerCorrecciones(db, corredor.id)],
  ["cómo suena", (db) => comoSuena(db, corredor.id, ahora)],
  ["Probarla", (db) => datosProbarla(db, corredor.id, ahora)],
];

describe("Lo que lee el Cerebro", () => {
  it.each(lecturas)("%s: cada consulta lleva el corredor de la sesión", async (_, leer) => {
    const { db, pedidos } = espia();
    await leer(db);
    expect(pedidos.length).toBeGreaterThan(0);
    for (const p of pedidos) expect(p.filtros, p.tabla).toMatchObject({ corredor_id: corredor.id });
  });

  it.each(lecturas)("%s: si no se puede leer, falla en vez de salir en cero", async (_, leer) => {
    const { db, pedidos } = espia();
    await leer(db);
    for (const tabla of new Set(pedidos.map((p) => p.tabla))) await expect(leer(espia(tabla).db), tabla).rejects.toThrow();
  });

  it("lee de mil en mil hasta que se acaban", async () => {
    const guardadas = Array.from({ length: 2300 }, (_, i) => ({ i }));
    const pedir = vi.fn(async (desde: number, hasta: number) => ({ data: guardadas.slice(desde, hasta + 1), error: null }));
    expect(await todas("prueba", pedir)).toEqual(guardadas);
    expect(pedir).toHaveBeenCalledTimes(3);
  });
});

it("una respuesta que se retiró sola porque el cliente volvió a escribir no es una que no quiso mandar: ni en la cifra ni en su lista", async () => {
  const t = tablas();
  const noMandada = (min: number, x = {}) => propuesta(min, { estado_borrador: "descartado", ...x });
  conChat(t, 1, [msj(95), noMandada(90, { contenido: "La que no quiso mandar" }), msj(85), noMandada(80, { wa_message_id: "retirada:m1" }), msj(75), dePatty(60, { estado_borrador: "aprobado" })]);
  const { supabase } = baseFalsa(t, { sesion: MIO });
  const { actual, ultimos } = await datosResumen(supabase, corredorConChats(), "7", AHORA);
  const { hechos } = await datosActividad(supabase, corredorConChats(), "7", AHORA);
  expect(actual).toMatchObject({ iguales: 1, noMandadas: 1, revisadas: 2 });
  for (const lista of [ultimos, hechos]) expect(lista.map((h) => [h.que, h.que === "no_mandada" && h.texto])).toEqual([["igual", false], ["no_mandada", "La que no quiso mandar"]]);
});

it("«En uso» dice lo que de verdad recibe al contestar: los mismos topes", async () => {
  const { repo } = repoEnMemoria(corredorBase());
  const correcciones = vi.spyOn(repo, "correccionesRecientes");
  const sabe = vi.spyOn(repo, "conocimientoActivo");
  const consumo = { tokensEntrada: 0, tokensSalida: 0, costoUsd: 0 };
  const cerebro = {
    clasificar: async () => ({ intencion: "consulta_propiedad", tema: "casa", consumo }),
    responder: async () => ({ texto: "Sí.", avisarCorredor: null, consumo }),
  } as unknown as Cerebro;
  await simularTurno({ real: repo, cerebro, corredor: corredorBase(), estado: ESTADO_INICIAL, texto: "Hola", ahora: new Date("2026-10-19T14:00:00Z") });
  expect(correcciones).toHaveBeenCalledWith(expect.any(String), CORRECCIONES_EN_USO);
  expect(sabe).toHaveBeenCalledWith(expect.any(String), MAX_AL_CONTESTAR);
});
