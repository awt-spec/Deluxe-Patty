/** Dos toques seguidos en el mismo lugar son uno: el segundo cae sobre lo que acaba de salir ahí, sin que nadie lo pidiera. */
export const DOS_TOQUES_MS = 500;

export const recien = (desde: number) => Date.now() - desde < DOS_TOQUES_MS;
