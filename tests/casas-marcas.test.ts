import { describe, expect, it } from "vitest";
import { MOTIVOS_PAUSA, claveMarca, leerMarcas, prefijoMarcas, textoPausa } from "../lib/crm/casas-marcas";

const YO = "00000000-0000-4000-8000-000000000001";
const OTRO = "00000000-0000-4000-8000-000000000002";
const K1 = "60000000-0000-4000-8000-000000000001";
const K2 = "60000000-0000-4000-8000-000000000002";

describe("por qué una casa ya no se ofrece", () => {
  it("la clave solo lleva los ids y una marca de la lista", () => {
    expect(claveMarca(YO, K1, "pausa.dueno")).toBe(`casa_marca:${YO}:${K1}:pausa.dueno`);
    expect(claveMarca(YO, K1, "cerro.otro_corredor")).toBe(`casa_marca:${YO}:${K1}:cerro.otro_corredor`);
    expect(prefijoMarcas(YO)).toBe(`casa_marca:${YO}:`);
  });

  it("lee lo que se guardó, con su fecha", () => {
    const m = leerMarcas(
      [
        { clave: claveMarca(YO, K1, "pausa.arreglos"), enviada_at: "2026-12-12T15:00:00Z" },
        { clave: claveMarca(YO, K2, "cerro.otro_corredor"), enviada_at: "2026-12-20T15:00:00Z" },
      ],
      YO,
    );
    expect(m.get(K1)).toEqual({ marca: "pausa.arreglos", desde: "2026-12-12T15:00:00Z" });
    expect(m.get(K2)).toEqual({ marca: "cerro.otro_corredor", desde: "2026-12-20T15:00:00Z" });
  });

  it("si una casa quedó con dos, gana la última", () => {
    const filas = [
      { clave: claveMarca(YO, K1, "pausa.precio"), enviada_at: "2026-12-20T15:00:00Z" },
      { clave: claveMarca(YO, K1, "pausa.dueno"), enviada_at: "2026-12-01T15:00:00Z" },
    ];
    expect(leerMarcas(filas, YO).get(K1)?.marca).toBe("pausa.precio");
    expect(leerMarcas([...filas].reverse(), YO).get(K1)?.marca).toBe("pausa.precio");
  });

  it("no toma las de otro corredor ni una marca que no conoce", () => {
    const filas = [
      { clave: claveMarca(OTRO, K1, "pausa.dueno"), enviada_at: "2026-12-20T15:00:00Z" },
      { clave: `casa_marca:${YO}:${K1}:pausa.inventado`, enviada_at: "2026-12-20T15:00:00Z" },
      { clave: `estado_portal:${YO}:${K2}:vendida`, enviada_at: "2026-12-20T15:00:00Z" },
    ];
    expect(leerMarcas(filas, YO).size).toBe(0);
  });

  it("cada motivo tiene su texto y ninguno se repite", () => {
    expect(new Set(MOTIVOS_PAUSA.map((m) => m.id)).size).toBe(MOTIVOS_PAUSA.length);
    expect(textoPausa("pausa.dueno")).toBe("El dueño la retiró");
    // "Otro motivo" no explica nada: es lo mismo que no haberlo dicho.
    expect(textoPausa("pausa.otro")).toBeNull();
    expect(textoPausa("cerro.otro_corredor")).toBeNull();
  });
});
