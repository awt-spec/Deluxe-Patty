import { noExisten, noExistenEnSelect } from "./columnas";
import { ID, estado, type SupabaseFalso } from "./entorno";

// La agenda en memoria con las reglas de la base que aquí importan: aplica todos los filtros, `update(...).select()` devuelve solo lo
// que cambió, dos visitas en pie no se enciman (23P01), anotar en la Historia mueve el último movimiento del cliente, y la sesión
// del corredor solo ve lo suyo y no puede escribir visitas, clientes nuevos ni Historia (42501). Las fechas salen como las devuelve
// la base ("…+00:00"), no como las escribe el código: compararlas como texto falla aquí igual que en producción, y también pedir una
// columna que las migraciones no tienen. Lee lo embebido: `sobrenombre:tabla(…)`, `columna->0`, y sus filtros, orden y límite.

type Fila = Record<string, unknown>;
type Op = "select" | "insert" | "update" | "delete";
interface Falla {
  code: string;
}

export interface Escritura {
  quien: "sesion" | "backend";
  op: Op;
  tabla: string;
  valores: Fila | Fila[];
  filas: number;
}

/** De qué columna a qué tabla. Con `varias`, las que apuntan a esta fila. */
const UNE: Record<string, Record<string, { por: string; varias?: true }>> = {
  citas: { contactos: { por: "contacto_id" }, propiedades: { por: "propiedad_id" } },
  conversaciones: { contactos: { por: "contacto_id" } },
  contactos: { citas: { por: "contacto_id", varias: true }, actividades: { por: "contacto_id", varias: true }, conversaciones: { por: "contacto_id", varias: true } },
  propiedades: { citas: { por: "propiedad_id", varias: true } },
};
interface Orden {
  c: string;
  asc: boolean;
}
/** Lo que se le pide a una tabla embebida; la llave es su ruta ("contactos.comentarios"). */
interface DeAdentro {
  filtros: ((f: Fila) => boolean)[];
  orden: Orden[];
  limite: number;
}
const TODO: Op[] = ["insert", "update", "delete"];
const ESCRIBE_LA_SESION: Record<string, Op[]> = { bloqueos_agenda: TODO, horarios_visitas: TODO, contactos: ["update"], corredores: ["update"] };
const POR_DEFECTO: Record<string, Fila> = {
  citas: { estado: "agendada", notas: null, propiedad_id: null, conversacion_id: null, recordatorio_enviado_at: null, calendario_sincronizado_at: null },
  contactos: { nombre: null, etapa: "nuevo", es_corredor: false, notas: null, busca: {}, seguimiento_fecha: null, seguimiento_nota: null, ultima_actividad_at: null },
  bloqueos_agenda: { motivo: null },
  actividades: { autor: "corredor" },
};
const enPie = (f: Fila) => f.estado === "agendada" || f.estado === "confirmada";
const esInstante = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:/.test(v);
const comparable = (v: unknown) => (esInstante(v) ? Date.parse(v) : v);
const medir = (a: unknown, b: unknown) => {
  const [x, y] = [comparable(a) as number, comparable(b) as number];
  return x < y ? -1 : x > y ? 1 : 0;
};

/** Como la guarda y la devuelve la base. */
function deLaBase(v: unknown): unknown {
  if (esInstante(v)) return new Date(v).toISOString().replace(/(\.000)?Z$/, "+00:00");
  return typeof v === "string" && /^\d\d:\d\d$/.test(v) ? `${v}:00` : v;
}
const guardar = (f: Fila): Fila => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, deLaBase(v)]));

function partir(texto: string): string[] {
  let hondo = 0;
  return [...texto].reduce<string[]>(
    (partes, c) => {
      if (c === "(") hondo++;
      if (c === ")") hondo--;
      if (c === "," && hondo === 0) partes.push("");
      else partes[partes.length - 1] += c;
      return partes;
    },
    [""],
  ).map((p) => p.trim());
}

export class BaseAgenda {
  readonly escrituras: Escritura[] = [];
  /** Consultas del backend sin su corredor_id (en `alertas` manda la clave; en `corredores`, el id). */
  readonly sinCorredor: string[] = [];
  /** Error para la próxima operación: { "insert citas": { code: "XX000" } }. */
  readonly falla: Record<string, Falla | undefined> = {};
  /** Lo que hace otra pestaña justo antes de una operación (una vez). */
  readonly antes: Record<string, (() => void) | undefined> = {};
  private cuenta = 0;

  constructor(
    readonly tablas: Record<string, Fila[]>,
    readonly corredorId: string,
  ) {
    for (const [t, filas] of Object.entries(tablas)) tablas[t] = filas.map((f) => ({ ...POR_DEFECTO[t], ...guardar(f) }));
  }

  /** Filas que ya estaban, con lo que la base pone por defecto. */
  agregar(tabla: string, ...filas: Fila[]) {
    (this.tablas[tabla] ??= []).push(...filas.map((f) => ({ ...POR_DEFECTO[tabla], ...guardar(f) })));
  }

  get sesion(): SupabaseFalso {
    return { from: (t: string) => this.consulta(t, "sesion") } as unknown as SupabaseFalso;
  }
  get backend(): SupabaseFalso {
    return {
      from: (t: string) => this.consulta(t, "backend"),
      rpc: async (nombre: string, args: { p_clave?: string }) => {
        if (nombre !== "reclamar_alerta") return { data: null, error: null };
        const alertas = (this.tablas.alertas ??= []);
        if (alertas.some((a) => a.clave === args.p_clave)) return { data: false, error: null };
        alertas.push({ clave: args.p_clave });
        return { data: true, error: null };
      },
    } as unknown as SupabaseFalso;
  }

  de(tabla: string, id: string): Fila | undefined {
    return (this.tablas[tabla] ?? []).find((f) => f.id === id);
  }
  /** La Historia de un cliente, en orden. */
  historia(contacto: string): string[] {
    return (this.tablas.actividades ?? []).filter((a) => a.contacto_id === contacto).map((a) => String(a.texto));
  }
  /** Todo lo guardado, para comparar "no cambió nada". */
  foto(): string {
    return JSON.stringify(this.tablas);
  }

  private rechazo(tabla: string, f: Fila): string | null {
    const mismo = (t: string, id: unknown) => id === null || (this.tablas[t] ?? []).some((x) => x.id === id && x.corredor_id === f.corredor_id);
    const otras = (this.tablas[tabla] ?? []).filter((x) => x.id !== f.id && x.corredor_id === f.corredor_id);
    if (tabla === "citas") {
      if (medir(f.fin, f.inicio) <= 0) return "23514";
      if (!mismo("contactos", f.contacto_id) || !mismo("propiedades", f.propiedad_id)) return "23503";
      if (enPie(f) && otras.some((x) => enPie(x) && medir(x.inicio, f.fin) < 0 && medir(x.fin, f.inicio) > 0)) return "23P01";
    }
    if (tabla === "contactos" && otras.some((x) => x.telefono === f.telefono)) return "23505";
    if (tabla === "bloqueos_agenda" && medir(f.fin, f.inicio) <= 0) return "23514";
    if (tabla === "actividades" && !(String(f.texto).length >= 1 && String(f.texto).length <= 500 && mismo("contactos", f.contacto_id))) return "23514";
    return null;
  }

  private consulta(tabla: string, quien: "sesion" | "backend") {
    const filtros: ((f: Fila) => boolean)[] = [];
    const columnas: string[] = [];
    const orden: Orden[] = [];
    const adentro = new Map<string, DeAdentro>();
    const dentroDe = (ruta: string) => adentro.get(ruta) ?? adentro.set(ruta, { filtros: [], orden: [], limite: Infinity }).get(ruta)!;
    let limite = Infinity;
    let desde = 0;
    let op: Op = "select";
    let pedido: string | null = null;
    let contar = false;
    let valores: Fila | Fila[] = {};
    const con = (c: string, prueba: (v: unknown) => boolean) => {
      const punto = c.lastIndexOf(".");
      if (punto >= 0) {
        dentroDe(c.slice(0, punto)).filtros.push((f) => prueba(f[c.slice(punto + 1)] ?? null));
        return q;
      }
      columnas.push(c);
      filtros.push((f) => prueba(f[c] ?? null));
      return q;
    };
    const ordenar = (filas: Fila[], por: Orden[]) => [...por].reverse().reduce((l, { c, asc }) => [...l].sort((a, b) => (asc ? 1 : -1) * medir(a[c], b[c])), filas);
    const elegir = (de: string, f: Fila, que: string, ruta: string): Fila =>
      Object.fromEntries(
        partir(que).map((p, i, todas) => {
          const abre = p.indexOf("(");
          const [cabeza, ...resto] = (abre < 0 ? p : p.slice(0, abre)).split(":");
          const nombre = cabeza!.split(/!|->/)[0]!;
          const [columna, paso] = (resto[0] ?? cabeza!).split("!")[0]!.split("->") as [string, string?];
          // En la base, `->0` justo antes de «)» no es la primera de la lista: es una llave que se llama "0", y sale vacía.
          const esLlave = ruta !== "" && i === todas.length - 1;
          if (abre < 0) return [nombre, (paso === undefined ? f[columna] : esLlave ? null : (f[columna] as unknown[] | undefined)?.[Number(paso)]) ?? null];
          const union = UNE[de]?.[columna];
          if (!union) throw new Error(`base-agenda: no sé unir ${de} con ${columna}`);
          const aqui = ruta ? `${ruta}.${nombre}` : nombre;
          const suyas = (this.tablas[columna] ?? []).filter((x) => (union.varias ? x[union.por] === f.id : x.id === f[union.por]) && (quien === "backend" || x.corredor_id === this.corredorId));
          const r = dentroDe(aqui);
          const salen = ordenar(suyas.filter((x) => r.filtros.every((prueba) => prueba(x))), r.orden)
            .slice(0, r.limite)
            .map((x) => elegir(columna, x, p.slice(abre + 1, -1), aqui));
          return [nombre, union.varias ? salen : (salen[0] ?? null)];
        }),
      );
    const mostrar = (f: Fila): Fila => (!pedido || pedido === "*" ? { ...f } : elegir(tabla, f, pedido, ""));
    const dueno = tabla === "corredores" ? "id" : "corredor_id";

    const correr = (): { data: Fila[] | null; error: Falla | null; count?: number } => {
      const clave = `${op} ${tabla}`;
      const otra = this.antes[clave];
      this.antes[clave] = undefined;
      otra?.();
      if (quien === "sesion" && (tabla === "alertas" || (op !== "select" && !ESCRIBE_LA_SESION[tabla]?.includes(op)))) return { data: null, error: { code: "42501" } };
      if (quien === "backend" && op !== "insert" && tabla !== "alertas" && !columnas.includes(dueno)) this.sinCorredor.push(clave);
      const falla = this.falla[clave];
      if (falla) {
        this.falla[clave] = undefined;
        return { data: null, error: falla };
      }
      const [pedidas, escritas] = [pedido && pedido !== "*" ? noExistenEnSelect(tabla, pedido) : [], op === "insert" || op === "update" ? [valores].flat().flatMap(Object.keys) : []];
      if (pedidas.length || noExisten(tabla, [...columnas, ...orden.map((o) => o.c)]).length) return { data: null, error: { code: "42703" } };
      if (noExisten(tabla, escritas).length) return { data: null, error: { code: "PGRST204" } };
      const lista = (this.tablas[tabla] ??= []);
      if (op === "insert") {
        const ahora = new Date().toISOString();
        const nuevas = [valores].flat().map((v) => guardar({ id: `90000000-0000-4000-8000-${String(++this.cuenta).padStart(12, "0")}`, created_at: ahora, ...POR_DEFECTO[tabla], ...v }));
        if (nuevas.some((f) => quien === "sesion" && f.corredor_id !== this.corredorId)) return { data: null, error: { code: "42501" } };
        const code = nuevas.map((f) => this.rechazo(tabla, f)).find(Boolean);
        if (code) return { data: null, error: { code } };
        lista.push(...nuevas);
        if (tabla === "actividades") for (const f of nuevas) Object.assign(this.de("contactos", String(f.contacto_id))!, { ultima_actividad_at: f.created_at });
        this.escrituras.push({ quien, op, tabla, valores, filas: nuevas.length });
        return { data: pedido === null ? null : nuevas.map(mostrar), error: null };
      }
      let filas = lista.filter((f) => (quien === "backend" || f[dueno] === this.corredorId) && filtros.every((p) => p(f)));
      if (op === "update") {
        const nuevos = guardar(valores as Fila);
        const code = filas.map((f) => this.rechazo(tabla, { ...f, ...nuevos })).find(Boolean);
        if (code) return { data: null, error: { code } };
        for (const f of filas) Object.assign(f, nuevos);
      }
      if (op === "delete") this.tablas[tabla] = lista.filter((f) => !filas.includes(f));
      if (op !== "select") {
        if (filas.length) this.escrituras.push({ quien, op, tabla, valores, filas: filas.length });
        return { data: pedido === null ? null : filas.map(mostrar), error: null };
      }
      // Con «tabla!inner(…)», la fila que no tiene ninguna del otro lado no sale.
      const conAlguna = partir(pedido ?? "").flatMap((p) => /^(\w+)!inner\(/.exec(p)?.[1] ?? []);
      const tiene = (v: unknown) => (Array.isArray(v) ? v.length > 0 : !!v);
      if (conAlguna.length) filas = filas.filter((f) => conAlguna.every((t) => tiene(mostrar(f)[t])));
      const total = filas.length;
      filas = ordenar(filas, orden);
      return { data: contar ? null : filas.slice(desde, desde + Math.min(limite, 1000)).map(mostrar), error: null, count: total };
    };
    const uno = async (obligatoria: boolean) => {
      const r = correr();
      return { data: r.data?.[0] ?? null, error: r.error ?? (obligatoria && !r.data?.length ? { code: "PGRST116" } : null) };
    };

    const q = {
      select: (c?: string, o?: { head?: boolean }) => ((pedido = c ?? "*"), (contar = !!o?.head), q),
      insert: (v: Fila | Fila[]) => ((op = "insert"), (valores = v), q),
      update: (v: Fila) => ((op = "update"), (valores = v), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) === 0 && typeof comparable(x) === typeof comparable(v)),
      neq: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) !== 0),
      in: (c: string, l: unknown[]) => con(c, (x) => l.includes(x)),
      is: (c: string, v: unknown) => con(c, (x) => x === v),
      not: (c: string, _op: string, v: unknown) => con(c, (x) => x !== v),
      gte: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) >= 0),
      gt: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) > 0),
      lte: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) <= 0),
      lt: (c: string, v: unknown) => con(c, (x) => x !== null && medir(x, v) < 0),
      like: (c: string, patron: string) => con(c, (x) => typeof x === "string" && x.startsWith(patron.replace(/%$/, ""))),
      order: (c: string, o?: { ascending?: boolean; referencedTable?: string }) => ((o?.referencedTable ? dentroDe(o.referencedTable).orden : orden).push({ c, asc: o?.ascending !== false }), q),
      limit: (n: number, o?: { referencedTable?: string }) => (o?.referencedTable ? (dentroDe(o.referencedTable).limite = n) : (limite = n), q),
      range: (a: number, b: number) => ((desde = a), (limite = b - a + 1), q),
      maybeSingle: () => uno(false),
      single: () => uno(true),
      then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(correr).then(ok, no),
    };
    return q;
  }
}

export const CASA_ESCAZU = "60000000-0000-4000-8000-000000000011";
export const CASA_RIO_ORO = "60000000-0000-4000-8000-000000000012";
export const PERDIDO = "20000000-0000-4000-8000-000000000003";

/** Un instante de Costa Rica: "2026-11-17T10:00". */
export const local = (iso: string) => new Date(`${iso}:00-06:00`).toISOString();

export const corredor = {
  id: ID.deluxe,
  activo: true,
  nombre_contacto: "Patricia",
  zona_horaria: "America/Costa_Rica",
  zona_base: "Lindora",
  duracion_visita_min: 60,
  margen_visitas_min: 30,
  anticipacion_min_horas: 3,
  horizonte_agenda_dias: 14,
  whatsapp_phone_number_id: "PNID",
};

/**
 * Lunes 16 de noviembre de 2026, 9:00 a. m. Trabaja de lunes a viernes de 8 a 5. Mañana martes a las 2 tiene una visita en Río Oro
 * con Marta. Laura (interesada, con chat abierto) y Darío (perdido) no tienen ninguna.
 */
export function agendaDePrueba(extra: Record<string, Fila[]> = {}): BaseAgenda {
  const deluxe = { corredor_id: ID.deluxe };
  const db = new BaseAgenda(
    {
      corredores: [{ ...corredor }, { id: ID.otro }],
      contactos: [
        { id: ID.cliente, ...deluxe, nombre: "Laura Mora", telefono: "+50688880001", etapa: "interesado", etapa_at: local("2026-11-10T08:00"), ultima_actividad_at: local("2026-11-12T08:00") },
        { id: PERDIDO, ...deluxe, nombre: "Darío Solano", telefono: "+50688880003", etapa: "perdido", etapa_at: local("2026-11-01T08:00") },
        { id: "20000000-0000-4000-8000-000000000004", ...deluxe, nombre: "Marta Ríos", telefono: "+50688880004", etapa: "visita" },
        { id: "20000000-0000-4000-8000-000000000005", ...deluxe, nombre: "Patricia", telefono: "+50688880005", es_corredor: true },
        { id: ID.clienteAjeno, corredor_id: ID.otro, nombre: "Ajeno", telefono: "+50688880002" },
      ],
      propiedades: [
        { id: CASA_ESCAZU, ...deluxe, codigo: "DP-1", titulo: "Casa en Escazú", zona: "Escazú", canton: "Escazú", estado: "activa" },
        { id: CASA_RIO_ORO, ...deluxe, codigo: "DP-2", titulo: "Casa en Río Oro", zona: "Río Oro", canton: "Santa Ana", estado: "activa" },
        { id: ID.casaAjena, corredor_id: ID.otro, codigo: "OT-1", titulo: "Casa ajena", zona: "Escazú", canton: "Escazú", estado: "activa" },
      ],
      citas: [
        { id: ID.cita, ...deluxe, contacto_id: "20000000-0000-4000-8000-000000000004", propiedad_id: CASA_RIO_ORO, inicio: local("2026-11-17T14:00"), fin: local("2026-11-17T15:00") },
        { id: ID.citaAjena, corredor_id: ID.otro, contacto_id: ID.clienteAjeno, inicio: local("2026-11-17T10:00"), fin: local("2026-11-17T11:00") },
      ],
      conversaciones: [
        { id: ID.conversacion, ...deluxe, contacto_id: ID.cliente, control: "asistente", estado: "abierta", ultimo_mensaje_cliente_at: local("2026-11-16T08:00"), updated_at: local("2026-11-16T08:00") },
        { id: ID.conversacionAjena, corredor_id: ID.otro, contacto_id: ID.clienteAjeno },
      ],
      horarios_visitas: [
        ...[1, 2, 3, 4, 5].map((d) => ({ id: `80000000-0000-4000-8000-00000000000${d}`, ...deluxe, dia_semana: d, hora_inicio: "08:00", hora_fin: "17:00" })),
        { id: "80000000-0000-4000-8000-000000000009", corredor_id: ID.otro, dia_semana: 0, hora_inicio: "08:00", hora_fin: "17:00" },
      ],
      bloqueos_agenda: [{ id: "70000000-0000-4000-8000-000000000009", corredor_id: ID.otro, inicio: local("2026-11-18T08:00"), fin: local("2026-11-18T18:00") }],
      mensajes: [],
      actividades: [],
      alertas: [],
      ...extra,
    },
    ID.deluxe,
  );
  estado.sesion = { corredor: { ...corredor }, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: db.sesion };
  estado.admin = db.backend;
  return db;
}
