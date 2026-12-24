import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearGrabadora, MAX_SEGUNDOS, type Aparato, type Grabacion } from "@/app/panel/conversaciones/grabar-nota";
import { DOS_TOQUES_MS } from "@/app/panel/ui/dos-toques";

// La nota de voz para un cliente. Lo que importa: el micrófono solo está abierto mientras se ve que está grabando.

/** El micrófono: dice si sigue abierto. */
function microfonoFalso() {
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
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(["x".repeat(400)]) });
      this.onstop?.();
    });
  }
}

function montar({ sabeGrabar = true, llevaRato = true } = {}) {
  const pedidos: { aceptar: (f: MediaStream) => void; negar: (nombre: string) => void }[] = [];
  const pasos: Grabacion[] = [];
  const grabadoras: GrabadoraFalsa[] = [];
  const grabar = vi.fn((_: MediaStream) => {
    const g = new GrabadoraFalsa();
    grabadoras.push(g);
    return g as unknown as MediaRecorder;
  });
  const aparato: Aparato = {
    microfono: () => new Promise((aceptar, no) => pedidos.push({ aceptar, negar: (nombre) => no(Object.assign(new Error("no"), { name: nombre })) })),
    grabar,
  };
  const alTerminar = vi.fn();
  const alFallar = vi.fn();
  const nota = crearGrabadora({ aparato: () => (sabeGrabar ? aparato : null), alCambiar: (g) => pasos.push(g), alTerminar, alFallar });
  // El micrófono ya llevaba un rato en la pantalla.
  if (llevaRato) vi.advanceTimersByTime(DOS_TOQUES_MS);
  return { nota, pedidos, grabar, grabadoras, alTerminar, alFallar, ahora: () => pasos.at(-1) };
}

const asentar = () => vi.advanceTimersByTimeAsync(0);
const pasan = (segundos: number) => vi.advanceTimersByTimeAsync(segundos * 1000);

/** Ya grabando, con el permiso dado. */
async function grabando() {
  const m = montar();
  const micro = microfonoFalso();
  void m.nota.empezar();
  m.pedidos[0]!.aceptar(micro.flujo);
  await asentar();
  return { ...m, micro };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("grabar una nota de voz", () => {
  it("pide permiso, graba contando el tiempo, y al terminar entrega el audio y suelta el micrófono", async () => {
    const m = montar();
    const micro = microfonoFalso();
    void m.nota.empezar();
    expect(m.ahora()).toEqual({ paso: "pidiendo" });
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    expect(m.ahora()).toEqual({ paso: "grabando", segundos: 0 });
    await pasan(12);
    expect(m.ahora()).toEqual({ paso: "grabando", segundos: 12 });
    expect(micro.abierto()).toBe(true);
    m.nota.terminar();
    expect(micro.abierto()).toBe(false);
    await asentar();
    expect(m.alTerminar).toHaveBeenCalledOnce();
    expect(m.alTerminar.mock.calls[0]![0]).toMatchObject({ segundos: 12, audio: { type: "audio/webm;codecs=opus", size: 400 } });
    expect(m.alFallar).not.toHaveBeenCalled();
  });

  it("si sale del chat mientras el navegador pide permiso, al aceptar no graba y el micrófono se suelta", async () => {
    const m = montar();
    const micro = microfonoFalso();
    void m.nota.empezar();
    m.nota.borrar();
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    expect(micro.abierto()).toBe(false);
    expect(m.grabar).not.toHaveBeenCalled();
    await pasan(MAX_SEGUNDOS + 60);
    expect(m.ahora()).toEqual({ paso: "quieta" });
    expect(m.alTerminar).not.toHaveBeenCalled();
  });

  it("dos toques al micrófono piden permiso una sola vez", async () => {
    const m = montar();
    const micro = microfonoFalso();
    void m.nota.empezar();
    void m.nota.empezar();
    expect(m.pedidos).toHaveLength(1);
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    void m.nota.empezar();
    expect(m.pedidos).toHaveLength(1);
    expect(m.grabar).toHaveBeenCalledOnce();
    m.nota.borrar();
    expect(micro.abierto()).toBe(false);
  });

  // Mandar, el micrófono, parar y «mandar la nota» van en el mismo lugar: el segundo de dos toques seguidos cae en el botón que sigue.
  describe("dos toques seguidos", () => {
    it("en Mandar no la ponen a grabar", async () => {
      const m = montar({ llevaRato: false });
      await vi.advanceTimersByTimeAsync(250);
      void m.nota.empezar();
      expect(m.pedidos).toHaveLength(0);
      expect(m.ahora()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(DOS_TOQUES_MS);
      void m.nota.empezar();
      expect(m.pedidos).toHaveLength(1);
    });

    it("en el micrófono no la paran apenas empieza", async () => {
      const m = await grabando();
      await vi.advanceTimersByTimeAsync(200);
      m.nota.terminar();
      await asentar();
      expect(m.micro.abierto()).toBe(true);
      expect(m.alFallar).not.toHaveBeenCalled();
      await pasan(3);
      m.nota.terminar();
      await asentar();
      expect(m.alTerminar).toHaveBeenCalledOnce();
    });

    it("al parar no la mandan sin oírla", async () => {
      const m = await grabando();
      await pasan(5);
      m.nota.terminar();
      await asentar();
      expect(m.alTerminar).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(200);
      expect(m.nota.recien()).toBe(true);
      await vi.advanceTimersByTimeAsync(DOS_TOQUES_MS);
      expect(m.nota.recien()).toBe(false);
    });
  });

  it.each([
    ["no sabe grabar", (m: ReturnType<typeof montar>) => m.grabar.mockImplementationOnce(() => { throw new Error("NotSupportedError"); })],
    ["falla al arrancar", (m: ReturnType<typeof montar>) => m.grabar.mockImplementationOnce(() => Object.assign(new GrabadoraFalsa(), { start: () => { throw new Error("InvalidStateError"); } }) as unknown as MediaRecorder)],
  ])("si el navegador %s, el micrófono no queda abierto y lo dice", async (_, romper) => {
    const m = montar();
    const micro = microfonoFalso();
    romper(m);
    void m.nota.empezar();
    m.pedidos[0]!.aceptar(micro.flujo);
    await asentar();
    expect(micro.abierto()).toBe(false);
    expect(m.alFallar).toHaveBeenCalledWith(expect.stringContaining("no deja grabar audio"));
    await pasan(3);
    expect(m.ahora()).toEqual({ paso: "quieta" });
  });

  it("al volver a empezar, el permiso del intento anterior no se cuela", async () => {
    const m = montar();
    const [viejo, nuevo] = [microfonoFalso(), microfonoFalso()];
    void m.nota.empezar();
    m.nota.borrar();
    await vi.advanceTimersByTimeAsync(DOS_TOQUES_MS);
    void m.nota.empezar();
    m.pedidos[1]!.aceptar(nuevo.flujo);
    m.pedidos[0]!.aceptar(viejo.flujo);
    await asentar();
    expect([viejo.abierto(), nuevo.abierto()]).toEqual([false, true]);
    expect(m.grabar).toHaveBeenCalledOnce();
  });

  it("borrarla, o salir mientras graba o justo después de parar, no deja nada", async () => {
    const m = await grabando();
    await pasan(5);
    m.nota.borrar();
    await asentar();
    const otra = await grabando();
    await pasan(5);
    otra.nota.terminar();
    otra.nota.borrar();
    await asentar();
    for (const x of [m, otra]) {
      expect(x.micro.abierto()).toBe(false);
      expect(x.alTerminar).not.toHaveBeenCalled();
      expect(x.ahora()).toEqual({ paso: "quieta" });
    }
  });

  it("a los 5 minutos se para sola y se queda con lo que lleva, aunque la pestaña haya estado escondida", async () => {
    const m = await grabando();
    // Escondida, el navegador casi no corre los relojes: el tiempo se mide, no se cuenta.
    vi.setSystemTime(Date.now() + (MAX_SEGUNDOS + 20) * 1000);
    await pasan(1);
    expect(m.micro.abierto()).toBe(false);
    expect(m.alTerminar).toHaveBeenCalledOnce();
  });

  it("si el aparato corta solo (se desconectan los audífonos), se queda con lo que grabó", async () => {
    const m = await grabando();
    await pasan(4);
    m.grabadoras[0]!.stop();
    await asentar();
    expect(m.micro.abierto()).toBe(false);
    expect(m.alTerminar).toHaveBeenCalledWith(expect.objectContaining({ segundos: 4 }));
    const antes = m.ahora();
    await pasan(5);
    expect(m.ahora()).toBe(antes);
  });

  it("un toque sin querer no deja una nota de medio segundo", async () => {
    const m = await grabando();
    await vi.advanceTimersByTimeAsync(700);
    m.nota.terminar();
    await asentar();
    expect(m.alTerminar).not.toHaveBeenCalled();
    expect(m.alFallar).toHaveBeenCalledWith(expect.stringContaining("muy corta"));
    expect(m.ahora()).toEqual({ paso: "quieta" });
  });

  it("dice por qué no se pudo: sin permiso, sin micrófono o un navegador que no graba", async () => {
    for (const [nombre, dice] of [
      ["NotAllowedError", "permiso"],
      ["NotFoundError", "No encontré un micrófono"],
    ] as const) {
      const m = montar();
      void m.nota.empezar();
      m.pedidos[0]!.negar(nombre);
      await asentar();
      expect(m.alFallar).toHaveBeenCalledWith(expect.stringContaining(dice));
      expect(m.ahora()).toEqual({ paso: "quieta" });
    }
    const viejo = montar({ sabeGrabar: false });
    await viejo.nota.empezar();
    expect(viejo.alFallar).toHaveBeenCalledWith(expect.stringContaining("Prueba con Chrome o Safari"));
    // Se fue antes de contestar que no: ya no hay a quién avisarle.
    const seFue = montar();
    void seFue.nota.empezar();
    seFue.nota.borrar();
    seFue.pedidos[0]!.negar("NotAllowedError");
    await asentar();
    expect(seFue.alFallar).not.toHaveBeenCalled();
  });
});
