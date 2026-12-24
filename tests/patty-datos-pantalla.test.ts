import { describe, expect, it } from "vitest";
import { datosDePantalla } from "@/lib/panel/patty-datos-pantalla";
import type { Periodo } from "@/lib/panel/periodos";
import { resultadosDe } from "@/lib/panel/resultados-datos";
import { baseFalsa } from "./base-falsa";
import { AHORA, corredor, tablas, tablasConAjeno, YO } from "./resultados-ejemplo";

// Lo que la asistente dice de una pantalla son los números de esa pantalla: se leen con lo mismo, no con cuentas parecidas.

/** El negocio de ejemplo y un cliente que llegó por el sitio web: la base no lo guarda, lo dice la visita que pidió ahí. */
const conSitio = (t = tablas()) => {
  t.actividades!.push({ id: "s1", corredor_id: YO, contacto_id: "Marco", tipo: "otro", texto: "Pidió la visita desde el sitio web.", created_at: "2026-12-01T18:00:00Z" });
  return t;
};
const decir = (ruta: string, t = conSitio()) => datosDePantalla(baseFalsa(t).supabase, corredor, ruta, AHORA);

describe("Resultados", () => {
  it.each(["anio", "todo"] as Periodo[])("dice los mismos números que la pantalla (%s): cuenta a quien ofreció antes y a quien llegó por el sitio", async (periodo) => {
    const { r } = (await resultadosDe(baseFalsa(conSitio()).supabase, corredor, { periodo, tipo: "todos", ahora: AHORA })).base;
    const t = (await decir(`/panel/negocio?periodo=${periodo}`))!;
    // Lucía ofreció y ya no tiene la oferta en su ficha: sin leer las ofertas, «Negociaron» daba uno menos.
    expect(r.pasos[2]!.perdidos.map((c) => c.nombre)).toContain("Lucía");
    expect(t).toContain(`- Hasta dónde llegan los que llegaron en ese tiempo: ${r.pasos.map((p) => `${p.nombre} ${p.n}`).join(", ")}.`);
    expect(r.origenes.map((o) => o.nombre)).toContain("Tu sitio web");
    for (const o of r.origenes) expect(t).toContain(`${o.nombre} (${o.llegaron} ${o.llegaron === 1 ? "llegó" : "llegaron"}, ${o.cerraron} ${o.cerraron === 1 ? "cerró" : "cerraron"})`);
    expect(t).toContain(`${r.cierres.filas.length} cierres`);
  });

  it("los del periodo y el tipo que se están viendo; con pocos días van también los del año", async () => {
    const titulos = async (ruta: string) => (await decir(ruta))!.split("\n").filter((l) => l.startsWith("Resultados"));
    expect(await titulos("/panel/negocio")).toEqual(["Resultados · Este mes (lo que se ve en pantalla):", "Resultados · Este año:"]);
    expect(await titulos("/panel/negocio?periodo=trimestre&tipo=alquileres")).toEqual(["Resultados · Este trimestre, solo alquileres (lo que se ve en pantalla):", "Resultados · Este año, solo alquileres:"]);
    expect(await titulos("/panel/negocio?tipo=ventas&periodo=anio_pasado")).toEqual(["Resultados · Año pasado, solo ventas (lo que se ve en pantalla):"]);
    expect(await titulos("/panel/negocio?periodo=inventado")).toEqual(["Resultados · Este mes (lo que se ve en pantalla):", "Resultados · Este año:"]);
  });

  it("nada de otro corredor entra en esos números", async () => {
    expect(await decir("/panel/negocio?periodo=anio", conSitio(tablasConAjeno()))).toBe(await decir("/panel/negocio?periodo=anio"));
  });
});
