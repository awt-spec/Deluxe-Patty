import { afterEach, describe, expect, it, vi } from "vitest";
import { VIDA_BORRADOR_MS } from "@/lib/panel/borrador";
import { MAX_NOTAS_DUENO } from "@/lib/panel/duenos";
import { porDueno, validarDatosDueno, validarPreparados, type Preparados } from "@/lib/panel/duenos-guardado";
import { MAX_MENSAJE_DUENO } from "@/lib/panel/mensaje-dueno";

// Lo escrito en la ficha de un dueño y sin guardar, y los mensajes ya preparados: aguantan cerrar la ficha y recargar la página.

function pestana() {
  const datos = new Map<string, string>();
  return { datos, getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v), removeItem: (k: string) => void datos.delete(k) };
}
const DATOS = { telefono: "+506 8800 0045", nombre: "Lucía", notas: "Llamarla el viernes." };
const MENSAJES: Preparados = {
  mensajes: [
    { canal: "whatsapp", texto: "Hola, Lucía." },
    { canal: "formulario", texto: "Buenas." },
    { canal: "seguimiento", texto: "" },
  ],
  antes: null,
  aviso: "Ejemplo de la demostración",
};

afterEach(() => void vi.useRealTimers());

describe("lo que hay en la ficha y todavía no está en la base", () => {
  it("al recargar la página sigue ahí, cada dueño con lo suyo", () => {
    const p = pestana();
    porDueno("datos", validarDatosDueno, () => p).guardar("a", DATOS);
    porDueno("mensajes", validarPreparados, () => p).guardar("a", MENSAJES);
    // Otra carga de la página: nada en memoria, la misma pestaña.
    const datos = porDueno("datos", validarDatosDueno, () => p);
    expect(datos.leer("a")).toEqual(DATOS);
    expect(datos.leer("b")).toBeNull();
    expect(porDueno("mensajes", validarPreparados, () => p).leer("a")).toEqual(MENSAJES);
  });

  it("al guardar en la base se borra y no vuelve", () => {
    const p = pestana();
    const datos = porDueno("datos", validarDatosDueno, () => p);
    datos.guardar("a", DATOS);
    datos.guardar("a", null);
    expect(datos.leer("a")).toBeNull();
    expect(p.datos.size).toBe(0);
  });

  it("vence en un día", () => {
    vi.useFakeTimers({ now: new Date("2026-12-23T15:00:00Z") });
    const p = pestana();
    porDueno("datos", validarDatosDueno, () => p).guardar("a", DATOS);
    vi.advanceTimersByTime(VIDA_BORRADOR_MS - 1000);
    expect(porDueno("datos", validarDatosDueno, () => p).leer("a")).toEqual(DATOS);
    vi.advanceTimersByTime(2000);
    expect(porDueno("datos", validarDatosDueno, () => p).leer("a")).toBeNull();
    expect(p.datos.size).toBe(0);
  });

  it("si el navegador no deja guardar, al menos aguanta cerrar la ficha", () => {
    const lleno = { ...pestana(), setItem: () => { throw new Error("lleno"); } };
    const datos = porDueno("datos", validarDatosDueno, () => lleno);
    datos.guardar("a", DATOS);
    expect(datos.leer("a")).toEqual(DATOS);
    const sinAlmacen = porDueno("datos", validarDatosDueno, () => null);
    sinAlmacen.guardar("a", DATOS);
    expect(sinAlmacen.leer("a")).toEqual(DATOS);
  });

  it("lo que no tiene la forma esperada se descarta en vez de romper la ficha", () => {
    for (const malo of ["no es json", "null", "7", "{}", `{"t":"ayer","v":{}}`, `{"t":${Date.now()},"v":{"telefono":1,"nombre":"a","notas":"b"}}`, `{"t":${Date.now()},"v":[]}`]) {
      const p = pestana();
      p.setItem("borrador:/panel/duenos:datos-a", malo);
      expect(porDueno("datos", validarDatosDueno, () => p).leer("a"), malo).toBeNull();
      expect(p.datos.size, malo).toBe(0);
    }
  });
});

describe("qué se acepta de lo guardado", () => {
  it("los datos: los tres campos, con el largo del formulario y nada más", () => {
    expect(validarDatosDueno({ ...DATOS, notas: "x".repeat(MAX_NOTAS_DUENO + 5), otro: "fuera" })).toEqual({ ...DATOS, notas: "x".repeat(MAX_NOTAS_DUENO) });
    expect(validarDatosDueno({ telefono: "", nombre: "" })).toBeNull();
  });

  it("los mensajes: los tres, en su orden; si falta uno no sirven", () => {
    expect(validarPreparados({ ...MENSAJES, mensajes: [...MENSAJES.mensajes].reverse() })).toEqual(MENSAJES);
    expect(validarPreparados({ ...MENSAJES, mensajes: MENSAJES.mensajes.slice(1) })).toBeNull();
    expect(validarPreparados({ ...MENSAJES, mensajes: [null, 4, ...MENSAJES.mensajes] })).toEqual(MENSAJES);
    expect(validarPreparados({ mensajes: MENSAJES.mensajes, antes: "x", aviso: 9 })).toEqual({ ...MENSAJES, aviso: null });
  });

  it("los mensajes se recortan al largo que acepta el campo y «los de antes» también se conservan", () => {
    const largo = MENSAJES.mensajes.map((m) => ({ ...m, texto: "y".repeat(MAX_MENSAJE_DUENO + 20) }));
    const r = validarPreparados({ ...MENSAJES, antes: largo });
    expect(r?.antes?.map((m) => m.texto.length)).toEqual([MAX_MENSAJE_DUENO, MAX_MENSAJE_DUENO, MAX_MENSAJE_DUENO]);
    expect(r?.mensajes).toEqual(MENSAJES.mensajes);
  });
});
