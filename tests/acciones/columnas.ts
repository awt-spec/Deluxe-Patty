import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Las columnas de cada tabla como quedan al aplicar las migraciones en orden. Con esto la base en memoria rechaza una columna que la
// de verdad no tiene: pedir `citas.calendario_evento_id`, que se quitó, pasaba las pruebas y en la base no dejaba cancelar visitas.

const CARPETA = join(process.cwd(), "supabase/migrations");
/** Dentro de `create table`, lo que no es una columna. */
const NO_ES_COLUMNA = /^(constraint|unique|foreign|primary|check|exclude|like)$/i;

function leer(): Map<string, Set<string>> {
  const tablas = new Map<string, Set<string>>();
  const de = (tabla: string) => tablas.get(tabla) ?? tablas.set(tabla, new Set()).get(tabla)!;
  for (const archivo of readdirSync(CARPETA).filter((a) => a.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(CARPETA, archivo), "utf8").replace(/--[^\n]*/g, "");
    // En el orden en que aparecen: una columna se puede quitar y volver a poner.
    for (const [, crear, cuerpo, cambiar, cambios] of sql.matchAll(/create table (?:if not exists )?public\.(\w+)\s*\(([\s\S]*?)\n\);|alter table (?:only )?(?:if exists )?public\.(\w+)([^;]*);/gi)) {
      if (crear) for (const [, columna] of cuerpo!.matchAll(/^ {2}(\w+)\s/gm)) if (!NO_ES_COLUMNA.test(columna!)) de(crear).add(columna!);
      if (cambiar) {
        for (const [, columna] of cambios!.matchAll(/add column (?:if not exists )?(\w+)/gi)) de(cambiar).add(columna!);
        for (const [, columna] of cambios!.matchAll(/drop column (?:if exists )?(\w+)/gi)) de(cambiar).delete(columna!);
      }
    }
  }
  return tablas;
}

const TABLAS = leer();

/** Las que esa tabla no tiene. Una tabla que no está en las migraciones no se revisa. */
export const noExisten = (tabla: string, columnas: string[]): string[] => (TABLAS.has(tabla) ? columnas.filter((c) => !TABLAS.get(tabla)!.has(c)) : []);

/** Lo mismo con el texto de un `select`, también lo que pide de una tabla enlazada: "id, propiedades(titulo)". */
export function noExistenEnSelect(tabla: string, pedido: string): string[] {
  const partes = [""];
  let dentroDe = 0;
  for (const letra of pedido) {
    if (letra === "(") dentroDe++;
    if (letra === ")") dentroDe--;
    if (letra === "," && dentroDe === 0) partes.push("");
    else partes[partes.length - 1] += letra;
  }
  return partes.flatMap((parte) => {
    const [, nombre, suyas] = parte.trim().match(/^(?:\w+:)?(\w+)(?:!\w+)*(?:\(([\s\S]*)\))?/) ?? [];
    if (!nombre) return [];
    return suyas === undefined ? noExisten(tabla, [nombre]) : noExistenEnSelect(nombre, suyas);
  });
}
