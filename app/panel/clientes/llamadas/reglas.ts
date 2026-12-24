// La ronda de llamadas: a quién le toca y cómo va. Puro.

/** Contestó, no contestó, se dejó para otro día o se saltó sin anotar nada. */
export type ComoFue = "contesto" | "no" | "otro" | "salto";
export type Hechos = Record<string, ComoFue>;

const resuelto = (h: Hechos, id: string) => !!h[id] && h[id] !== "salto";

/** El siguiente que falta después de ese y, si no queda, los que se saltaron o quedaron atrás. null: ya no falta nadie. */
export function quienSigue(cola: string[], hechos: Hechos, desde: string): string | null {
  const i = cola.indexOf(desde);
  const enOrden = [...cola.slice(i + 1), ...cola.slice(0, i)];
  // Los que no se han visto van antes que los que se saltaron a propósito.
  return enOrden.find((id) => !hechos[id]) ?? enOrden.find((id) => hechos[id] === "salto") ?? null;
}

/** Con quién iba (`va`, de la dirección) al volver de su ficha o de su chat; si ya no le toca, con el primero. */
export const porDondeIba = (cola: string[], va: string | null): string | null => (va && cola.includes(va) ? va : (cola[0] ?? null));

export interface ComoVa {
  total: number;
  /** Resueltos: contestaron, no contestaron o quedaron para otro día. */
  hechos: number;
  faltan: number;
  contestaron: number;
  noContestaron: number;
  otroDia: number;
}

export function comoVa(cola: string[], hechos: Hechos): ComoVa {
  const cuantos = (que: ComoFue) => cola.filter((id) => hechos[id] === que).length;
  const listos = cola.filter((id) => resuelto(hechos, id)).length;
  return { total: cola.length, hechos: listos, faltan: cola.length - listos, contestaron: cuantos("contesto"), noContestaron: cuantos("no"), otroDia: cuantos("otro") };
}

/** «3 contestaron, 1 no contestó y 2 quedaron para otro día». */
export function fraseDeLaRonda(r: ComoVa): string {
  const partes = [
    r.contestaron > 0 && `${r.contestaron} ${r.contestaron === 1 ? "contestó" : "contestaron"}`,
    r.noContestaron > 0 && `${r.noContestaron} no ${r.noContestaron === 1 ? "contestó" : "contestaron"}`,
    r.otroDia > 0 && `${r.otroDia} ${r.otroDia === 1 ? "quedó" : "quedaron"} para otro día`,
  ].filter((p): p is string => !!p);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : (partes[0] ?? "");
}
