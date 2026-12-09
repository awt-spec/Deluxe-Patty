import { describe, expect, it } from "vitest";
import { miniatura } from "@/lib/fotos/miniatura";

const BASE = "https://abcd1234.supabase.co/storage/v1";

describe("miniatura", () => {
  it("reescribe una foto pública del Storage a render/image", () => {
    const r = new URL(miniatura(`${BASE}/object/public/fotos/c1/p1/originales/a.jpg`));
    expect(r.pathname).toBe("/storage/v1/render/image/public/fotos/c1/p1/originales/a.jpg");
    expect(r.searchParams.get("width")).toBe("480");
    expect(r.searchParams.get("quality")).toBe("70");
    expect(r.searchParams.get("resize")).toBe("contain");
  });

  it("usa el ancho pedido, acotado", () => {
    expect(new URL(miniatura(`${BASE}/object/public/fotos/a.jpg`, 160)).searchParams.get("width")).toBe("160");
    expect(new URL(miniatura(`${BASE}/object/public/fotos/a.jpg`, 99999)).searchParams.get("width")).toBe("2000");
    expect(new URL(miniatura(`${BASE}/object/public/fotos/a.jpg`, Number.NaN)).searchParams.get("width")).toBe("480");
  });

  it("conserva una consulta existente sin duplicar el ancho", () => {
    const r = new URL(miniatura(`${BASE}/object/public/fotos/a.jpg?v=3&width=900`));
    expect(r.searchParams.get("v")).toBe("3");
    expect(r.searchParams.getAll("width")).toEqual(["480"]);
  });

  it("deja igual lo que no es Storage público de Supabase", () => {
    const otras = [
      "https://photos.encuentra24.com/x/a.jpg",
      `${BASE}/render/image/public/fotos/a.jpg?width=300`,
      `${BASE}/object/sign/fotos/a.jpg?token=abc`,
      "http://abcd1234.supabase.co/storage/v1/object/public/fotos/a.jpg",
      "https://supabase.co.evil.com/storage/v1/object/public/fotos/a.jpg",
      "https://evil.com/?https://x.supabase.co/storage/v1/object/public/fotos/a.jpg",
      "https://abcd1234.supabase.co:8443/storage/v1/object/public/fotos/a.jpg",
      "blob:https://app.example/123",
      "/marca/deluxe/logo",
      "no es una url",
    ];
    for (const u of otras) expect(miniatura(u)).toBe(u);
  });

  it("sin dirección devuelve texto vacío", () => {
    expect(miniatura(null)).toBe("");
    expect(miniatura(undefined)).toBe("");
  });
});
