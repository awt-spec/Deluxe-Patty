import { beforeEach, describe, expect, it, vi } from "vitest";
import { ESTADO_INICIAL } from "@/lib/simulador/estado";
import { ID, estado, supabaseFalso } from "./entorno";

vi.mock("next/navigation", () => import("./mocks/navegacion"));
vi.mock("next/headers", () => import("./mocks/headers"));
vi.mock("@/lib/panel/sesion", () => import("./mocks/sesion"));
vi.mock("@/lib/supabase/admin", () => import("./mocks/admin"));

const consumo = { tokensEntrada: 10, tokensSalida: 5, costoUsd: 0.001 };
const cerebro = {
  clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casa", consumo })),
  responder: vi.fn(async (..._args: unknown[]) => ({ texto: "Con gusto.", avisarCorredor: null, consumo })),
};
vi.mock("@/lib/asistente/dependencias", () => ({ dependenciasPara: () => ({ cerebro, registrar: () => {} }) }));

const { probarTurno } = await import("@/app/panel/probar/acciones");
const { corredorBase } = await import("../dobles");

const contacto = (id: string, corredor_id: string, nombre: string) => ({ id, corredor_id, nombre, telefono: "+50688887777", es_corredor: false });
const mensaje = (corredor_id: string, conversacion_id: string, contenido: string, extra: object = {}) => ({ corredor_id, conversacion_id, direccion: "entrante", autor: "cliente", contenido, estado_borrador: null, ...extra });

function conSesion(id = ID.deluxe) {
  const tablas = {
    contactos: [contacto(ID.cliente, ID.deluxe, "Daniela Cordero"), contacto(ID.clienteAjeno, ID.otro, "Cliente ajeno")],
    conversaciones: [
      { id: ID.conversacion, corredor_id: ID.deluxe, contacto_id: ID.cliente },
      { id: ID.conversacionAjena, corredor_id: ID.otro, contacto_id: ID.clienteAjeno },
    ],
    // Como los entrega la base: lo más nuevo primero.
    mensajes: [
      mensaje(ID.deluxe, ID.conversacion, "Se la dejo en $1", { direccion: "saliente", autor: "asistente", estado_borrador: "descartado" }),
      mensaje(ID.deluxe, ID.conversacion, "Con gusto, le busco.", { direccion: "saliente", autor: "corredor" }),
      mensaje(ID.deluxe, ID.conversacion, "Busco casa en Escazú"),
      mensaje(ID.otro, ID.conversacionAjena, "Secreto del otro corredor"),
    ],
  };
  estado.sesion = { corredor: { ...corredorBase(), id }, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: supabaseFalso(structuredClone(tablas)) };
  estado.admin = supabaseFalso(structuredClone(tablas));
}

const escrituras = () => [...estado.admin.escrituras, ...estado.sesion!.supabase.escrituras];

beforeEach(() => {
  vi.clearAllMocks();
  conSesion();
});

describe("Un mensaje de Probarla", () => {
  it("contesta sin escribir en chats, visitas ni clientes; solo suma lo que gastó la IA, al corredor de la sesión", async () => {
    const r = await probarTurno(ESTADO_INICIAL, { texto: "¿Qué casas tienen?" });
    expect(r).toMatchObject({ turno: { respuestas: ["Con gusto."], resultado: "respondido" } });
    expect(escrituras()).toEqual([]);
    const usos = estado.admin.rpcs.filter((x) => x.nombre === "registrar_uso");
    expect(usos.length).toBeGreaterThan(0);
    for (const u of usos) expect(u.args).toMatchObject({ p_corredor_id: ID.deluxe, p_mensajes_entrantes: 0, p_mensajes_salientes: 0 });
  });

  it("como uno de sus clientes: recuerda lo que hablaron, sin lo que nunca se le mandó, y no se lo devuelve al navegador", async () => {
    const r = await probarTurno(ESTADO_INICIAL, { texto: "¿Tiene algo nuevo?", cliente: ID.cliente });
    const historial = cerebro.responder.mock.calls[0]![2] as { contenido: string }[];
    expect(historial.map((m) => m.contenido)).toEqual(["Busco casa en Escazú", "Con gusto, le busco."]);
    expect(JSON.stringify(r)).not.toMatch(/Escazú|le busco|Daniela|8888/);
    expect(escrituras()).toEqual([]);
  });

  it("con un cliente de otro corredor no contesta, no llama a la IA ni lee sus mensajes", async () => {
    for (const cliente of [ID.clienteAjeno, "no-es-un-id", "00000000-0000-4000-8000-0000000000ff"]) {
      expect(await probarTurno(ESTADO_INICIAL, { texto: "Hola", cliente })).toEqual({ error: expect.stringContaining("ya no está en tus chats") });
    }
    expect(cerebro.clasificar).not.toHaveBeenCalled();
    expect(escrituras()).toEqual([]);
    expect(estado.admin.rpcs).toEqual([]);
  });

  it("con el tope de gasto alcanzado no llama a la IA", async () => {
    estado.admin.respuestasRpc.presupuesto_ia = { gasto_dia: 10, gasto_mes: 10, tope_dia: 10, tope_mes: 150 };
    expect(await probarTurno(ESTADO_INICIAL, { texto: "Hola" })).toHaveProperty("error");
    expect(cerebro.clasificar).not.toHaveBeenCalled();
  });

  it("lo que manda el navegador se revisa: vacío, larguísimo, una prueba sin fin o algo que no es un mensaje", async () => {
    const largo = { ...ESTADO_INICIAL, mensajes: Array.from({ length: 40 }, () => ({ direccion: "entrante" as const, autor: "cliente" as const, contenido: "Hola" })) };
    for (const [e, texto] of [[ESTADO_INICIAL, "   "], [ESTADO_INICIAL, "x".repeat(1001)], [largo, "Hola"]] as const) {
      expect(await probarTurno(e, { texto })).toHaveProperty("error");
    }
    // @ts-expect-error -- una petición armada a mano puede traer cualquier cosa
    expect(await probarTurno("basura", null)).toEqual({ error: "Escribe un mensaje." });
    expect(cerebro.clasificar).not.toHaveBeenCalled();
  });

  it("una falla no deja rastro de lo que se escribió en los registros", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    estado.sesion!.supabase.from = () => {
      throw new Error("falló con Daniela Cordero +50688887777");
    };
    expect(await probarTurno(ESTADO_INICIAL, { texto: "Mensaje privado", cliente: ID.cliente })).toEqual({ error: expect.stringContaining("Inténtalo de nuevo") });
    const escrito = JSON.stringify(registro.mock.calls);
    expect(escrito).toContain("error_simulador");
    expect(escrito).not.toMatch(/Daniela|8888|privado/);
    registro.mockRestore();
  });
});
