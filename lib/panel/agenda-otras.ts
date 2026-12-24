import { coincide, paraBuscar } from "./formato-panel";

// En qué otra pestaña de «Todas» está lo que se escribió en el buscador. Aparte de agenda-vista.ts: esto se mira en el navegador, a cada letra.

export interface OtraPestana {
  nombre: string;
  href: string;
  /** Con qué se encuentra cada una, su zona y si también sale en la pestaña abierta. */
  visitas: { texto: string; zona: string | null; aqui: boolean }[];
}

/** Las que tienen algo más que la abierta, con cuántas salen al abrirlas. */
export function dondeMasEsta<T extends Pick<OtraPestana, "visitas">>(otras: T[], q: string, zona: string | null): (T & { cuantas: number })[] {
  if (!paraBuscar(q)) return [];
  return otras.flatMap((otra) => {
    const suyas = otra.visitas.filter((v) => (!zona || v.zona === zona) && coincide(v.texto, q));
    return suyas.some((v) => !v.aqui) ? [{ ...otra, cuantas: suyas.length }] : [];
  });
}
