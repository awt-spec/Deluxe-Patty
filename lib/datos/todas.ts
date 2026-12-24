import { ErrorDatos } from "../monitoreo/errores";

const TANDA = 1000;

/**
 * Todas las filas de una consulta: Supabase entrega hasta 1.000 por vez y no avisa que faltan. `pedir` arma la consulta de esa tanda
 * (`.range(desde, hasta)`) y tiene que ir ordenada por algo que no se repita, para que ninguna fila salga dos veces ni se quede fuera.
 */
export async function todas<T>(que: string, pedir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>): Promise<T[]> {
  const filas: T[] = [];
  for (;;) {
    const { data, error } = await pedir(filas.length, filas.length + TANDA - 1);
    if (error) throw new ErrorDatos(que, error.code, error.message);
    const tanda = (data ?? []) as T[];
    filas.push(...tanda);
    if (tanda.length < TANDA) return filas;
  }
}
