import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

// El cron de cada hora corre tres tareas. Si una se cae, las otras tienen que correr igual (sobre todo la red de
// seguridad de chats sin respuesta) y el cron termina en error para que avise a soporte.
const tareas = vi.hoisted(() => ({
  recordatorios: vi.fn(async () => ({ enviados: 2, fallidos: 0 })),
  seguimiento: vi.fn(async () => ({ preguntadas: 1, fallidos: 1 })),
  sinRespuesta: vi.fn(async () => ({ avisados: 0 })),
  alertar: vi.fn(),
}));

vi.mock("@/lib/agenda/recordatorios", () => ({ enviarRecordatorios: tareas.recordatorios }));
vi.mock("@/lib/agenda/seguimiento-visitas", () => ({ preguntarPorVisitas: tareas.seguimiento }));
vi.mock("@/lib/asistente/sin-respuesta", () => ({ avisarSinRespuesta: tareas.sinRespuesta }));
vi.mock("@/lib/asistente/dependencias", () => ({
  dependencias: () => ({}),
  alertar: tareas.alertar,
  esperarAlertas: async () => {},
}));

const { GET } = await import("../app/api/cron/recordatorios/route");

const pedido = () => new Request("https://x/api/cron/recordatorios", { headers: { authorization: "Bearer secreto" } }) as unknown as NextRequest;

describe("cron de recordatorios", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "secreto");
    vi.clearAllMocks();
  });

  it("suma las fallas de recordatorios y seguimiento", async () => {
    const r = await GET(pedido());
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ enviados: 2, fallidos: 1 });
  });

  it("si los recordatorios se caen, el seguimiento y los chats sin respuesta corren igual y el cron avisa", async () => {
    tareas.recordatorios.mockRejectedValueOnce(new Error("base caída"));
    const r = await GET(pedido());
    expect(r.status).toBe(500);
    expect(tareas.seguimiento).toHaveBeenCalledTimes(1);
    expect(tareas.sinRespuesta).toHaveBeenCalledTimes(1);
    expect(tareas.alertar).toHaveBeenCalledWith("cron_recordatorios", expect.stringContaining("falló"));
  });
});
