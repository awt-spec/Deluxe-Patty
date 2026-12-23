import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h, type ReactNode } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERIODOS_RESULTADOS, type Tipo } from "@/lib/crm/resultados";
import type { ListaDe } from "@/lib/panel/resultados-reglas";
import { baseFalsa } from "./base-falsa";
import { AHORA, CLIENTES, contacto, corredor, tablas, type Fila } from "./resultados-ejemplo";

// La pantalla entera, dibujada como en el servidor: qué enlaza cada cifra y cómo se ve el dinero.

const { sesion, listas } = vi.hoisted(() => ({ sesion: { supabase: null as unknown, corredor: null as unknown }, listas: new Set<string>() }));
vi.mock("@/lib/panel/sesion", () => ({ sesionConCorredor: async () => sesion }));
vi.mock("next/navigation", () => ({ usePathname: () => "/panel/negocio", useRouter: () => ({ push() {}, replace() {}, refresh() {} }), useSearchParams: () => new URLSearchParams(), unstable_rethrow: () => {} }));
vi.mock("@/app/panel/negocio/resultados.css", () => ({}));
vi.mock("@/lib/panel/casas-datos", () => ({ casasDe: async () => ({ casas: [], totales: {} }) }));
// La hoja solo dibuja la lista abierta: aquí basta saber cuáles puede abrir.
vi.mock("@/app/panel/negocio/listas", () => ({
  Listas: (p: { listas: ListaDe[] }) => {
    for (const l of p.listas) listas.add(l.clave);
    return null;
  },
}));
import Resultados from "@/app/panel/negocio/page";

async function dibujar(filtro: { periodo?: string; tipo?: Tipo } = {}, mas: Record<string, Fila[]> = {}): Promise<string> {
  sesion.supabase = baseFalsa(tablas(mas)).supabase;
  sesion.corredor = corredor;
  const { prelude } = await prerenderToNodeStream(h("main", null, (await Resultados({ searchParams: Promise.resolve(filtro) })) as ReactNode));
  let html = "";
  for await (const parte of prelude) html += parte;
  return html;
}
const enlaces = (html: string) => new Set([...html.matchAll(/href="#lista-([^"]+)"/g)].map((m) => m[1]!));

beforeEach(() => {
  listas.clear();
  vi.useFakeTimers({ now: AHORA, toFake: ["Date"] });
  return () => void vi.useRealTimers();
});

describe("cada cifra abre a los que cuenta", () => {
  const casos = PERIODOS_RESULTADOS.flatMap((periodo) => (["todos", "ventas", "alquileres"] as const).map((tipo) => ({ periodo, tipo })));
  it.each(casos)("$periodo, $tipo: ningún enlace queda sin su lista ni se arma una lista de más", async (filtro) => {
    const abren = enlaces(await dibujar(filtro));
    expect([...abren].filter((clave) => !listas.has(clave))).toEqual([]);
    // Las de cada anuncio se abren desde la de Encuentra24.
    expect([...listas].filter((clave) => !abren.has(clave) && !clave.startsWith("anuncio-"))).toEqual([]);
  });
});

describe("lo que falta anotar", () => {
  const leer = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const con = (cambia: (c: (typeof CLIENTES)[number]) => Partial<(typeof CLIENTES)[number]>) => ({ contactos: CLIENTES.map((c) => contacto({ ...c, ...cambia(c) })) });

  it("un cierre sin comisión se dice arriba, en su renglón y en el total: no se queda en cero sin avisar", async () => {
    const html = await dibujar({ periodo: "anio" }, con((c) => (c.id === "Carlos" || c.id === "Paola" ? { cierre_comision: null } : {})));
    const texto = leer(html);
    expect(texto).toContain("2 cierres sin tu comisión anotada");
    expect(enlaces(html).has("sin-comision") && listas.has("sin-comision")).toBe(true);
    // Los dos renglones y el total en colones, donde es el único cierre.
    expect(texto.match(/Falta la comisión/g)).toHaveLength(3);
    expect(texto).toContain("1 sin comisión anotada");
    expect(texto).not.toMatch(/₡0(?!\d)/);
  });
  it("con todo anotado no hay aviso", async () => {
    const texto = leer(await dibujar({ periodo: "anio" }, con((c) => (c.id === "Nadia" ? { motivo_perdida: "Se arrepintió" } : {}))));
    expect(texto).not.toMatch(/sin tu comisión|sin motivo/);
  });
});

describe("dólares y colones nunca pegados", () => {
  const monedas = (texto: string) => ["$", "₡"].filter((s) => texto.includes(s)).length;
  const celdas = (tabla: string, cual: "td" | "th") => [...tabla.matchAll(new RegExp(`<${cual}[^>]*>(.*?)</${cual}>`, "g"))].map((m) => m[1]!.replace(/<[^>]+>/g, "").trim());
  const tabla = (html: string, titulo: string) => html.match(new RegExp(`<table[^>]*><caption[^>]*>${titulo}.*?</table>`))![0];

  it("en las tablas cada moneda tiene su columna, con su nombre arriba", async () => {
    const html = await dibujar({ periodo: "anio" });
    const [mes, trimestre] = [tabla(html, "Comisiones mes a mes"), tabla(html, "El trimestre, por moneda")];
    expect(celdas(mes, "th").slice(0, 4)).toEqual(["Mes", "Dólares", "Colones", "Cierres"]);
    expect(celdas(trimestre, "th").slice(0, 2)).toEqual(["dólares", "colones"]);
    for (const celda of [...celdas(mes, "td"), ...celdas(trimestre, "td")]) expect(monedas(celda), celda).toBeLessThan(2);
    expect(celdas(mes, "td")).toEqual(expect.arrayContaining(["$34.400,00", "₡4.800.000,00"]));
  });
  it("fuera de las tablas van en renglones aparte o unidos por «y»", async () => {
    const html = await dibujar({ periodo: "anio" });
    const juntas = html.replace(/<!--.*?-->/g, "").split(/<[^>]+>/).filter((t) => monedas(t) > 1);
    expect(juntas.length).toBeGreaterThan(0);
    for (const t of juntas) expect(t).toMatch(/\$[\d.,]+ (al mes )?y ₡|₡[\d.,]+ (al mes )?y \$/);
    // Un elemento por moneda y cada uno en su renglón: sin el estilo saldrían "$34.400₡4.800.000".
    expect(html).toContain('<span class="u-resultados-monto">$34.400</span><span class="u-resultados-monto">₡4.800.000</span>');
  });
  it("y los estilos los separan, en computadora y en el teléfono", () => {
    const css = readFileSync(join(__dirname, "../app/panel/negocio/resultados.css"), "utf8");
    const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, cuerpo]) => ({ selector: selector!, cuerpo: cuerpo! }));
    const de = (clase: string) => reglas.filter((r) => new RegExp(`\\.${clase}(?![\\w-])`).test(r.selector));
    expect(de("u-resultados-dinero")[0]!.cuerpo).toContain("display: grid");
    const deLado = de("u-resultados-tabla-celda").flatMap((r) => [...r.cuerpo.matchAll(/padding(-inline)?: (?:\d+px )?(\d+)px/g)].map((m) => Number(m[2])));
    expect(deLado.length).toBeGreaterThan(0);
    // De cada lado: entre dos montos queda el doble.
    expect(Math.min(...deLado)).toBeGreaterThanOrEqual(6);
  });
});
