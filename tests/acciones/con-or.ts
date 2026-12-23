import type { SupabaseFalso } from "./entorno";

/** La sesión, con `or`: la base en memoria no lo conoce, así que se aplica a lo que salió, con la misma frase que recibiría PostgREST. */
export function conOr(sesion: SupabaseFalso): SupabaseFalso {
  type Fila = Record<string, unknown>;
  type Consulta = Record<string, (...a: unknown[]) => unknown> & PromiseLike<{ data: Fila[] | null }>;
  const envolver = (q: Consulta, pasa: (f: Fila) => boolean): Consulta =>
    new Proxy(q, {
      get(_, nombre: string) {
        if (nombre === "or")
          return (frase: string) => {
            const partes = [...frase.matchAll(/(\w+)\.in\.\(([^)]*)\)/g)].map(([, columna, lista]) => ({ columna: columna!, lista: lista!.split(",") }));
            return envolver(q, (f) => pasa(f) && partes.some((p) => p.lista.includes(String(f[p.columna]))));
          };
        if (nombre === "then") return (ok: (r: { data: Fila[] | null }) => unknown, no?: (e: unknown) => unknown) => q.then((r) => ok({ ...r, data: r.data?.filter(pasa) ?? null }), no);
        return (...a: unknown[]) => (nombre.endsWith("ingle") ? q[nombre]!(...a) : (q[nombre]!(...a), envolver(q, pasa)));
      },
    });
  return { from: (t: string) => envolver((sesion as unknown as { from: (t: string) => Consulta }).from(t), () => true) } as unknown as SupabaseFalso;
}
