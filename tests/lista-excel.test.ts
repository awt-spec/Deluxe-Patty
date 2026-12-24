import { describe, expect, it } from "vitest";
import { listaExcel, respuestaExcel } from "@/lib/panel/lista-excel";

describe("lista para Excel", () => {
  it("separa por punto y coma, con la marca para las tildes", () => {
    expect(listaExcel(["Cliente", "Casa"], [["Sofía", "Villa en Escazú"]])).toBe("\uFEFFCliente;Casa\r\nSofía;Villa en Escazú\r\n");
  });
  it("lo vacío queda vacío y el cero no", () => {
    expect(listaExcel(["a", "b", "c", "d"], [[null, undefined, "", 0]])).toBe("\uFEFFa;b;c;d\r\n;;;0\r\n");
  });
  it("encierra lo que traiga punto y coma, comillas o renglones", () => {
    expect(listaExcel(["a", "b", "c"], [["uno; dos", 'dijo "sí"', "uno\r\ndos"]])).toBe('\uFEFFa;b;c\r\n"uno; dos";"dijo ""sí""";"uno\ndos"\r\n');
  });
  it("un texto que parece fórmula no se ejecuta", () => {
    const [, fila] = listaExcel(["a", "b", "c", "d"], [["=HYPERLINK(1)", "+SUMA(1)", "@nombre", "-1+cmd|' /C calc'!A0"]]).split("\r\n");
    expect(fila).toBe("'=HYPERLINK(1);'+SUMA(1);'@nombre;'-1+cmd|' /C calc'!A0");
  });
  it("los teléfonos y los números negativos quedan como están", () => {
    expect(listaExcel(["t", "n"], [["+506 8800 0004", -5]])).toContain("+506 8800 0004;-5");
  });
  it("se baja con su nombre y no se guarda en el camino", () => {
    const r = respuestaExcel("Visitas: diciembre/2026 de Sofía", "x");
    expect(r.headers.get("Content-Disposition")).toBe(`attachment; filename="Visitas diciembre 2026 de Sofia.csv"; filename*=UTF-8''Visitas%20diciembre%202026%20de%20Sof%C3%ADa.csv`);
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("Content-Type")).toContain("text/csv");
  });
});
