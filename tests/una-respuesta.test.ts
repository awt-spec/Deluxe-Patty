import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cerebro } from "../lib/asistente/cerebro";
import { SIN_CONSUMO } from "../lib/asistente/costo";
import { procesarMensaje, type Dependencias } from "../lib/asistente/procesar";
import type { Corredor } from "../lib/datos/tipos";
import type { EnviadorWhatsApp } from "../lib/whatsapp/enviar";
import { corredorBase, entrante, repoEnMemoria } from "./dobles";

// Un cliente que escribe dos veces no puede dejar dos respuestas por aprobar: la segunda ya toma en cuenta todo lo que dijo.
describe("una sola respuesta por aprobar en cada chat", () => {
  let corredor: Corredor;
  let db: ReturnType<typeof repoEnMemoria>;
  let cerebro: { clasificar: ReturnType<typeof vi.fn>; responder: ReturnType<typeof vi.fn> };
  let deps: Dependencias;
  let eventos: [string, Record<string, unknown>][];
  const responde = (texto: string) => cerebro.responder.mockResolvedValueOnce({ texto, avisarCorredor: null, consumo: SIN_CONSUMO });
  // Los avisos a la corredora también se guardan (los manda el sistema): aquí solo cuenta lo que es para el cliente.
  const propuestas = () => db.mensajes.filter((m) => m.autor === "asistente").map((m) => [m.contenido, m.estado_borrador]);

  beforeEach(() => {
    corredor = { ...corredorBase(), respuesta_automatica: false };
    db = repoEnMemoria(corredor);
    eventos = [];
    cerebro = {
      clasificar: vi.fn(async () => ({ intencion: "consulta_propiedad", tema: "casa", consumo: SIN_CONSUMO })),
      responder: vi.fn(async () => ({ texto: "Con gusto.", avisarCorredor: null, consumo: SIN_CONSUMO })),
    };
    deps = {
      repo: db.repo,
      cerebro: cerebro as unknown as Cerebro,
      whatsapp: { texto: vi.fn(async () => "wamid.out"), plantilla: vi.fn(async () => "wamid.aviso") } as unknown as EnviadorWhatsApp,
      plantillaAviso: "aviso_corredor",
      plantillaRecordatorio: "recordatorio_visita",
      registrar: (e, d) => eventos.push([e, d]),
    };
  });

  it("si el cliente vuelve a escribir, la propuesta anterior se retira, sin corrección y sin perder rastro", async () => {
    responde("Sí, la casa sigue disponible.");
    await procesarMensaje(deps, entrante("¿Sigue disponible?"));
    responde("Sí, sigue disponible y tiene piscina.");
    await procesarMensaje(deps, entrante("¿Y tiene piscina?"));
    expect(propuestas()).toEqual([
      ["Sí, la casa sigue disponible.", "descartado"],
      ["Sí, sigue disponible y tiene piscina.", "pendiente"],
    ]);
    // La corredora nunca la juzgó: no entra como ejemplo de tono.
    expect(db.correcciones).toEqual([]);
    // Y queda marcada, para que las cuentas de cómo le va a la asistente no la tomen como una que la corredora rechazó.
    const [antes, ahora] = db.mensajes.filter((m) => m.autor === "asistente");
    expect(antes!.wa_message_id).toBe(`retirada:${antes!.id}`);
    expect(ahora!.wa_message_id ?? null).toBeNull();
  });

  it("al pedir hablar con la corredora, solo queda el aviso de que ella le escribe", async () => {
    responde("Sí, la casa sigue disponible.");
    await procesarMensaje(deps, entrante("¿Sigue disponible?"));
    cerebro.clasificar.mockResolvedValueOnce({ intencion: "pasar_a_corredor", tema: "negociación de precio", consumo: SIN_CONSUMO });
    await procesarMensaje(deps, entrante("¿Me la deja en 400?"));
    expect(propuestas().map(([, estado]) => estado)).toEqual(["descartado", "pendiente"]);
    expect(propuestas()[1]![0]).toContain("Esto lo ve Patricia personalmente");
  });

  it("lo que ya se aprobó, se corrigió o es de otro chat no se toca", async () => {
    responde("Primera.");
    await procesarMensaje(deps, entrante("Hola"));
    db.mensajes.find((m) => m.contenido === "Primera.")!.estado_borrador = "aprobado";
    responde("De otra persona.");
    await procesarMensaje(deps, entrante("Hola", { telefono: "+50688880002" }));
    responde("Segunda.");
    await procesarMensaje(deps, entrante("¿Sigue ahí?"));
    expect(propuestas()).toEqual([
      ["Primera.", "aprobado"],
      ["De otra persona.", "pendiente"],
      ["Segunda.", "pendiente"],
    ]);
  });

  it("contestando sola, la que quedó por revisar sigue esperando: nadie le contestó eso todavía", async () => {
    corredor.respuesta_automatica = true;
    responde("Se la puedo dejar en $450,000.");
    await procesarMensaje(deps, entrante("¿Me hace un precio?"));
    responde("Sí, tiene piscina.");
    await procesarMensaje(deps, entrante("¿Tiene piscina?"));
    expect(propuestas()).toEqual([
      ["Se la puedo dejar en $450,000.", "pendiente"],
      ["Sí, tiene piscina.", null],
    ]);
  });

  it("si dos mensajes se atienden a la vez, queda la última: nunca ninguna", async () => {
    await Promise.all([procesarMensaje(deps, entrante("Hola")), procesarMensaje(deps, entrante("¿Sigue disponible?"))]);
    expect(propuestas().map(([, estado]) => estado)).toEqual(["descartado", "pendiente"]);
  });

  it("si no se puede retirar la anterior, la nueva igual queda por aprobar y al registro no va ningún dato del cliente", async () => {
    responde("Primera.");
    await procesarMensaje(deps, entrante("Hola"));
    db.repo.resolverBorrador = async () => {
      throw new Error("no se pudo con +50688880001");
    };
    responde("Segunda.");
    const r = await procesarMensaje(deps, entrante("¿Sigue ahí?"));
    expect(r).toMatchObject({ tipo: "respondido", borrador: true });
    expect(propuestas().at(-1)).toEqual(["Segunda.", "pendiente"]);
    const registro = eventos.find(([e]) => e === "error_retirar_propuesta");
    expect(registro?.[1]).toEqual({ corredorId: corredor.id, conversacionId: expect.any(String), error: "Error" });
  });
});
