import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Quién abre el micrófono. La grabadora común (lib/panel/grabadora.ts, con sus pruebas) es la que cuida que nunca quede abierto sin
// que se vea; una hecha aparte lo dejaba grabando al cerrar la pantalla mientras el navegador pedía permiso, o con dos toques seguidos.

const RAIZ = join(__dirname, "..");
const archivos = (carpeta: string): string[] =>
  readdirSync(join(RAIZ, carpeta), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(`${carpeta}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${carpeta}/${e.name}`] : []));

describe("el micrófono", () => {
  it("lo abren solo la grabadora que pasa la voz a texto y la nota de voz para un cliente", () => {
    const abren = [...archivos("app"), ...archivos("lib")].filter((a) => /\.getUserMedia\(/.test(readFileSync(join(RAIZ, a), "utf8")));
    expect(abren).toEqual(["app/panel/conversaciones/grabar-nota.ts", "lib/panel/grabadora.ts"]);
  });
});
