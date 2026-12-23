import { AHORA, dia, hace } from "../casas-base";
import { BaseAgenda } from "./base-agenda";
import { noExisten, noExistenEnSelect } from "./columnas";
import { ID, estado, type SupabaseFalso } from "./entorno";

// La agenda en memoria (base-agenda.ts: filtros de verdad, choques, permisos, la Historia que mueve al cliente) con lo que las casas
// piden de más: los `or` de texto, `upsert` en `alertas`, que la sesión pueda cambiar la ficha de su casa y que una columna que no
// existe en las migraciones falle aquí y no en producción.

type Fila = Record<string, unknown>;
type Consulta = Record<string, (...a: unknown[]) => Consulta> & PromiseLike<{ data: Fila[] | null; error: { code: string } | null }>;

/** Lo que la sesión del corredor puede cambiar (permiso por columna). */
const DE_LA_SESION: Record<string, string[]> = {
  propiedades: ["estado", "precio", "moneda", "titulo", "zona", "canton", "operacion"],
  contactos: ["busca", "email", "etapa", "etapa_at", "motivo_perdida", "nombre", "notas", "seguimiento_fecha", "seguimiento_nota"],
};

/** `tipo.eq.oferta,texto.like."Reservó %"`: alcanza con que cumpla una. */
function cumpleAlguna(fila: Fila, texto: string): boolean {
  return [...texto.matchAll(/(\w+)\.(eq|like)\.(?:"([^"]*)"|([^,"]*))/g)].some(([, columna, op, citado, suelto]) => {
    const [tiene, pide] = [String(fila[columna!] ?? ""), citado ?? suelto ?? ""];
    return op === "like" && pide.endsWith("%") ? tiene.startsWith(pide.slice(0, -1)) : tiene === pide;
  });
}

export class BaseCasas extends BaseAgenda {
  override get sesion(): SupabaseFalso {
    return this.conCasas(super.sesion, true);
  }
  override get backend(): SupabaseFalso {
    return this.conCasas(super.backend, false);
  }

  /** El estado, el precio y la moneda de una casa. */
  casa(id: string) {
    const { estado, precio, moneda } = this.de("propiedades", id)!;
    return { estado, precio, moneda };
  }
  /** Las marcas y envíos guardados, sin los de "un toque, un envío". */
  get marcas(): string[] {
    return (this.tablas.alertas ?? []).map((a) => String(a.clave)).filter((c) => !c.startsWith("envio:"));
  }

  private conCasas(db: SupabaseFalso, sesion: boolean): SupabaseFalso {
    const from = db.from as unknown as (tabla: string) => Consulta;
    const revisar = (tabla: string, columnas: string[]) => {
      if (columnas.length) throw new Error(`${tabla} no tiene ${columnas.join(", ")}`);
    };
    const deLaTabla = (tabla: string): Consulta => {
      const q = from(tabla);
      const { select, in: enLista, update, insert } = q;
      q.select = (pedido, o) => {
        const texto = String(pedido ?? "*").replace(/,\s*mensajes\([^)]*\)/, "");
        if (texto !== "*") revisar(tabla, noExistenEnSelect(tabla, texto));
        return select!(texto, o);
      };
      q.or = (texto, o) => {
        if ((o as { referencedTable?: string } | undefined)?.referencedTable) return q;
        const llave = tabla === "alertas" ? "clave" : "id";
        return enLista!(llave, (this.tablas[tabla] ?? []).filter((f) => cumpleAlguna(f, String(texto))).map((f) => f[llave]));
      };
      q.insert = (valores) => {
        revisar(tabla, noExisten(tabla, Object.keys(Object.assign({}, ...[valores].flat() as Fila[]) as Fila)));
        return insert!(valores);
      };
      q.update = (valores) => {
        const columnas = Object.keys(valores as Fila);
        revisar(tabla, noExisten(tabla, columnas));
        const suyas = DE_LA_SESION[tabla];
        if (!sesion || !suyas) return update!(valores);
        if (columnas.some((c) => !suyas.includes(c))) this.falla[`update ${tabla}`] = { code: "42501" };
        // La base de la agenda no deja que la sesión toque las casas: se escribe por el backend, pero solo en las suyas.
        return tabla === "propiedades" ? (super.backend.from(tabla) as unknown as Consulta).update!(valores).eq!("corredor_id", this.corredorId) : update!(valores);
      };
      q.upsert = (valores) => {
        if (tabla !== "alertas" || sesion) throw new Error(`base-casas: upsert en ${tabla}`);
        const falla = this.falla["upsert alertas"];
        this.falla["upsert alertas"] = undefined;
        const fila = valores as Fila;
        if (!falla) this.tablas.alertas = [...(this.tablas.alertas ?? []).filter((a) => a.clave !== fila.clave), { ...fila }];
        return Promise.resolve({ data: null, error: falla ?? null }) as unknown as Consulta;
      };
      return q;
    };
    return { ...db, from: deLaTabla as unknown as SupabaseFalso["from"] };
  }
}

const id = (n: number) => `60000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
/** Venta, $500.000, con tres interesados, tres visitas y su anuncio puesto. */
export const CASA = ID.casa;
export const OTRA_CASA = id(21);
/** Alquiler, $1.500 al mes. */
export const APARTAMENTO = id(22);
/** Viene del sitio web. */
export const DEL_SITIO = id(23);
/** Negociando por CASA, con oferta, chat abierto y visita mañana. */
export const MARCO = ID.cliente;
/** La vio y vuelve en dos días; le escribió hace dos horas. */
export const ANA = "20000000-0000-4000-8000-000000000011";
/** Sin chat y con un recordatorio puesto; visita en tres días. */
export const LUIS = "20000000-0000-4000-8000-000000000012";
/** Ya compró OTRA_CASA. */
export const EVA = "20000000-0000-4000-8000-000000000013";
export const VISITA = { marco: ID.cita, ana: "50000000-0000-4000-8000-000000000011", luis: "50000000-0000-4000-8000-000000000012" };
export const ANUNCIO = "70000000-0000-4000-8000-000000000011";
export const PREPARADO = "70000000-0000-4000-8000-000000000012";
export const MI_NUMERO = "+50670001111";

const deluxe = { corredor_id: ID.deluxe };
const cliente = (clienteId: string, nombre: string, telefono: string, x: Fila = {}): Fila => ({
  id: clienteId,
  ...deluxe,
  nombre,
  telefono,
  email: null,
  origen: "whatsapp",
  etapa_at: hace(20),
  created_at: hace(40),
  updated_at: hace(1),
  ultima_actividad_at: hace(4),
  es_corredor: false,
  anuncio_id: null,
  motivo_perdida: null,
  oferta_monto: null,
  oferta_moneda: "USD",
  propiedad_interes_id: null,
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...x,
});
const propiedad = (casaId: string, codigo: string, titulo: string, x: Fila = {}): Fila => ({
  id: casaId,
  ...deluxe,
  codigo,
  titulo,
  tipo: "casa",
  operacion: "venta",
  estado: "activa",
  provincia: "San José",
  canton: "Escazú",
  distrito: null,
  zona: "Escazú",
  precio: 500_000,
  moneda: "USD",
  habitaciones: 3,
  banos: 2,
  m2_construccion: 250,
  m2_terreno: 400,
  descripcion: "Casa amplia con jardín, terraza techada, cocina equipada y dos parqueos bajo techo, cerca de todo.",
  amenidades: [],
  url_e24: null,
  fotos: [],
  created_at: hace(100),
  updated_at: hace(1),
  ...x,
});
const visita = (citaId: string, contacto_id: string, dias: number, x: Fila = {}): Fila => ({
  id: citaId,
  ...deluxe,
  contacto_id,
  propiedad_id: CASA,
  inicio: hace(-dias),
  fin: hace(-dias, -1),
  estado: "agendada",
  updated_at: hace(3),
  ...x,
});

/** Mediodía del miércoles 23 de diciembre de 2026 (`AHORA`). */
export function casasDePrueba({ corredor = {}, tablas = {} }: { corredor?: Fila; tablas?: Record<string, Fila[]> } = {}): BaseCasas {
  const quien = {
    id: ID.deluxe,
    slug: "deluxe",
    activo: true,
    nombre_contacto: "Patricia",
    nombre_asistente: "Patty",
    whatsapp_corredor: MI_NUMERO,
    whatsapp_phone_number_id: "PNID",
    zona_horaria: "America/Costa_Rica",
    comision_pct: 5,
    ...corredor,
  };
  const db = new BaseCasas(
    {
      corredores: [{ ...quien }, { id: ID.otro }],
      propiedades: [
        propiedad(CASA, "P-001", "Casa en Escazú"),
        propiedad(OTRA_CASA, "P-002", "Casa en Belén", { zona: "Belén", estado: "vendida", precio: 300_000 }),
        propiedad(APARTAMENTO, "P-003", "Apartamento en Rohrmoser", { tipo: "apartamento", operacion: "alquiler", precio: 1_500, zona: "Rohrmoser" }),
        propiedad(DEL_SITIO, "DP-AB12CD", "Casa en Santa Ana", { zona: "Santa Ana", precio: 700_000 }),
        propiedad(ID.casaAjena, "X-009", "Casa ajena", { corredor_id: ID.otro }),
      ],
      contactos: [
        cliente(MARCO, "Marco Solís", "+50688880001", { etapa: "negociando", propiedad_interes_id: CASA, oferta_monto: 470_000, seguimiento_fecha: dia(-1), seguimiento_nota: "Contestarle la oferta" }),
        cliente(ANA, "Ana Mora", "+50688880011", { etapa: "visita", propiedad_interes_id: CASA, email: "ana@ejemplo.test" }),
        cliente(LUIS, "Luis Solano", "+50688880012", { etapa: "interesado", propiedad_interes_id: CASA, seguimiento_fecha: dia(-5), seguimiento_nota: "Volver a llamarle" }),
        cliente(EVA, "Eva Ruiz", "+50688880013", { etapa: "cerrado", cierre_propiedad_id: OTRA_CASA, cierre_precio: 295_000, cierre_comision: 14_750, cierre_at: hace(30) }),
        cliente("20000000-0000-4000-8000-000000000019", "Patricia", MI_NUMERO, { es_corredor: true }),
        cliente(ID.clienteAjeno, "Ajeno", "+50688880002", { corredor_id: ID.otro }),
      ],
      citas: [
        visita(VISITA.marco, MARCO, 1, { estado: "confirmada" }),
        visita(VISITA.ana, ANA, 2, { calendario_sincronizado_at: hace(3) }),
        visita(VISITA.luis, LUIS, 3),
        visita("50000000-0000-4000-8000-000000000019", ANA, -6, { estado: "realizada" }),
        visita(ID.citaAjena, ID.clienteAjeno, 1, { corredor_id: ID.otro, propiedad_id: ID.casaAjena }),
      ],
      conversaciones: [
        { id: ID.conversacion, ...deluxe, contacto_id: MARCO, control: "asistente", estado: "abierta", ultimo_mensaje_cliente_at: hace(0, 1), updated_at: hace(0, 1) },
        { id: "30000000-0000-4000-8000-000000000011", ...deluxe, contacto_id: ANA, control: "asistente", estado: "abierta", ultimo_mensaje_cliente_at: hace(0, 2), updated_at: hace(0, 2) },
        { id: ID.conversacionAjena, corredor_id: ID.otro, contacto_id: ID.clienteAjeno, control: "asistente", estado: "abierta", ultimo_mensaje_cliente_at: hace(0, 1), updated_at: hace(0, 1) },
      ],
      anuncios_e24: [
        { id: ANUNCIO, ...deluxe, propiedad_id: CASA, estado: "activo", url: "https://www.encuentra24.com/costa-rica-es/1", referencia: "REF-1", publicado_en: dia(20), vence_en: dia(-10) },
        { id: PREPARADO, ...deluxe, propiedad_id: CASA, estado: "borrador", url: null, referencia: "REF-2", publicado_en: null, vence_en: null },
      ],
      leads_duenos: [],
      actividades: [],
      mensajes: [],
      alertas: [],
      ...tablas,
    },
    ID.deluxe,
  );
  estado.sesion = { corredor: quien, usuario: { id: ID.usuario, email: "patricia@ejemplo.test" }, supabase: db.sesion };
  estado.admin = db.backend;
  return db;
}

export { AHORA };
