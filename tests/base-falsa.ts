import type { SupabaseClient } from "@supabase/supabase-js";

// Una base en memoria que contesta como la de verdad: solo las columnas pedidas, los filtros (también los de lo embebido), el
// orden y el límite por fila, y lo que cada quien puede ver y escribir. Sirve para probar qué filas salen y cuáles cambian, que es
// donde fallaban las listas: con un tope común, un chat movido dejaba a los demás sin último mensaje.

type Fila = Record<string, unknown>;
type Condicion = (f: Fila) => boolean;
interface Campo {
  nombre: string;
  tabla?: string;
  pista?: string;
  inner?: boolean;
  hijos?: Campo[];
}
interface Regla {
  ruta: string[];
  filtros: Condicion[];
  orden: { columna: string; asc: boolean }[];
  limite?: number;
  desde?: number;
}

/** Cómo se unen las tablas: una fila (por su llave) o varias (las que apuntan a ella). */
const RELACIONES: Record<string, Record<string, { propia: string; ajena: string; varias?: boolean }>> = {
  conversaciones: {
    corredores: { propia: "corredor_id", ajena: "id" },
    contactos: { propia: "contacto_id", ajena: "id" },
    mensajes: { propia: "id", ajena: "conversacion_id", varias: true },
  },
  mensajes: { conversaciones: { propia: "conversacion_id", ajena: "id" } },
  contactos: {
    conversaciones: { propia: "id", ajena: "contacto_id", varias: true },
    citas: { propia: "id", ajena: "contacto_id", varias: true },
    actividades: { propia: "id", ajena: "contacto_id", varias: true },
    anuncios_e24: { propia: "anuncio_id", ajena: "id" },
    "propiedades!contactos_propiedad_interes_fk": { propia: "propiedad_interes_id", ajena: "id" },
  },
  citas: { contactos: { propia: "contacto_id", ajena: "id" }, propiedades: { propia: "propiedad_id", ajena: "id" } },
};

function partir(texto: string): string[] {
  const partes: string[] = [];
  let hondo = 0;
  let entreComillas = false;
  let actual = "";
  for (const c of texto) {
    if (c === '"') entreComillas = !entreComillas;
    if (!entreComillas && c === "(") hondo++;
    if (!entreComillas && c === ")") hondo--;
    if (c === "," && hondo === 0 && !entreComillas) {
      partes.push(actual.trim());
      actual = "";
    } else actual += c;
  }
  if (actual.trim()) partes.push(actual.trim());
  return partes;
}

function leerSeleccion(texto: string): Campo[] {
  return partir(texto).map((p) => {
    const abre = p.indexOf("(");
    if (abre < 0) return { nombre: p };
    const [alias, resto] = p.slice(0, abre).includes(":") ? p.slice(0, abre).split(":") : [null, p.slice(0, abre)];
    const [tabla, ...marcas] = resto!.split("!");
    const pista = marcas.find((m) => m !== "inner" && m !== "left");
    return { nombre: (alias ?? tabla)!.trim(), tabla: tabla!.trim(), pista, inner: marcas.includes("inner"), hijos: leerSeleccion(p.slice(abre + 1, -1)) };
  });
}

const comparable = (v: unknown) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v) : v);
function mide(a: unknown, op: string, b: unknown): boolean {
  if (a === null || a === undefined) return false;
  const [x, y] = [comparable(a), comparable(b)] as [number, number];
  return op === "gt" ? x > y : op === "gte" ? x >= y : op === "lt" ? x < y : x <= y;
}
/** Como `like` e `ilike` de Postgres: % cualquier cosa, _ un carácter, \ escapa. `ilike` ignora las mayúsculas, no las tildes. */
function parecido(valor: unknown, patron: string, modo: "u" | "iu"): boolean {
  if (valor === null || valor === undefined) return false;
  let re = "";
  for (let i = 0; i < patron.length; i++) {
    const c = patron[i]!;
    if (c === "\\" && i + 1 < patron.length) re += patron[++i]!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else re += c === "%" ? "[\\s\\S]*" : c === "_" ? "[\\s\\S]" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, modo).test(String(valor));
}

function condicion(columna: string, op: string, valor: unknown): Condicion {
  return (f) => {
    const v = f[columna] ?? null;
    switch (op) {
      case "eq":
        return v === valor;
      case "neq":
        // Como en la base: con el valor vacío, "distinto de" no es verdadero.
        return v !== null && v !== valor;
      case "is":
        return v === valor;
      case "in":
        return (valor as unknown[]).includes(v);
      case "ilike":
        return parecido(v, String(valor), "iu");
      case "like":
        return parecido(v, String(valor), "u");
      case "imatch":
        return v !== null && new RegExp(String(valor), "iu").test(String(v));
      case "gt":
      case "gte":
      case "lt":
      case "lte":
        return mide(v, op, valor);
      default:
        throw new Error(`base-falsa: no sé filtrar con ${op}`);
    }
  };
}

/** Como la base: con el valor vacío, "no está en…" tampoco es verdadero. */
const negada = (columna: string, op: string, c: Condicion): Condicion => (f) => (op === "is" || (f[columna] ?? null) !== null) && !c(f);

const sinComillas = (t: string) => (t.startsWith('"') ? t.slice(1, -1).replace(/\\(.)/g, "$1") : t);

/** `a.is.null,b.in.(x,y),and(c.eq.1,d.lt.2)`: basta con que una se cumpla. */
function leerLogica(texto: string, todas: boolean): Condicion {
  const partes = partir(texto).map((p): Condicion => {
    const grupo = /^(and|or)\(([\s\S]*)\)$/.exec(p);
    if (grupo) return leerLogica(grupo[2]!, grupo[1] === "and");
    const m = /^([a-z_0-9]+)\.(not\.)?([a-z]+)\.([\s\S]*)$/.exec(p);
    if (!m) throw new Error(`base-falsa: no entendí ${p}`);
    const [, columna, no, op, crudo] = m;
    const valor = op === "in" ? partir(crudo!.slice(1, -1)).map(sinComillas) : op === "is" ? null : sinComillas(crudo!);
    const c = condicion(columna!, op!, valor);
    return no ? negada(columna!, op!, c) : c;
  });
  return (f) => (todas ? partes.every((c) => c(f)) : partes.some((c) => c(f)));
}

export interface ConsultaHecha {
  tabla: string;
  op: "select" | "insert" | "update" | "upsert" | "delete";
  seleccion: string;
  /** "corredor_id eq x": para revisar que ninguna consulta salga sin su corredor. */
  filtros: string[];
  valores?: unknown;
}

/** Lo que la base pone sola en una fila nueva (y las columnas que quedan vacías: aquí pedir una que no existe es un error). */
const POR_DEFECTO: Record<string, Fila> = {
  conversaciones: { estado: "abierta", control: "asistente", ultimo_mensaje_cliente_at: null },
  mensajes: { tipo: "texto", contenido: null, estado_borrador: null, estado_entrega: null, accion: null, intencion: null, wa_message_id: null },
  citas: { estado: "agendada", propiedad_id: null },
  actividades: { autor: "corredor" },
  correcciones: {},
};
/** Lo que la base no acepta, para que una prueba no pase con algo que allá fallaría. */
const NO_VALE: Record<string, (f: Fila) => boolean> = {
  actividades: (f) => typeof f.texto !== "string" || f.texto.length < 1 || f.texto.length > 500,
  conversaciones: (f) => !["abierta", "escalada", "cerrada"].includes(String(f.estado)) || !["asistente", "corredor"].includes(String(f.control)),
  mensajes: (f) => f.estado_borrador !== null && !["pendiente", "aprobado", "corregido", "descartado"].includes(String(f.estado_borrador)),
};

/** Índice único de la base: un cliente no puede tener dos conversaciones sin cerrar. */
const dosAbiertas = (lista: Fila[], f: Fila) =>
  f.estado !== "cerrada" && lista.some((o) => o.id !== f.id && o.corredor_id === f.corredor_id && o.contacto_id === f.contacto_id && o.estado !== "cerrada");

export interface BaseFalsa {
  supabase: SupabaseClient;
  /** Todo lo que se pidió, también lo que se escribió, en orden. */
  consultas: ConsultaHecha[];
  /** Solo lo que cambió algo. */
  escrituras: () => ConsultaHecha[];
}

let cuenta = 0;

/**
 * `sesion`: el corredor que tiene la sesión: solo ve lo suyo, no ve `alertas` y no escribe (en estas tablas escribe el backend).
 * Sin ella es el backend, que lo ve todo. Las dos pueden compartir las mismas `tablas`. `errorEn`: tablas que no contestan.
 */
export function baseFalsa(tablas: Record<string, Fila[]>, { errorEn = [], sesion }: { errorEn?: string[]; sesion?: string } = {}): BaseFalsa {
  const consultas: ConsultaHecha[] = [];
  const vivasDe = (tabla: string) => (tablas[tabla] ?? []).filter((f) => !sesion || (tabla === "corredores" ? f.id : f.corredor_id) === sesion);

  const from = (tabla: string) => {
    const hecha: ConsultaHecha = { tabla, op: "select", seleccion: "", filtros: [] };
    consultas.push(hecha);
    const reglas: Regla[] = [];
    const regla = (ruta: string[]) => {
      let r = reglas.find((x) => x.ruta.join(".") === ruta.join("."));
      if (!r) reglas.push((r = { ruta, filtros: [], orden: [] }));
      return r;
    };
    let opciones: { count?: string; head?: boolean } = {};

    const armar = (origen: string, filas: Fila[], campos: Campo[], ruta: string[]): Fila[] => {
      const r = reglas.find((x) => x.ruta.join(".") === ruta.join("."));
      for (const c of campos) {
        // Con la misma tabla dos veces y una sin sobrenombre, la base de verdad no sabe a cuál le tocan los filtros y no pone ninguno.
        if (c.tabla === c.nombre && campos.some((o) => o !== c && o.tabla === c.tabla)) throw new Error(`base-falsa: ${c.tabla} va dos veces; ponles sobrenombre a las dos`);
      }
      const vivas = filas
        .filter((f) => (r?.filtros ?? []).every((c) => c(f)))
        .map((f) => {
          const sale: Fila = {};
          for (const c of campos) {
            if (!c.tabla) {
              if (!(c.nombre in f)) throw new Error(`base-falsa: ${origen} no trae la columna ${c.nombre}`);
              sale[c.nombre] = f[c.nombre];
              continue;
            }
            const union = RELACIONES[origen]?.[c.pista ? `${c.tabla}!${c.pista}` : c.tabla];
            if (!union) throw new Error(`base-falsa: no sé unir ${origen} con ${c.tabla}${c.pista ? `!${c.pista}` : ""}`);
            const hijas = armar(c.tabla, vivasDe(c.tabla).filter((h) => h[union.ajena] === f[union.propia]), c.hijos!, [...ruta, c.nombre]);
            if (c.inner && hijas.length === 0) return null;
            sale[c.nombre] = union.varias ? hijas : (hijas[0] ?? null);
          }
          return { f, sale };
        })
        .filter((x): x is { f: Fila; sale: Fila } => x !== null);
      for (const o of [...(r?.orden ?? [])].reverse()) {
        vivas.sort((a, b) => {
          const [x, y] = [a.f[o.columna], b.f[o.columna]] as [string | number | null, string | number | null];
          // Postgres deja los vacíos al final si sube y al principio si baja.
          if (x === null || y === null) return x === y ? 0 : (x === null) === o.asc ? 1 : -1;
          const d = comparable(x)! < comparable(y)! ? -1 : comparable(x)! > comparable(y)! ? 1 : 0;
          return o.asc ? d : -d;
        });
      }
      const desde = r?.desde ?? 0;
      return vivas.slice(desde, desde + Math.min(r?.limite ?? Infinity, ruta.length ? Infinity : 1000)).map((x) => x.sale);
    };

    const escribir = (): { data: Fila[] | null; error: { code: string } | null } => {
      const lista = (tablas[tabla] ??= []);
      const devuelve = (filas: Fila[]) => ({ data: hecha.seleccion ? armar(tabla, filas, leerSeleccion(hecha.seleccion), ["(nada)"]) : null, error: null });
      if (hecha.op === "insert" || hecha.op === "upsert") {
        const ahora = new Date().toISOString();
        const nuevas = [hecha.valores].flat().map((v): Fila => {
          const base = tabla === "alertas" ? {} : { id: `90000000-0000-4000-8000-${String(++cuenta).padStart(12, "0")}`, created_at: ahora };
          return { ...POR_DEFECTO[tabla], ...base, ...(v as Fila) };
        });
        if (nuevas.some((f) => NO_VALE[tabla]?.(f))) return { data: null, error: { code: "23514" } };
        if (tabla === "conversaciones" && nuevas.some((f) => dosAbiertas(lista, f))) return { data: null, error: { code: "23505" } };
        for (const f of nuevas) {
          const ya = tabla === "alertas" ? lista.find((x) => x.clave === f.clave) : undefined;
          if (ya && hecha.op === "insert") return { data: null, error: { code: "23505" } };
          if (ya) Object.assign(ya, f);
          else lista.push(f);
          // Disparador `actividades_ultima`: anotar algo mueve el último movimiento del cliente.
          const cliente = tabla === "actividades" && (tablas.contactos ?? []).find((c) => c.id === f.contacto_id);
          if (cliente) cliente.ultima_actividad_at = f.created_at;
        }
        return devuelve(nuevas);
      }
      const suyas = lista.filter((f) => regla([]).filtros.every((c) => c(f)));
      if (hecha.op === "delete") {
        tablas[tabla] = lista.filter((f) => !suyas.includes(f));
        return devuelve(suyas);
      }
      if (suyas.some((f) => NO_VALE[tabla]?.({ ...f, ...(hecha.valores as Fila) }))) return { data: null, error: { code: "23514" } };
      if (tabla === "conversaciones" && suyas.some((f) => dosAbiertas(lista, { ...f, ...(hecha.valores as Fila) }))) return { data: null, error: { code: "23505" } };
      for (const f of suyas) Object.assign(f, hecha.valores, tabla === "conversaciones" ? { updated_at: new Date().toISOString() } : {});
      return devuelve(suyas);
    };

    const resolver = () => {
      if (errorEn.includes(tabla)) return { data: null, error: { code: "57014", message: "tardó demasiado" }, count: null };
      if (sesion && (tabla === "alertas" || hecha.op !== "select")) return { data: null, error: { code: "42501", message: "permission denied" }, count: null };
      if (hecha.op !== "select") return { ...escribir(), count: null };
      const filas = armar(tabla, vivasDe(tabla), leerSeleccion(hecha.seleccion), []);
      return { data: opciones.head ? null : filas, error: null, count: opciones.count ? filas.length : null };
    };

    const filtrar = (op: string) => (columna: string, valor: unknown) => {
      hecha.filtros.push(`${columna} ${op} ${String(valor)}`);
      const partes = columna.split(".");
      regla(partes.slice(0, -1)).filtros.push(condicion(partes.at(-1)!, op, valor));
      return q;
    };
    const poner = (op: ConsultaHecha["op"]) => (valores?: unknown) => ((hecha.op = op), (hecha.valores = valores), q);
    const q: Record<string, unknown> = {
      select: (s: string, o: typeof opciones = {}) => ((hecha.seleccion = s), (opciones = o), q),
      insert: poner("insert"),
      update: poner("update"),
      upsert: poner("upsert"),
      delete: () => poner("delete")(),
      ...Object.fromEntries(["eq", "neq", "is", "in", "like", "ilike", "gt", "gte", "lt", "lte"].map((op) => [op, filtrar(op)])),
      filter: (columna: string, op: string, valor: unknown) => filtrar(op)(columna, valor),
      not: (columna: string, op: string, valor: unknown) => {
        regla([]).filtros.push(negada(columna, op, condicion(columna, op, op === "in" ? partir(String(valor).slice(1, -1)).map(sinComillas) : valor)));
        return q;
      },
      or: (texto: string, o: { referencedTable?: string } = {}) => (regla(o.referencedTable?.split(".") ?? []).filtros.push(leerLogica(texto, false)), q),
      order: (columna: string, o: { ascending?: boolean; referencedTable?: string } = {}) => (
        regla(o.referencedTable?.split(".") ?? []).orden.push({ columna, asc: o.ascending !== false }), q
      ),
      limit: (n: number, o: { referencedTable?: string } = {}) => ((regla(o.referencedTable?.split(".") ?? []).limite = n), q),
      range: (desde: number, hasta: number) => (Object.assign(regla([]), { desde, limite: hasta - desde + 1 }), q),
      maybeSingle: async () => {
        const r = resolver();
        return { ...r, data: r.data?.[0] ?? null };
      },
      single: async () => {
        const r = resolver();
        return { ...r, data: r.data?.[0] ?? null, error: r.error ?? (r.data?.length ? null : { code: "PGRST116" }) };
      },
      then: (ok: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve().then(resolver).then(ok, mal),
    };
    return q;
  };

  /** `reclamar_alerta` como en la base: verdadero la primera vez y otra vez cuando pasan sus minutos. */
  const rpc = async (nombre: string, args: Record<string, unknown>) => {
    if (nombre === "registrar_uso") return { data: {}, error: null };
    if (nombre !== "reclamar_alerta" || sesion) throw new Error(`base-falsa: no sé llamar a ${nombre}`);
    if (errorEn.includes("alertas")) return { data: null, error: { code: "57014", message: "tardó demasiado" } };
    const alertas = (tablas.alertas ??= []);
    const ya = alertas.find((a) => a.clave === args.p_clave);
    if (ya && Date.now() - Date.parse(String(ya.enviada_at)) < Number(args.p_minutos) * 60_000) return { data: false, error: null };
    if (ya) ya.enviada_at = new Date().toISOString();
    else alertas.push({ clave: args.p_clave, enviada_at: new Date().toISOString() });
    return { data: true, error: null };
  };

  return { supabase: { from, rpc } as unknown as SupabaseClient, consultas, escrituras: () => consultas.filter((c) => c.op !== "select") };
}
