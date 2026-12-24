import type { supabaseFalso } from "./entorno";

/** Desde aquí, leer esa tabla falla (como cuando la base no contesta); lo que se escriba en ella sigue llegando. */
export function sinLeer(cliente: ReturnType<typeof supabaseFalso>, tabla: string) {
  const falla = { data: null, error: { code: "57014" } };
  const lectura: Record<string, unknown> = {
    maybeSingle: async () => falla,
    then: (bien: (r: typeof falla) => unknown) => Promise.resolve(falla).then(bien),
  };
  for (const paso of ["eq", "in", "or", "gte", "lt", "order", "limit", "range"]) lectura[paso] = () => lectura;
  const { from } = cliente;
  cliente.from = (t: string) => {
    const consulta = from(t);
    if (t === tabla) consulta.select = () => lectura;
    return consulta;
  };
}
