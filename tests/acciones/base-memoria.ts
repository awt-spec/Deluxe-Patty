import type { SupabaseFalso } from "./entorno";

// Una base en memoria que escribe como la de verdad, para probar lo que solo falla con dos pestañas abiertas: aplica todos los
// filtros, `update(...).select()` devuelve solo las filas que cambió, los valores únicos chocan con 23505, y la sesión del corredor
// solo ve lo suyo y solo escribe donde la base la deja (las políticas y permisos reales). `sesion` es el navegador del corredor;
// `backend`, el cliente que se salta RLS: de ese se anota si alguna consulta salió sin su corredor_id.

type Fila = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "delete";
type Falla = { code?: string; message?: string };

const UNICOS: Record<string, { columnas: string[]; donde?: (f: Fila) => boolean }[]> = {
  propiedades: [{ columnas: ["corredor_id", "codigo"] }],
  leads_duenos: [{ columnas: ["corredor_id", "e24_id"] }],
  corredores_bloqueados: [{ columnas: ["corredor_id", "telefono"] }, { columnas: ["corredor_id", "anunciante_e24_id"] }],
  anuncios_e24: [
    { columnas: ["corredor_id", "e24_id"] },
    { columnas: ["corredor_id", "propiedad_id"], donde: (f) => f.estado === "borrador" },
  ],
};

/** Lo que la sesión puede escribir; en las demás tablas solo lee, y `alertas` ni la ve. */
const ESCRIBE_SESION: Record<string, Op[]> = {
  leads_duenos: ["insert", "update", "delete"],
  corredores_bloqueados: ["insert", "update", "delete"],
  propiedades: ["insert", "update"],
};

/** De las casas, la sesión solo escribe la ficha: las fotos las pone el backend. */
const COLUMNAS_SESION: Record<string, Set<string>> = {
  propiedades: new Set(
    "amenidades banos canton codigo corredor_id descripcion distrito estado habitaciones m2_construccion m2_terreno moneda operacion precio provincia tipo titulo url_e24 zona".split(" "),
  ),
};

const RELACIONES: Record<string, Record<string, string>> = {
  anuncios_e24: { propiedades: "propiedad_id" },
  mensajes: { conversaciones: "conversacion_id" },
};

/** Condiciones de la tabla: una fila que no las cumple no entra (23514). */
const CUMPLE: Record<string, (f: Fila) => boolean> = {
  anuncios_e24: (f) => f.estado === "borrador" || (!!f.e24_id && !!f.url),
};

const POR_DEFECTO: Record<string, Fila> = {
  propiedades: { fotos: [], amenidades: [], provincia: null, canton: null, distrito: null },
  corredores_bloqueados: { nombre: null, telefono: null, empresa: null, anunciante_e24_id: null },
};

function partir(texto: string): string[] {
  const partes: string[] = [];
  let hondo = 0;
  let actual = "";
  for (const c of texto) {
    if (c === "(") hondo++;
    if (c === ")") hondo--;
    if (c === "," && hondo === 0) {
      partes.push(actual.trim());
      actual = "";
    } else actual += c;
  }
  if (actual.trim()) partes.push(actual.trim());
  return partes;
}

const medir = (a: unknown, b: unknown): number => {
  const v = (x: unknown) => (typeof x === "string" && /^\d{4}-\d\d-\d\dT/.test(x) ? Date.parse(x) : x);
  const [x, y] = [v(a) as number, v(b) as number];
  return x < y ? -1 : x > y ? 1 : 0;
};

const parecido = (v: unknown, patron: string) =>
  v !== null && v !== undefined && new RegExp(`^${patron.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, "[\\s\\S]*")}$`, "i").test(String(v));

export class BaseMemoria {
  /** Consultas del backend que no llevaron corredor_id (en `alertas` manda la clave). */
  readonly sinCorredor: string[] = [];
  /** Escrituras que sí salieron, en orden: "update leads_duenos". */
  readonly escrituras: string[] = [];
  /** Error para la próxima operación: { "insert propiedades": { code: "23505" } }. */
  readonly falla: Record<string, Falla | undefined> = {};
  /** Lo que hace otra pestaña justo antes de una operación (una vez). */
  readonly antes: Record<string, (() => void) | undefined> = {};
  private reloj = Date.parse("2026-12-23T18:00:00Z");
  private cuenta = 0;

  constructor(
    readonly tablas: Record<string, Fila[]>,
    private readonly corredorId: string,
  ) {}

  get sesion(): SupabaseFalso {
    return { from: (t: string) => this.consulta(t, true) } as unknown as SupabaseFalso;
  }

  get backend(): SupabaseFalso {
    return {
      from: (t: string) => this.consulta(t, false),
      rpc: async (nombre: string, args: { p_clave: string }) => {
        if (nombre !== "reclamar_alerta") return { data: null, error: null };
        const alertas = (this.tablas.alertas ??= []);
        if (alertas.some((a) => a.clave === args.p_clave)) return { data: false, error: null };
        alertas.push({ clave: args.p_clave });
        return { data: true, error: null };
      },
    } as unknown as SupabaseFalso;
  }

  /** Todo lo guardado, para comparar "no cambió nada". */
  foto(): string {
    return JSON.stringify(this.tablas);
  }

  private ahora(): string {
    return new Date((this.reloj += 1000)).toISOString();
  }

  private choca(tabla: string, fila: Fila): boolean {
    return (UNICOS[tabla] ?? []).some(
      ({ columnas, donde }) =>
        (!donde || donde(fila)) &&
        columnas.every((c) => fila[c] !== null && fila[c] !== undefined) &&
        (this.tablas[tabla] ?? []).some((f) => f !== fila && f.id !== fila.id && (!donde || donde(f)) && columnas.every((c) => f[c] === fila[c])),
    );
  }

  private consulta(tabla: string, sesion: boolean) {
    const filtros: ((f: Fila) => boolean)[] = [];
    const columnas: string[] = [];
    const orden: { c: string; asc: boolean }[] = [];
    let [desde, hasta] = [0, 1000];
    let op: Op = "select";
    let pedido: string | null = null;
    let valores: Fila | Fila[] = {};
    const con = (c: string, prueba: (v: unknown) => boolean) => {
      columnas.push(c);
      filtros.push((f) => prueba(c.split(".").reduce<unknown>((x, k) => (x as Fila | null)?.[k], f) ?? null));
      return q;
    };

    const mostrar = (f: Fila): Fila =>
      !pedido || pedido === "*"
        ? { ...f }
        : Object.fromEntries(
            partir(pedido).map((p) => {
              const abre = p.indexOf("(");
              if (abre < 0) return [p, f[p] ?? null];
              const nombre = p.slice(0, abre).split("!")[0]!;
              const otra = (this.tablas[nombre] ?? []).find((x) => x.id === f[RELACIONES[tabla]?.[nombre] ?? ""]);
              return [nombre, otra ? Object.fromEntries(partir(p.slice(abre + 1, -1)).map((c) => [c, otra[c] ?? null])) : null];
            }),
          );

    const correr = (): { data: Fila[] | null; error: Falla | null } => {
      const clave = `${op} ${tabla}`;
      const otra = this.antes[clave];
      if (otra) {
        this.antes[clave] = undefined;
        otra();
      }
      const escritas = op === "insert" || op === "update" ? [valores].flat().flatMap(Object.keys) : [];
      const prohibido = tabla === "alertas" || (op !== "select" && !ESCRIBE_SESION[tabla]?.includes(op)) || escritas.some((c) => COLUMNAS_SESION[tabla]?.has(c) === false);
      if (sesion && prohibido) return { data: null, error: { code: "42501", message: "permission denied" } };
      const falla = this.falla[clave];
      if (falla) {
        this.falla[clave] = undefined;
        return { data: null, error: falla };
      }
      const lista = (this.tablas[tabla] ??= []);
      if (op === "insert") {
        const nuevas = (Array.isArray(valores) ? valores : [valores]).map((v): Fila => {
          const t = this.ahora();
          const id = `90000000-0000-4000-8000-${String(++this.cuenta).padStart(12, "0")}`;
          return { id, ...POR_DEFECTO[tabla], created_at: t, updated_at: t, ...v };
        });
        if (sesion && nuevas.some((f) => f.corredor_id !== this.corredorId)) return { data: null, error: { code: "42501" } };
        if (!sesion && nuevas.some((f) => !f.corredor_id) && tabla !== "alertas") this.sinCorredor.push(clave);
        if (nuevas.some((f) => CUMPLE[tabla]?.(f) === false)) return { data: null, error: { code: "23514" } };
        if (nuevas.some((f) => this.choca(tabla, f))) return { data: null, error: { code: "23505" } };
        lista.push(...nuevas);
        this.escrituras.push(clave);
        return { data: pedido === null ? null : nuevas.map(mostrar), error: null };
      }
      if (!sesion && !columnas.includes("corredor_id") && tabla !== "alertas") this.sinCorredor.push(clave);
      let filas = lista.filter((f) => (!sesion || f.corredor_id === this.corredorId) && filtros.every((p) => p(f)));
      if (op === "update") {
        const cambiadas = filas.map((f) => ({ ...f, ...(valores as Fila), updated_at: this.ahora() }));
        if (cambiadas.some((f) => CUMPLE[tabla]?.(f) === false)) return { data: null, error: { code: "23514" } };
        if (cambiadas.some((f) => this.choca(tabla, f))) return { data: null, error: { code: "23505" } };
        filas.forEach((f, i) => Object.assign(f, cambiadas[i]));
        if (filas.length) this.escrituras.push(clave);
        return { data: pedido === null ? null : filas.map(mostrar), error: null };
      }
      if (op === "delete") {
        this.tablas[tabla] = lista.filter((f) => !filas.includes(f));
        if (filas.length) this.escrituras.push(clave);
        return { data: pedido === null ? null : filas.map(mostrar), error: null };
      }
      for (const { c, asc } of [...orden].reverse()) filas = [...filas].sort((a, b) => (asc ? 1 : -1) * medir(a[c], b[c]));
      return { data: filas.slice(desde, hasta).map(mostrar), error: null };
    };

    const q = {
      select: (c?: string) => ((pedido = c ?? "*"), q),
      insert: (v: Fila | Fila[]) => ((op = "insert"), (valores = v), q),
      update: (v: Fila) => ((op = "update"), (valores = v), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => con(c, (x) => x === v),
      // Como en la base: con el valor vacío, "distinto de" no es verdadero.
      neq: (c: string, v: unknown) => con(c, (x) => x !== null && x !== v),
      in: (c: string, l: unknown[]) => con(c, (x) => l.includes(x)),
      is: (c: string, v: unknown) => con(c, (x) => x === v),
      not: (c: string, _op: string, v: unknown) => con(c, (x) => x !== v),
      gte: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) >= 0),
      gt: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) > 0),
      lte: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) <= 0),
      lt: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) < 0),
      ilike: (c: string, v: string) => con(c, (x) => parecido(x, v)),
      // Solo `columna.eq.valor` separados por coma: lo que se usa.
      or: (o: string) => {
        const partes = o.split(",").map((p) => p.split(".eq.") as [string, string]);
        filtros.push((f) => partes.some(([c, v]) => String(f[c]) === v));
        return q;
      },
      order: (c: string, o?: { ascending?: boolean }) => (orden.push({ c, asc: o?.ascending !== false }), q),
      range: (a: number, b: number) => ((desde = a), (hasta = b + 1), q),
      limit: (n: number) => ((hasta = desde + n), q),
      maybeSingle: async () => {
        const r = correr();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      single: async () => {
        const r = correr();
        return { data: r.data?.[0] ?? null, error: r.error ?? (r.data?.length ? null : { code: "PGRST116" }) };
      },
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(correr).then(ok, no),
    };
    return q;
  }
}
