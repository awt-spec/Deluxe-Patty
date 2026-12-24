import { describe, expect, it } from "vitest";
import {
  MARGEN_MASCOTA,
  QUIETA_MS,
  SUENO_INACTIVO_MS,
  SUENO_NOCHE_MS,
  TAM_MASCOTA,
  acotar,
  anchoRecogida,
  aPixeles,
  avisadoHoy,
  cabeElGlobo,
  cajaEntera,
  cajaGlobo,
  conAnimacion,
  desdePixeles,
  descarteTrasCambio,
  esDeNoche,
  estadoMascota,
  globoArriba,
  hayAviso,
  horaEnZona,
  limitesMascota,
  moverConTecla,
  pegarAlBorde,
  puestoDe,
  preferenciaValida,
  textoAviso,
  yaVeQuienEspera,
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
  it("es chica: 64 px", () => expect(TAM_MASCOTA).toBe(64));
  it("no tapa el menú ni se sale de la ventana", () => {
    expect(l.minX).toBe(264 + 16);
    expect(l.maxX).toBe(1440 - TAM_MASCOTA - MARGEN_MASCOTA);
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
    expect(p.x).toBeLessThanOrEqual(900 - TAM_MASCOTA);
    expect(p.y).toBeLessThanOrEqual(500 - TAM_MASCOTA);
  });
  it("ida y vuelta pixeles ↔ guardado", () => {
    const g = desdePixeles(l.maxX, (l.minY + l.maxY) / 2, l);
    expect(g.lado).toBe("der");
    expect(g.y).toBeCloseTo(0.5, 5);
    expect(aPixeles(g, l).x).toBe(l.maxX);
  });
  it("tampoco tapa la barra de arriba", () => {
    expect(limitesMascota(1440, 900, 264, { arriba: 60 }).minY).toBe(60 + MARGEN_MASCOTA);
    // Con la banda de la demo la barra está más abajo.
    expect(limitesMascota(1440, 900, 264, { arriba: 96 }).minY).toBe(96 + MARGEN_MASCOTA);
  });
  it("se mueve con las flechas del teclado, sin salirse", () => {
    const abajo = { lado: "der", y: 1 } as const;
    expect(moverConTecla(abajo, "ArrowUp")).toEqual({ lado: "der", y: 0.9 });
    expect(moverConTecla(abajo, "ArrowDown")).toEqual(abajo);
    expect(moverConTecla(abajo, "ArrowLeft")).toEqual({ lado: "izq", y: 1 });
    expect(moverConTecla({ lado: "izq", y: 0.05 }, "ArrowUp")).toEqual({ lado: "izq", y: 0 });
    expect(moverConTecla(abajo, "Home")).toEqual({ lado: "der", y: 0 });
    expect(moverConTecla(abajo, "Enter")).toBeNull();
  });
  it("una ventana diminuta no da límites invertidos", () => {
    const m = limitesMascota(200, 100, 264);
    expect(m.maxX).toBeGreaterThanOrEqual(m.minX);
    expect(m.maxY).toBeGreaterThanOrEqual(m.minY);
  });
});

describe("no estorba", () => {
  const libre = () => false;
  const siempre = () => true;
  it("entera donde no tapa nada; si tapa, recogida junto al borde; si ni así cabe, se aparta", () => {
    expect(puestoDe({ entera: libre, recogida: libre })).toBe("entera");
    expect(puestoDe({ entera: siempre, recogida: libre })).toBe("recogida");
    expect(puestoDe({ entera: siempre, recogida: siempre })).toBe("aparte");
  });
  it("su lugar cuenta el número que le sobresale (5 px hacia adentro, 3 arriba) y no deja un texto pegado", () => {
    const derecha = cajaEntera({ x: 1360, y: 752 }, "der");
    expect(derecha.x).toBeLessThan(1360 - 5);
    expect(derecha.x + derecha.ancho).toBe(1360 + TAM_MASCOTA);
    expect(derecha.y).toBeLessThan(752 - 3);
    expect(derecha.y + derecha.alto).toBeGreaterThan(752 + TAM_MASCOTA);
    const izquierda = cajaEntera({ x: 280, y: 752 }, "izq");
    expect(izquierda.x).toBe(280);
    expect(izquierda.x + izquierda.ancho).toBeGreaterThan(280 + TAM_MASCOTA + 5);
  });
  it("recogida cabe en el margen de las pantallas: 32 px, o 22 en las angostas", () => {
    expect(anchoRecogida(1440)).toBeLessThan(32);
    expect(anchoRecogida(1200)).toBeLessThan(32);
    expect(anchoRecogida(1199)).toBeLessThan(22);
  });
});

describe("el globo tampoco estorba", () => {
  const quieta = { abierto: false, tapa: false, cargando: false, quietaMs: QUIETA_MS };
  it("si taparía un texto o un botón no sale, y si ya estaba se quita sin esperar", () => {
    expect(cabeElGlobo(quieta)).toBe(true);
    expect(cabeElGlobo({ ...quieta, tapa: true })).toBe(false);
    expect(cabeElGlobo({ abierto: true, tapa: true, cargando: false, quietaMs: 0 })).toBe(false);
  });
  it("no sale sobre una pantalla que todavía está cargando ni que acaba de cambiar: lo que llega le podría quedar debajo", () => {
    expect(cabeElGlobo({ ...quieta, cargando: true })).toBe(false);
    expect(cabeElGlobo({ ...quieta, quietaMs: QUIETA_MS - 1 })).toBe(false);
  });
  it("ya abierto no se cierra porque algo cambie en otra parte", () => {
    expect(cabeElGlobo({ abierto: true, tapa: false, cargando: true, quietaMs: 0 })).toBe(true);
  });
  it("mide su lugar de verdad: encima de ella y hacia adentro, o debajo si arriba está la barra", () => {
    const der = cajaGlobo({ x: 1360, y: 750 }, "der", 114);
    expect(der.x + der.ancho).toBe(1360 + TAM_MASCOTA);
    expect(der.y + der.alto).toBe(750 - 8);
    const izq = cajaGlobo({ x: 280, y: 120 }, "izq", 114);
    expect(globoArriba(120, 114)).toBe(false);
    expect(izq).toMatchObject({ x: 280, y: 120 + TAM_MASCOTA + 8 });
    expect(globoArriba(750, 114)).toBe(true);
  });
});

describe("el globo no insiste", () => {
  const p = { oculta: false, posicion: { lado: "der", y: 0.9 } } as const;
  it("cerrado (o ya visto) no vuelve al recargar; sí cuando llega otro cliente", () => {
    const guardado = preferenciaValida(JSON.parse(JSON.stringify({ ...p, avisado: { n: 2, dia: "2026-12-23" } })))!;
    const descartadoEn = avisadoHoy(guardado, "2026-12-23");
    expect(descartadoEn).toBe(2);
    expect(estadoMascota({ ...base, pendientes: 2, descartadoEn })).toBe("quieta");
    expect(estadoMascota({ ...base, pendientes: 3, descartadoEn })).toBe("avisando");
  });
  it("en Chats y en Revisar no sale: ahí ya está viendo quién espera", () => {
    for (const ruta of ["/panel/conversaciones", "/panel/conversaciones/00000000-0000-4000-8000-000000000001", "/panel/revisar"]) expect(yaVeQuienEspera(ruta), ruta).toBe(true);
    for (const ruta of ["/panel", "/panel/clientes", "/panel/agenda", "/panel/propiedades/nueva"]) expect(yaVeQuienEspera(ruta), ruta).toBe(false);
  });
  it("al día siguiente avisa otra vez de los que siguen esperando", () => {
    expect(avisadoHoy({ ...p, avisado: { n: 2, dia: "2026-12-22" } }, "2026-12-23")).toBe(0);
    expect(avisadoHoy(p, "2026-12-23")).toBe(0);
  });
  it("lo guardado por la versión de antes sigue sirviendo, y lo mal formado del globo no borra la posición", () => {
    expect(preferenciaValida(p)).toEqual(p);
    expect(preferenciaValida({ ...p, avisado: { n: "dos", dia: 4 } })).toEqual(p);
    expect(preferenciaValida({ ...p, avisado: { n: -3, dia: "2026-12-23" } })).toEqual(p);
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
