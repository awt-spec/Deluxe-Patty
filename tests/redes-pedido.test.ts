import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { porQueNoSalio } from "@/app/panel/redes/pedido";

const avisos: { texto: string; tono?: string; recargar?: boolean }[] = [];

beforeEach(() => {
  avisos.length = 0;
  vi.stubGlobal("window", { dispatchEvent: (e: CustomEvent) => avisos.push(e.detail) });
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(() => vi.unstubAllGlobals());

const deOtraVersion = () => Object.assign(new Error("Server Action was not found on the server."), { name: "UnrecognizedActionError" });

describe("Un pedido a la IA que no llegó al servidor", () => {
  it("si el panel se publicó de nuevo con la página abierta, ofrece recargarla", () => {
    expect(porQueNoSalio(deOtraVersion(), "armar la estrategia")).toMatch(/recárgala/i);
    expect(avisos).toEqual([expect.objectContaining({ recargar: true, tono: "mal" })]);
  });

  it("sin conexión lo dice junto al botón, sin otro aviso", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(porQueNoSalio(new TypeError("Failed to fetch"), "armar la estrategia")).toContain("No se pudo armar la estrategia");
    expect(avisos).toEqual([]);
  });

  it("nunca muestra el mensaje técnico", () => {
    expect(porQueNoSalio(new Error("ECONNRESET 10.0.0.1"), "hacer el PDF")).toBe("No se pudo hacer el PDF. Inténtalo de nuevo en un momento.");
    expect(avisos).toEqual([]);
  });
});
