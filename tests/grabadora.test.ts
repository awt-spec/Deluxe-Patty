import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearGrabadora, type Voz } from "@/lib/panel/grabadora";

// La nota de voz que se pasa a texto (el chat de la asistente, «¿Cómo te fue?» y Apartar tiempo). Lo que importa: el micrófono solo
// está abierto mientras se ve que está grabando.

/** El micrófono: dice si sigue abierto. */
function flujoFalso() {
  const pista = { abierta: true, stop: () => void (pista.abierta = false) };
  return { abierto: () => pista.abierta, flujo: { getTracks: () => [pista] } as unknown as MediaStream };
}

/** La grabadora del navegador: al parar entrega lo grabado y avisa después, como la de verdad. */
class GrabadoraFalsa {
  state: "inactive" | "recording" = "inactive";
  mimeType = "audio/webm;codecs=opus";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["hola"]) });
    this.onstop?.();
  }
}

function montar(resultado: { ok: true; texto: string } | { ok: false; motivo: string } = { ok: true, texto: "Me fue bien" }) {
  const pedidos: { aceptar: (f: MediaStream) => void; negar: () => void }[] = [];
  const grabadoras: GrabadoraFalsa[] = [];
  const estados: Voz[] = [];
  const grabar = vi.fn((_: MediaStream) => {
    const g = new GrabadoraFalsa();
    grabadoras.push(g);
    return g as unknown as MediaRecorder;
  });
  const pasarATexto = vi.fn(async (_: File) => resultado);
  const alTexto = vi.fn();
  const alFallar = vi.fn();
  const voz = crearGrabadora({
    aparato: { microfono: () => new Promise((aceptar, negar) => pedidos.push({ aceptar, negar: () => negar(new Error("NotAllowedError")) })), grabar },
    pasarATexto,
    alCambiar: (v) => estados.push(v),
    alTexto,
    alFallar,
  });
  return { voz, pedidos, grabadoras, grabar, pasarATexto, alTexto, alFallar, ahora: () => estados.at(-1) };
}

const asentar = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("la nota de voz", () => {
  it("se graba, se pasa a texto y suelta el micrófono", async () => {
    const m = montar();
    const micro = flujoFalso();
    void m.voz.empezar();
    expect(m.ahora()).toEqual({ estado: "pidiendo", segundos: 0 });
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    expect(m.ahora()).toEqual({ estado: "grabando", segundos: 0 });
    await vi.advanceTimersByTimeAsync(3000);
    expect(m.ahora()).toEqual({ estado: "grabando", segundos: 3 });
    expect(micro.abierto()).toBe(true);
    m.voz.terminar();
    expect(micro.abierto()).toBe(false);
    await asentar();
    expect(m.pasarATexto).toHaveBeenCalledOnce();
    expect(m.pasarATexto.mock.calls[0]![0]).toMatchObject({ name: "nota.webm" });
    expect(m.alTexto).toHaveBeenCalledWith("Me fue bien");
    expect(m.ahora()).toEqual({ estado: "quieta", segundos: 0 });
  });

  it("si se cierra mientras el navegador pide permiso, al aceptar no graba nada y suelta el micrófono", async () => {
    const m = montar();
    const micro = flujoFalso();
    void m.voz.empezar();
    m.voz.cancelar();
    expect(m.ahora()).toEqual({ estado: "quieta", segundos: 0 });
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    expect(micro.abierto()).toBe(false);
    expect(m.grabar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200_000);
    expect(m.pasarATexto).not.toHaveBeenCalled();
    expect(m.ahora()).toEqual({ estado: "quieta", segundos: 0 });
  });

  it("si se cierra y después se niega el permiso, no sale ningún aviso", async () => {
    const m = montar();
    void m.voz.empezar();
    m.voz.cancelar();
    m.pedidos[0]!.negar();
    await asentar();
    expect(m.alFallar).not.toHaveBeenCalled();
  });

  it("al volver a empezar, el permiso del intento anterior no se cuela", async () => {
    const m = montar();
    const [viejo, nuevo] = [flujoFalso(), flujoFalso()];
    void m.voz.empezar();
    m.voz.cancelar();
    void m.voz.empezar();
    m.pedidos[1]!.aceptar(nuevo.flujo);
    m.pedidos[0]!.aceptar(viejo.flujo);
    await asentar();
    expect([viejo.abierto(), nuevo.abierto()]).toEqual([false, true]);
    expect(m.grabar).toHaveBeenCalledOnce();
    expect(m.ahora()).toEqual({ estado: "grabando", segundos: 0 });
  });

  it("cancelar mientras graba no manda nada", async () => {
    const m = montar();
    const micro = flujoFalso();
    void m.voz.empezar();
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    m.voz.cancelar();
    await asentar();
    expect(micro.abierto()).toBe(false);
    expect(m.pasarATexto).not.toHaveBeenCalled();
    expect(m.ahora()).toEqual({ estado: "quieta", segundos: 0 });
  });

  it("a los 3 minutos se para sola y pasa lo que lleva", async () => {
    const m = montar();
    const micro = flujoFalso();
    void m.voz.empezar();
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(micro.abierto()).toBe(false);
    expect(m.pasarATexto).toHaveBeenCalledOnce();
  });

  it.each([
    ["no sabe grabar", (m: ReturnType<typeof montar>) => m.grabar.mockImplementationOnce(() => { throw new Error("NotSupportedError"); })],
    ["falla al arrancar", (m: ReturnType<typeof montar>) => m.grabar.mockImplementationOnce(() => Object.assign(new GrabadoraFalsa(), { start: () => { throw new Error("InvalidStateError"); } }) as unknown as MediaRecorder)],
  ])("si el navegador %s, no deja el micrófono abierto y lo dice", async (_, romper) => {
    const m = montar();
    const micro = flujoFalso();
    romper(m);
    void m.voz.empezar();
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    expect(micro.abierto()).toBe(false);
    expect(m.alFallar).toHaveBeenCalledWith(expect.stringContaining("micrófono"));
    await vi.advanceTimersByTimeAsync(3000);
    expect(m.ahora()).toEqual({ estado: "quieta", segundos: 0 });
  });

  it("si el aparato corta solo (se desconectan los audífonos), pasa lo que grabó y el reloj se para", async () => {
    const m = montar();
    void m.voz.empezar();
    m.pedidos[0]!.aceptar(flujoFalso().flujo);
    await asentar();
    await vi.advanceTimersByTimeAsync(2000);
    m.grabadoras[0]!.stop();
    await asentar();
    expect(m.alTexto).toHaveBeenCalledWith("Me fue bien");
    await vi.advanceTimersByTimeAsync(5000);
    expect(m.ahora()).toEqual({ estado: "quieta", segundos: 0 });
  });

  it("si no se pudo pasar a texto, dice por qué", async () => {
    const m = montar({ ok: false, motivo: "No logré entender el audio." });
    void m.voz.empezar();
    m.pedidos[0]!.aceptar(flujoFalso().flujo);
    await asentar();
    m.voz.terminar();
    await asentar();
    expect(m.alFallar).toHaveBeenCalledWith("No logré entender el audio.");
    expect(m.alTexto).not.toHaveBeenCalled();
    expect(m.ahora()).toEqual({ estado: "quieta", segundos: 0 });
  });
});
