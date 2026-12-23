import { describe, expect, it } from "vitest";
import { armarPlan, datosDelPlan } from "../lib/asistente/plan";
import { crearRepositorioSupabase } from "../lib/datos/repositorio";
import { bandejaDe } from "../lib/panel/bandeja";
import { pasaFiltro } from "../lib/panel/bandeja-reglas";
import { baseFalsa } from "./base-falsa";
import { AHORA, conChat, corredor, deElla, id, MIO, msj, OTRO, propuesta, tablas } from "./filas-chat";

// El plan de la mañana decía cuántas respuestas aprobar y quién pidió hablar, pero callaba a quien escribió y nadie le contestó.
describe("«Te esperan» en el plan de la mañana", () => {
  const llenar = () => {
    const t = tablas();
    conChat(t, 1, [msj(90)], { chat: { estado: "escalada" }, cliente: { nombre: "Robert Miller" } });
    // Pidió hablar y además Patty le dejó un «ya le aviso»: es una sola persona.
    conChat(t, 2, [msj(80), propuesta(79)], { chat: { estado: "escalada" }, cliente: { nombre: "Marco Arce" } });
    conChat(t, 3, [msj(70), propuesta(69), propuesta(68)], { cliente: { nombre: "Laura Méndez" } });
    conChat(t, 4, [deElla(100), msj(60), msj(50)], { chat: { control: "corredor" }, cliente: { nombre: "Jorge Céspedes" } });
    // Ya le contestaron, solo se despidió, es de otro corredor o es ella misma: no esperan.
    conChat(t, 5, [msj(60), deElla(50)], { cliente: { nombre: "Ana Mora" } });
    conChat(t, 6, [deElla(60, { contenido: "Quedó agendada." }), msj(50, { contenido: "Muchas gracias" })], { cliente: { nombre: "Rosa Jiménez" } });
    conChat(t, 7, [msj(60)], { chat: { corredor_id: OTRO }, cliente: { nombre: "Ajeno Ajeno" } });
    conChat(t, 8, [msj(60)], { cliente: { nombre: "Patricia", es_corredor: true } });
    return { ...t, leads_duenos: [], conocimiento: [] };
  };

  it("nombra a cada cliente una vez, a los mismos que la lista de Chats", async () => {
    const { supabase, consultas } = baseFalsa(llenar());
    const datos = await datosDelPlan({ repo: crearRepositorioSupabase(supabase) }, corredor(), AHORA);
    expect(datos).toMatchObject({ conversacionesEscaladas: ["Robert Miller", "Marco Arce"], sinContestar: ["Jorge Céspedes"], borradoresPendientes: 1 });
    const enChats = (await bandejaDe(supabase, MIO, { ahora: AHORA })).filter((c) => pasaFiltro(c, "esperan"));
    expect(enChats.map((c) => c.id).sort()).toEqual([id(3, 1), id(3, 2), id(3, 3), id(3, 4)]);
    expect(datos.conversacionesEscaladas.length + datos.sinContestar!.length + datos.borradoresPendientes).toBe(enChats.length);
    expect(armarPlan(corredor(), datos, AHORA)).toContain(
      "*Te esperan*\n• Quieren hablar contigo (2): Robert Miller, Marco Arce\n• Sin contestar (1): Jorge Céspedes\n• 1 respuesta por aprobar",
    );
    expect(consultas.every((c) => c.filtros.includes(`corredor_id eq ${MIO}`))).toBe(true);
  });

  it("si no se pueden leer los chats, el plan falla en vez de callarlo", async () => {
    const { supabase } = baseFalsa(llenar(), { errorEn: ["conversaciones"] });
    await expect(datosDelPlan({ repo: crearRepositorioSupabase(supabase) }, corredor(), AHORA)).rejects.toThrow();
  });
});
