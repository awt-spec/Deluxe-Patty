// Las secciones de Ajustes y su dirección (`?ver=`). Las anclas de antes (#tono, #google…) siguen llegando a la suya: el servidor
// no las recibe, así que se leen en el navegador (app/panel/ajustes/anclas.tsx).

export const VISTAS_AJUSTES = ["resumen", "asistente", "negocio", "agenda", "duenos", "consumo", "cuenta"] as const;
export type VistaAjustes = (typeof VISTAS_AJUSTES)[number];

/** null si no se pidió ninguna o no existe: en el teléfono es la lista, en la computadora el resumen. */
export const vistaAjustes = (ver: unknown): VistaAjustes | null => VISTAS_AJUSTES.find((v) => v === ver) ?? null;

export const rutaAjustes = (vista: VistaAjustes) => `/panel/ajustes?ver=${vista}`;

export function nombreVista(vista: VistaAjustes, asistente: string): string {
  return {
    resumen: "Resumen",
    asistente: `Cómo contesta ${asistente}`,
    negocio: "Tu negocio",
    agenda: "Agenda y plan del día",
    duenos: "Búsqueda de dueños",
    consumo: "Consumo del mes",
    cuenta: "Tu cuenta",
  }[vista];
}

const ANCLAS: Record<string, VistaAjustes> = { google: "resumen", "probar-whatsapp": "resumen", tono: "asistente", reglas: "asistente", energia: "consumo" };

/** "#tono" → "asistente" */
export function vistaDelAncla(ancla: string): VistaAjustes | null {
  const id = ancla.replace(/^#/, "");
  return Object.hasOwn(ANCLAS, id) ? ANCLAS[id]! : null;
}
