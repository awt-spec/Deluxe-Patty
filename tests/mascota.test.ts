import { describe, expect, it } from "vitest";
import {
  SUENO_INACTIVO_MS,
  SUENO_NOCHE_MS,
  acotar,
  aPixeles,
  conAnimacion,
  desdePixeles,
  descarteTrasCambio,
  esDeNoche,
  estadoMascota,
  hayAviso,
  horaEnZona,
  limitesMascota,
  pegarAlBorde,
  preferenciaValida,
  textoAviso,
  type EntradaEstado,
} from "../lib/panel/mascota";
import { leerAlmacen } from "../lib/panel/almacen";

const base: EntradaEstado = { pendientes: 0, descartadoEn: 0, pensando: false, contenta: false, inactivoMs: 0, noche: false };

describe("estado de Patty flotante", () => {
  it("tranquila sin nadie esperando", () => expect(estadoMascota(base)).toBe("quieta"));
  it("con clientes esperando avisa", () => expect(estadoMascota({ ...base, pendientes: 2 })).toBe("avisando"));
  it("con el globo cerrado vuelve a quieta, y avisa de nuevo si suben", () => {
    expect(estadoMascota({ ...base, pendientes: 2, descartadoEn: 2 })).toBe("quieta");
    expect(estadoMascota({ ...base, pendientes: 3, descartadoEn: 2 })).toBe("avisando");
  });
  it("se duerme a los 5 minutos sin actividad", () => {
    expect(estadoMascota({ ...base, inactivoMs: SUENO_INACTIVO_MS - 1 })).toBe("quieta");
    expect(estadoMascota({ ...base, inactivoMs: SUENO_INACTIVO_MS })).toBe("durmiendo");
  });
  it("de noche duerme pronto y despierta con el ratón", () => {
    expect(estadoMascota({ ...base, noche: true, inactivoMs: SUENO_NOCHE_MS })).toBe("durmiendo");
    expect(estadoMascota({ ...base, noche: true, inactivoMs: 0 })).toBe("quieta");
  });
  it("pensando y contenta pasan por encima; avisar por encima de dormir", () => {
    expect(estadoMascota({ ...base, pensando: true, pendientes: 3, inactivoMs: SUENO_INACTIVO_MS })).toBe("pensando");
    expect(estadoMascota({ ...base, contenta: true, pendientes: 3 })).toBe("contenta");
    expect(estadoMascota({ ...base, pendientes: 1, inactivoMs: SUENO_INACTIVO_MS })).toBe("avisando");
  });
  it("el globo reaparece solo cuando sube el número y se reinicia si baja", () => {
    expect(hayAviso(0, 0)).toBe(false);
    expect(hayAviso(1, 0)).toBe(true);
    expect(hayAviso(1, 1)).toBe(false);
    expect(descarteTrasCambio(0, 2)).toBe(0);
    expect(descarteTrasCambio(3, 2)).toBe(2);
    expect(hayAviso(1, descarteTrasCambio(1, 2))).toBe(false);
  });
  it("textos en singular y plural", () => {
    expect(textoAviso(1)).toBe("1 cliente te espera");
    expect(textoAviso(4)).toBe("4 clientes te esperan");
  });
  it("sin animación con movimiento reducido o pestaña oculta", () => {
    expect(conAnimacion(true, true)).toBe(false);
    expect(conAnimacion(false, false)).toBe(false);
    expect(conAnimacion(false, true)).toBe(true);
  });
});

describe("hora de dormir en la zona del corredor", () => {
  const utc = (h: number) => new Date(Date.UTC(2026, 5, 10, h, 0, 0));
  it("Costa Rica es UTC-6", () => {
    expect(horaEnZona(utc(3), "America/Costa_Rica")).toBe(21);
  });
  it("de noche de 21:00 a 6:00 y de día el resto", () => {
    expect(esDeNoche(utc(3), "America/Costa_Rica")).toBe(true); // 21:00
    expect(esDeNoche(utc(11), "America/Costa_Rica")).toBe(true); // 05:00
    expect(esDeNoche(utc(12), "America/Costa_Rica")).toBe(false); // 06:00
    expect(esDeNoche(utc(2), "America/Costa_Rica")).toBe(false); // 20:00
  });
  it("una zona inválida usa Costa Rica", () => {
    expect(horaEnZona(utc(18), "Nada/Nada")).toBe(12);
  });
});

describe("posición", () => {
  const l = limitesMascota(1440, 900, 264);
  it("no tapa el menú ni se sale de la ventana", () => {
    expect(l.minX).toBe(264 + 16);
    expect(l.maxX).toBe(1440 - 88 - 16);
    expect(acotar(0, -50, l)).toEqual({ x: l.minX, y: l.minY });
    expect(acotar(5000, 5000, l)).toEqual({ x: l.maxX, y: l.maxY });
  });
  it("al soltar se pega al borde más cercano", () => {
    expect(pegarAlBorde(300, l)).toBe("izq");
    expect(pegarAlBorde(1200, l)).toBe("der");
    expect(desdePixeles(1000, 450, l).lado).toBe("der");
  });
  it("con el menú contraído (72 px) el límite izquierdo cambia, y al achicar la ventana sigue dentro", () => {
    expect(limitesMascota(1440, 900, 72).minX).toBe(88);
    const chica = limitesMascota(900, 500, 264);
    const p = aPixeles({ lado: "der", y: 1 }, chica);
    expect(p.x).toBeLessThanOrEqual(900 - 88);
    expect(p.y).toBeLessThanOrEqual(500 - 88);
  });
  it("ida y vuelta pixeles ↔ guardado", () => {
    const g = desdePixeles(l.maxX, (l.minY + l.maxY) / 2, l);
    expect(g.lado).toBe("der");
    expect(g.y).toBeCloseTo(0.5, 5);
    expect(aPixeles(g, l).x).toBe(l.maxX);
  });
  it("una ventana diminuta no da límites invertidos", () => {
    const m = limitesMascota(200, 100, 264);
    expect(m.maxX).toBeGreaterThanOrEqual(m.minX);
    expect(m.maxY).toBeGreaterThanOrEqual(m.minY);
  });
});

describe("lo guardado en el navegador", () => {
  it("acepta lo bien formado y acota la altura", () => {
    expect(preferenciaValida({ oculta: false, posicion: { lado: "izq", y: 0.3 } })).toEqual({ oculta: false, posicion: { lado: "izq", y: 0.3 } });
    expect(preferenciaValida({ oculta: true, posicion: { lado: "der", y: 7 } })?.posicion.y).toBe(1);
  });
  it("rechaza lo mal formado", () => {
    for (const malo of [null, [], "x", { oculta: "si", posicion: { lado: "der", y: 0 } }, { oculta: false }, { oculta: false, posicion: { lado: "arriba", y: 0 } }, { oculta: false, posicion: { lado: "der", y: NaN } }])
      expect(preferenciaValida(malo)).toBeNull();
  });
  it("leerAlmacen borra lo inválido y no lanza", () => {
    const datos: Record<string, string> = { a: JSON.stringify({ oculta: 3 }), b: "{roto" };
    const almacen = { getItem: (k: string) => datos[k] ?? null, removeItem: (k: string) => void delete datos[k] };
    expect(leerAlmacen(almacen, "a", preferenciaValida)).toBeNull();
    expect(leerAlmacen(almacen, "b", preferenciaValida)).toBeNull();
    expect(datos).toEqual({});
  });
});
