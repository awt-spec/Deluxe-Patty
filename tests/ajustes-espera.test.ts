import { afterEach, expect, it, vi } from "vitest";
import { respuestasPorAprobar } from "@/lib/panel/ajustes-espera";
import { porRevisar } from "@/lib/panel/pendientes";
import { baseFalsa } from "./base-falsa";
import { AHORA, conChat, corredor, MIO, msj, OTRO, propuesta, tablas } from "./filas-chat";

// «3 respuestas esperan en Revisar» (Ajustes) y «Las 3 respuestas que esperan en Revisar siguen ahí» (¿Lista para contestar sola?):
// el botón de al lado lleva a Revisar, así que tiene que ser lo que hay allá.

afterEach(() => vi.restoreAllMocks());

const datos = () => {
  const t = tablas();
  const escalada = { chat: { estado: "escalada" } };
  conChat(t, 1, [msj(30), propuesta(29)]);
  // Dos en el mismo chat: en Revisar es un solo cliente, con la última.
  conChat(t, 2, [msj(60), propuesta(59, { contenido: "Vieja" }), msj(10), propuesta(9, { contenido: "Nueva" })]);
  // Pidió hablar con ella: espera, pero no una respuesta por aprobar.
  conChat(t, 3, [msj(20), propuesta(19, { contenido: "Ya le aviso" })], escalada);
  conChat(t, 4, [msj(90), propuesta(89)], { chat: { estado: "cerrada" } });
  conChat(t, 5, [msj(90), propuesta(89)], { cliente: { es_corredor: true } });
  conChat(t, 6, [msj(90), propuesta(89)], { chat: { corredor_id: OTRO } });
  return t;
};

it("son las mismas que se ven al abrir Revisar: una por cliente, y solo las que se pueden aprobar", async () => {
  const { supabase, consultas } = baseFalsa(datos(), { sesion: MIO });
  const { tarjetas } = await porRevisar(supabase, corredor(), { ahora: AHORA });
  expect(tarjetas.filter((x) => x.tipo === "respuesta")).toHaveLength(2);
  consultas.length = 0;
  expect(await respuestasPorAprobar(supabase, corredor())).toBe(2);
  expect(consultas.filter((c) => !c.filtros.some((f) => f === `corredor_id eq ${MIO}`)).map((c) => c.tabla)).toEqual([]);
});

it("sin ninguna dice 0, y si no se pudo leer no dice 0", async () => {
  expect(await respuestasPorAprobar(baseFalsa(tablas(), { sesion: MIO }).supabase, corredor())).toBe(0);
  const registro = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await respuestasPorAprobar(baseFalsa(datos(), { sesion: MIO, errorEn: ["mensajes"] }).supabase, corredor())).toBeUndefined();
  // Al registro, solo el código: ni nombres ni teléfonos.
  expect(registro).toHaveBeenCalledTimes(1);
  expect(String(registro.mock.calls[0])).toContain("57014");
  expect(String(registro.mock.calls[0])).not.toMatch(/Cliente|8800/);
});
