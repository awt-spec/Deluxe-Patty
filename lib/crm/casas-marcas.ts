// Por qué una casa ya no se ofrece: el motivo que se elige al pausarla y si la cerró otro corredor (sin eso, el panel seguiría
// pidiendo anotar una venta que no es de ella). Puro; lo lee y lo escribe lib/panel/marcas-de-casas.ts.
//
// `propiedades` no tiene dónde guardarlo, así que vive en `alertas` sin migración, como el estado del portal
// (lib/sitio/marcas-de-estado.ts): una fila sin vencimiento, con la marca dentro de la clave y la fecha en `enviada_at`. La marca
// sale siempre de estas listas, nunca de algo escrito a mano: `alertas` no es lugar para textos de nadie.

export const MOTIVOS_PAUSA = [
  { id: "dueno", texto: "El dueño la retiró" },
  { id: "arreglos", texto: "Está en arreglos" },
  { id: "precio", texto: "Se está revisando el precio" },
  { id: "completar", texto: "Le faltan fotos o datos" },
  { id: "otro_corredor", texto: "La lleva otro corredor" },
  { id: "otro", texto: "Otro motivo" },
] as const;
export type MotivoPausa = (typeof MOTIVOS_PAUSA)[number]["id"];

export type MarcaCasa = `pausa.${MotivoPausa}` | "cerro.otro_corredor";
export const MARCAS_CASA: readonly MarcaCasa[] = [...MOTIVOS_PAUSA.map((m) => `pausa.${m.id}` as const), "cerro.otro_corredor"];

export interface MarcaDeCasa {
  marca: MarcaCasa;
  /** Cuándo se puso. */
  desde: string;
}

export const prefijoMarcas = (corredorId: string) => `casa_marca:${corredorId}:`;
export const claveMarca = (corredorId: string, casaId: string, marca: MarcaCasa) => `${prefijoMarcas(corredorId)}${casaId}:${marca}`;

/** De las filas de `alertas`, la marca de cada casa de ESTE corredor. Si quedaron dos (no se pudo borrar la vieja), gana la última. */
export function leerMarcas(filas: { clave: string; enviada_at: string }[], corredorId: string): Map<string, MarcaDeCasa> {
  const prefijo = prefijoMarcas(corredorId);
  const marcas = new Map<string, MarcaDeCasa>();
  for (const { clave, enviada_at } of [...filas].sort((a, b) => Date.parse(a.enviada_at) - Date.parse(b.enviada_at))) {
    if (!clave.startsWith(prefijo)) continue;
    const [casaId, valor] = clave.slice(prefijo.length).split(":");
    const marca = MARCAS_CASA.find((m) => m === valor);
    if (casaId && marca) marcas.set(casaId, { marca, desde: enviada_at });
  }
  return marcas;
}

/** "El dueño la retiró". null si no es una pausa o si el motivo no explica nada ("Otro motivo"). */
export function textoPausa(marca: MarcaCasa): string | null {
  const motivo = MOTIVOS_PAUSA.find((m) => marca === `pausa.${m.id}`);
  return motivo && motivo.id !== "otro" ? motivo.texto : null;
}
