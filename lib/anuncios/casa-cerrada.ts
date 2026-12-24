const CERRADA: Record<string, string> = { vendida: "se vendió", alquilada: "se alquiló" };

/** "se vendió" o "se alquiló"; null si la casa sigue en oferta (o el anuncio no tiene casa). */
export const comoSeCerro = (estadoCasa: string | null | undefined): string | null => CERRADA[estadoCasa ?? ""] ?? null;
