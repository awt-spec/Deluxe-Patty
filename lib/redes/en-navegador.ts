import { esObjeto, esTexto } from "../panel/almacen";

// Lo que "Redes sociales" y el estudio de cada casa recuerdan en el navegador (localStorage), por corredor y casa: la última
// estrategia, pauta y análisis de fotos, las últimas versiones de un post, y la imagen, el video y el texto que se dejaron a
// medias. No hay tabla para esto (sin migraciones): vive en el aparato de quien lo hizo, y la pantalla lo dice. Todo se valida
// con la misma forma que lo que llega del servidor antes de mostrarlo.

export const TIPOS_GUARDADOS = ["estrategia", "pauta", "fotos", "posts", "imagen", "video", "texto"] as const;
export type TipoGuardado = (typeof TIPOS_GUARDADOS)[number];

/** En el lugar de la casa, para lo que se hizo sin elegir una (un post suelto). */
export const SIN_CASA = "sin-casa";

const prefijo = (corredorId: string) => `redes-estratega:${corredorId}:`;
export const claveEstratega = (corredorId: string, casaId: string, tipo: TipoGuardado) => `${prefijo(corredorId)}${casaId}:${tipo}`;

/** Una fecha que de verdad se puede leer. */
export const fechaValida = (x: unknown): x is string => esTexto(x) && !Number.isNaN(Date.parse(x));

/** Guarda y dice si se pudo: en modo privado o sin espacio el navegador no deja, y la pantalla lo avisa. */
export function guardarEnNavegador(almacen: Pick<Storage, "setItem"> | null, clave: string, valor: unknown): boolean {
  if (!almacen) return false;
  try {
    almacen.setItem(clave, JSON.stringify(valor));
    return true;
  } catch {
    // Sin permiso o sin espacio: no se pierde lo que está en pantalla, solo no se recuerda.
    return false;
  }
}

export interface Guardado {
  casaId: string;
  tipo: TipoGuardado;
  fecha: string;
  clave: string;
}

/** Todo lo que este corredor tiene guardado en este navegador, lo más nuevo primero. */
export function loGuardado(almacen: Pick<Storage, "length" | "key" | "getItem"> | null, corredorId: string): Guardado[] {
  const lista: Guardado[] = [];
  const inicio = prefijo(corredorId);
  for (let i = 0; almacen && i < almacen.length; i++) {
    const clave = almacen.key(i);
    if (!clave?.startsWith(inicio)) continue;
    const [casaId, nombre, ...otros] = clave.slice(inicio.length).split(":");
    const tipo = TIPOS_GUARDADOS.find((t) => t === nombre);
    if (!casaId || !tipo || otros.length) continue;
    try {
      const v: unknown = JSON.parse(almacen.getItem(clave) ?? "");
      const ultimo: unknown = Array.isArray(v) ? v[0] : v;
      if (esObjeto(ultimo) && fechaValida(ultimo.fecha)) lista.push({ casaId, tipo, fecha: ultimo.fecha, clave });
    } catch {
      // Algo mal escrito no sale en la lista; quien lo abra lo limpia (`leerAlmacen`).
    }
  }
  return lista.sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha));
}
