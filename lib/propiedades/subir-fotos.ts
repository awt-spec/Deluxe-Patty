// Subir las fotos de una casa: cuántas caben, en qué tandas van, qué pasa con cada una y qué se dice al final. Puro: el navegador pone cómo
// se achica y cómo se sube cada foto (app/panel/propiedades/subir-fotos.tsx), así se prueba sin él. Cada foto va directo al almacén con su
// propio permiso y queda en el orden en que se eligió, aunque otra termine antes.

/** Las que caben en un pedido de permisos (pedirSubidas). */
export const POR_TANDA = 12;
/** Más a la vez deja sin memoria a un teléfono: cada foto se abre entera para achicarla. */
const A_LA_VEZ = 2;

/** `ilegible`: el aparato no la puede abrir (se pide como JPG). `fallo`: no subió, se puede reintentar. */
export type EstadoFoto = "espera" | "subiendo" | "lista" | "ilegible" | "fallo";

export interface Medios {
  pedir: (cuantas: number) => Promise<{ camino: string; token: string }[] | { error: string }>;
  /** La foto lista para subir; null si no se pudo abrir. */
  preparar: (id: number) => Promise<Blob | null>;
  /** ¿Subió? */
  subir: (camino: string, token: string, foto: Blob) => Promise<boolean>;
  registrar: (caminos: string[]) => Promise<{ error?: string; descartadas?: number }>;
  alCambiar: (id: number, estado: EstadoFoto) => void;
}

const SIN_CONEXION = "No se pudieron subir. Revisa la conexión y vuelve a intentarlo.";

async function deADos<T>(cosas: T[], hacer: (cosa: T, i: number) => Promise<void>) {
  let sigue = 0;
  const trabajar = async () => {
    for (let i = sigue++; i < cosas.length; i = sigue++) await hacer(cosas[i]!, i);
  };
  await Promise.all(Array.from({ length: Math.min(A_LA_VEZ, cosas.length) }, trabajar));
}

/** Sube las fotos por tandas. Si algo falla para todas (sin permiso, sin conexión) se detiene, dice por qué y las que faltan se pueden reintentar. */
export async function subirFotos(ids: number[], m: Medios): Promise<{ motivo: string | null; descartadas: number }> {
  let descartadas = 0;
  for (let desde = 0; desde < ids.length; desde += POR_TANDA) {
    const tanda = ids.slice(desde, desde + POR_TANDA);
    const parar = (cuales: number[], motivo: string) => {
      for (const id of cuales) m.alCambiar(id, "fallo");
      return { motivo, descartadas };
    };
    let permisos;
    try {
      permisos = await m.pedir(tanda.length);
    } catch {
      return parar(ids.slice(desde), SIN_CONEXION);
    }
    if ("error" in permisos) return parar(ids.slice(desde), permisos.error);
    const arriba = new Map<number, string>();
    await deADos(tanda, async (id, i) => {
      const permiso = permisos[i];
      m.alCambiar(id, "subiendo");
      let foto: Blob | null;
      try {
        foto = await m.preparar(id);
      } catch {
        foto = null;
      }
      if (!foto) return m.alCambiar(id, "ilegible");
      if (permiso && (await m.subir(permiso.camino, permiso.token, foto).catch(() => false))) arriba.set(id, permiso.camino);
      else m.alCambiar(id, "fallo");
    });
    const subieron = tanda.filter((id) => arriba.has(id));
    if (subieron.length === 0) continue;
    let anotadas;
    try {
      anotadas = await m.registrar(subieron.map((id) => arriba.get(id)!));
    } catch {
      return parar([...subieron, ...ids.slice(desde + POR_TANDA)], SIN_CONEXION);
    }
    if (anotadas.error) return parar([...subieron, ...ids.slice(desde + POR_TANDA)], anotadas.error);
    for (const id of subieron) m.alCambiar(id, "lista");
    descartadas += anotadas.descartadas ?? 0;
  }
  return { motivo: null, descartadas };
}

/** ¿Es una foto? El iPhone manda las suyas (HEIC) sin decir de qué tipo son. */
export const esFoto = (archivo: { type: string; name: string }): boolean => archivo.type.startsWith("image/") || /\.(?:jpe?g|png|webp|avif|gif|hei[cf])$/i.test(archivo.name);

const corto = (nombre: string) => (nombre.length > 32 ? `${nombre.slice(0, 20)}…${nombre.slice(-10)}` : nombre);

/** "«IMG_20.HEIC» no se pudo leer: mándala como JPG." Vacío si se leyeron todas. */
export function avisoIlegibles(nombres: string[]): string {
  if (nombres.length === 0) return "";
  if (nombres.length === 1) return `«${corto(nombres[0]!)}» no se pudo leer: mándala como JPG.`;
  const cuales = nombres.slice(0, 3).map((n) => `«${corto(n)}»`);
  const mas = nombres.length - cuales.length;
  return `${nombres.length} fotos no se pudieron leer (${cuales.join(", ")}${mas ? ` y ${mas} más` : ""}): mándalas como JPG.`;
}

export const avisoSinSubir = (cuantas: number): string => (cuantas === 0 ? "" : cuantas === 1 ? "1 foto no subió." : `${cuantas} fotos no subieron.`);

export const avisoNoCaben = (cuantas: number, maximo: number): string =>
  cuantas === 0 ? "" : `Una casa lleva hasta ${maximo} fotos: ${cuantas === 1 ? "1 quedó" : `${cuantas} quedaron`} por fuera.`;
