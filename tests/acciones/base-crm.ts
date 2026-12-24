import { noExisten, noExistenEnSelect } from "./columnas";
import { ID, Redireccion, estado, formulario, supabaseFalso, type SupabaseFalso } from "./entorno";
import type { Resultado } from "@/lib/panel/resultado";

// La base en memoria de `entorno.ts` con las reglas de Postgres que al CRM le importan: columnas que existen, las que no pueden quedar
// vacías, valores permitidos, lo que la sesión del corredor puede escribir, la Historia que mueve `ultima_actividad_at` y la función
// que une clientes. Sin ellas una consulta que la base de verdad rechaza pasaba las pruebas: así se coló `cierre_moneda: null`.

type Fila = Record<string, unknown>;

const ETAPAS = ["nuevo", "interesado", "visita", "negociando", "cerrado", "perdido"];
const ORIGENES = ["anuncio", "referido", "busqueda", "whatsapp", "otro", "correo"];
const TIPOS = ["llamada", "mensaje", "visita", "nota", "correo", "etapa", "oferta", "cierre", "otro"];
const esMoneda = (v: unknown) => v === "USD" || v === "CRC";
const hasta = (n: number) => (v: unknown) => v === null || (typeof v === "string" && v.length <= n);

const NO_VACIAS: Record<string, string[]> = {
  contactos: ["corredor_id", "telefono", "origen", "created_at", "es_corredor", "etapa", "etapa_at", "busca", "oferta_moneda", "cierre_moneda"],
  actividades: ["corredor_id", "contacto_id", "tipo", "texto", "autor", "created_at"],
  citas: ["corredor_id", "contacto_id", "inicio", "fin", "estado"],
  propiedades: ["estado"],
};
const VALE: Record<string, Record<string, (v: unknown) => boolean>> = {
  contactos: {
    etapa: (v) => ETAPAS.includes(String(v)),
    origen: (v) => ORIGENES.includes(String(v)),
    telefono: (v) => /^\+[1-9][0-9]{7,14}$/.test(String(v)),
    oferta_moneda: esMoneda,
    cierre_moneda: esMoneda,
    oferta_monto: (v) => v === null || Number(v) > 0,
    cierre_precio: (v) => v === null || Number(v) > 0,
    cierre_comision: (v) => v === null || Number(v) >= 0,
    motivo_perdida: hasta(200),
    seguimiento_nota: hasta(500),
    seguimiento_fecha: (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(String(v)),
  },
  actividades: {
    tipo: (v) => TIPOS.includes(String(v)),
    texto: (v) => typeof v === "string" && v.length >= 1 && v.length <= 500,
    autor: (v) => v === "corredor" || v === "asistente",
  },
  citas: { estado: (v) => ["agendada", "confirmada", "cancelada", "realizada", "no_asistio"].includes(String(v)) },
  propiedades: { estado: (v) => ["activa", "reservada", "vendida", "alquilada", "inactiva"].includes(String(v)) },
};
/** Lo que la sesión puede cambiar (permiso por columna). El dinero, la oferta, el teléfono y la Historia los escribe el backend. */
const DE_LA_SESION: Record<string, string[]> = {
  contactos: ["seguimiento_nota", "seguimiento_fecha", "notas", "nombre", "motivo_perdida", "etapa_at", "etapa", "email", "busca"],
  propiedades: ["estado", "titulo", "precio", "moneda", "operacion", "zona"],
};

/** El código de error que daría Postgres, o null si la escritura vale. */
function rechazo(tabla: string, valores: Fila, op: "insert" | "update", sesion: boolean): string | null {
  if (noExisten(tabla, Object.keys(valores)).length) return "PGRST204";
  if (sesion && (op === "insert" || Object.keys(valores).some((c) => !DE_LA_SESION[tabla]?.includes(c)))) return "42501";
  if (NO_VACIAS[tabla]?.some((c) => c in valores && (valores[c] === null || valores[c] === undefined))) return "23502";
  if (Object.entries(VALE[tabla] ?? {}).some(([c, vale]) => c in valores && !vale(valores[c]))) return "23514";
  return null;
}

let paso = 0;
/** Un instante como lo devuelve la base ("…+00:00", con microsegundos), distinto en cada escritura. */
const ahoraDeLaBase = () => `${new Date().toISOString().slice(0, 23)}${String(++paso % 1000).padStart(3, "0")}+00:00`;

export function comoPostgres(db: SupabaseFalso, { sesion = false } = {}): SupabaseFalso {
  const from = db.from;
  db.from = (tabla) => {
    const q = from(tabla);
    const base = { ...q };
    const filtros: ((f: Fila) => boolean)[] = [];
    let op: "select" | "insert" | "update" = "select";
    let pideFilas = false;
    /** Lo que se leyó con una columna que no existe: la base no devuelve nada. */
    let sinColumna: { data: null; error: { code: string } } | null = null;
    const frenar = (codigo: string | null) => {
      if (codigo) db.errorEn[tabla] = { code: codigo };
    };
    const tocadas = () => (op === "update" && pideFilas ? (db.tablas[tabla] ?? []).filter((f) => filtros.every((c) => c(f))) : null);
    const conFilas = (r: { data: unknown; error: unknown }, filas: Fila[] | null) => (filas && !r.error ? { ...r, data: filas } : r);

    q.eq = (c, v) => (filtros.push((f) => f[c as string] === v), base.eq!(c, v));
    q.in = (c, l) => (filtros.push((f) => (l as unknown[]).includes(f[c as string])), base.in!(c, l));
    q.select = (...a) => {
      if (op !== "select") pideFilas = true;
      if (noExistenEnSelect(tabla, String(a[0] ?? "*")).length) {
        sinColumna = { data: null, error: { code: "42703" } };
        if (op !== "select") frenar("42703");
      }
      return base.select!(...a);
    };
    q.update = (v) => {
      op = "update";
      frenar(rechazo(tabla, v as Fila, "update", sesion));
      return base.update!(tabla === "contactos" || tabla === "citas" ? { ...(v as Fila), updated_at: ahoraDeLaBase() } : v);
    };
    q.insert = (v) => {
      op = "insert";
      const fila = { ...(v as Fila) };
      if (tabla === "contactos") {
        const valores = { origen: "whatsapp", etapa: "nuevo", etapa_at: ahoraDeLaBase(), created_at: ahoraDeLaBase(), updated_at: ahoraDeLaBase(), busca: {}, es_corredor: false, oferta_moneda: "USD", cierre_moneda: "USD" };
        for (const [c, x] of Object.entries(valores)) fila[c] ??= x;
        if (db.tablas.contactos?.some((c) => c.corredor_id === fila.corredor_id && c.telefono === fila.telefono)) frenar("23505");
      }
      if (tabla === "actividades") {
        fila.autor ??= "corredor";
        fila.created_at ??= ahoraDeLaBase();
      }
      const codigo = rechazo(tabla, fila, "insert", sesion);
      frenar(codigo);
      if (tabla === "actividades" && !codigo && !db.errorEn.actividades) {
        const cliente = db.tablas.contactos?.find((c) => c.id === fila.contacto_id && c.corredor_id === fila.corredor_id);
        if (cliente) Object.assign(cliente, { ultima_actividad_at: fila.created_at, updated_at: ahoraDeLaBase() });
      }
      return base.insert!(fila);
    };
    // Copias, como lo que llega por la red: sin ellas, un cambio posterior aparecía en lo que la acción ya había leído.
    const copia = (r: { data: unknown; error: unknown }) => ({ ...r, data: structuredClone(r.data) });
    q.maybeSingle = async () => {
      if (op === "select" && sinColumna) return sinColumna;
      const filas = tocadas();
      const r = conFilas((await base.maybeSingle!()) as { data: unknown; error: unknown }, filas);
      return copia(Array.isArray(r.data) ? { ...r, data: r.data[0] ?? null } : r);
    };
    q.single = async () => (op === "select" && sinColumna) || copia((await base.single!()) as { data: unknown; error: unknown });
    q.then = ((ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => {
      if (op === "select" && sinColumna) return Promise.resolve(sinColumna).then(ok, mal);
      const filas = tocadas();
      return base.then((r) => ok(copia(conFilas(r, filas))), mal);
    }) as typeof q.then;
    return q;
  };

  const rpc = db.rpc;
  db.rpc = async (nombre, args) => {
    if (nombre !== "unir_contactos" || nombre in db.respuestasRpc) return rpc(nombre, args);
    db.rpcs.push({ nombre, args });
    const { p_corredor, p_queda, p_sale } = args as Record<string, string>;
    return { data: unirContactos(db.tablas, p_corredor!, p_queda!, p_sale!), error: null };
  };
  return db;
}

const ORDEN: Record<string, number> = { nuevo: 0, interesado: 1, visita: 2, negociando: 3, cerrado: 4, perdido: 4 };
/** `unir_contactos` tal como está en la base (supabase/migrations): lo que NO copia (el cierre, el motivo, la llegada) es el punto. */
function unirContactos(tablas: Record<string, Fila[]>, corredor: string, idQueda: string, idSale: string): boolean {
  if (idQueda === idSale) return false;
  const q = tablas.contactos?.find((c) => c.id === idQueda && c.corredor_id === corredor);
  const s = tablas.contactos?.find((c) => c.id === idSale && c.corredor_id === corredor);
  if (!q || !s) return false;
  for (const t of ["conversaciones", "citas", "actividades"]) for (const f of tablas[t] ?? []) if (f.contacto_id === idSale && f.corredor_id === corredor) f.contacto_id = idQueda;
  const deQ = ["cerrado", "perdido"].includes(String(q.etapa)) || ORDEN[String(q.etapa)]! >= ORDEN[String(s.etapa)]!;
  Object.assign(q, {
    nombre: q.nombre ?? s.nombre ?? null,
    email: q.email ?? s.email ?? null,
    notas: [q.notas, s.notas, `Otro teléfono: ${s.telefono}`].filter(Boolean).join("\n"),
    busca: { ...(s.busca as Fila), ...(q.busca as Fila) },
    seguimiento_nota: q.seguimiento_fecha ? q.seguimiento_nota : (s.seguimiento_nota ?? null),
    seguimiento_fecha: q.seguimiento_fecha ?? s.seguimiento_fecha ?? null,
    propiedad_interes_id: q.propiedad_interes_id ?? s.propiedad_interes_id ?? null,
    oferta_moneda: !q.oferta_monto && s.oferta_monto ? s.oferta_moneda : q.oferta_moneda,
    oferta_monto: q.oferta_monto ?? s.oferta_monto ?? null,
    anuncio_id: q.anuncio_id ?? s.anuncio_id ?? null,
    ...(deQ ? {} : { etapa: s.etapa, etapa_at: s.etapa_at }),
  });
  (tablas.actividades ??= []).push({
    id: `union-${tablas.actividades.length}`,
    corredor_id: corredor,
    contacto_id: idQueda,
    tipo: "nota",
    texto: `Se unió con otro cliente que era la misma persona (${s.nombre ?? s.telefono})`,
  });
  tablas.contactos = tablas.contactos!.filter((c) => c !== s);
  return true;
}

export const corredorCrm = { id: ID.deluxe, activo: true, zona_horaria: "America/Costa_Rica", comision_pct: 5, nombre_contacto: "Patricia" };

/** Un cliente con todas sus columnas, como lo devuelve la base. */
export const clienteCrm = (campos: Fila = {}): Fila => ({
  id: ID.cliente,
  corredor_id: ID.deluxe,
  nombre: "Laura Méndez",
  telefono: "+50688000001",
  email: null,
  origen: "whatsapp",
  anuncio_id: null,
  notas: null,
  es_corredor: false,
  busca: {},
  etapa: "interesado",
  etapa_at: "2026-12-01T15:00:00+00:00",
  created_at: "2026-11-20T15:00:00+00:00",
  updated_at: "2026-12-01T15:00:00+00:00",
  ultima_actividad_at: "2026-12-10T15:00:00+00:00",
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  propiedad_interes_id: null,
  oferta_monto: null,
  oferta_moneda: "USD",
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...campos,
});

/** Sesión y backend sobre las mismas filas, como en producción: la sesión con sus permisos por columna y el backend sin ellos. */
export function montarCrm(tablas: Record<string, Fila[]>, corredor: Fila = corredorCrm) {
  estado.sesion = { corredor, usuario: { id: ID.usuario, email: "patricia@ejemplo.com" }, supabase: comoPostgres(supabaseFalso(tablas), { sesion: true }) };
  estado.admin = comoPostgres(supabaseFalso(tablas));
  estado.admin.tablas = estado.sesion.supabase.tablas = tablas;
  return {
    tablas,
    cliente: (id = ID.cliente) => tablas.contactos!.find((c) => c.id === id)!,
    historia: () => (tablas.actividades ?? []).map((a) => String(a.texto).replace(/\u00a0/g, " ")),
    escrituras: () => [...estado.sesion!.supabase.escrituras, ...estado.admin.escrituras],
  };
}

/** La respuesta de la acción; una redirección cuenta como que no contestó con un Resultado. */
export async function hacer(accion: Promise<unknown>): Promise<Resultado | { redirige: string }> {
  try {
    return (await accion) as Resultado;
  } catch (e) {
    if (e instanceof Redireccion) return { redirige: decodeURIComponent(e.url) };
    throw e;
  }
}

/** Lo que manda "Deshacer" en el aviso que acaba de salir. */
export function vueltaDe(r: Resultado | { redirige: string }): FormData {
  if (!("ok" in r) || !r.ok || !r.deshacer) throw new Error(`no ofreció deshacer: ${JSON.stringify(r)}`);
  return formulario(r.deshacer);
}

/** La respuesta de todas las acciones con un cliente que no existe o es de otro corredor: no dice cuál de las dos. */
export const NO_LO_ENCONTRE = { ok: false, error: "No encontré ese cliente. Vuelve a la lista y ábrelo otra vez." };
