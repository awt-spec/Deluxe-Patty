import { armarCartera, type FilaCasa, type FilaCliente, type FilaVisita } from "@/lib/crm/cartera";
import { armarResultados, type Tipo } from "@/lib/crm/resultados";
import type { Corredor } from "@/lib/datos/tipos";
import type { Periodo } from "@/lib/panel/periodos";
import { loMasViejo, type Base } from "@/lib/panel/resultados-reglas";

// Un negocio chico que se revisa a mano, para las pruebas de Resultados (reglas, datos e informe). Hoy es miércoles 23 de diciembre de
// 2026, mediodía en Costa Rica. Nombres y teléfonos inventados.

export const ZONA = "America/Costa_Rica";
export const AHORA = new Date("2026-12-23T18:00:00Z");

const casa = (id: string, campos: Partial<FilaCasa> = {}): FilaCasa => ({ id, titulo: `Casa ${id}`, codigo: `C-${id}`, zona: "Escazú", precio: 400_000, moneda: "USD", operacion: "venta", estado: "activa", ...campos });
export const CASAS = [
  casa("vendida", { precio: 385_000, estado: "vendida" }),
  casa("vendida-2", { precio: 255_000, estado: "vendida" }),
  casa("vendida-crc", { precio: 98_500_000, moneda: "CRC", estado: "vendida" }),
  casa("alquilada", { precio: 3_500, operacion: "alquiler", estado: "alquilada" }),
  casa("grande", { precio: 1_250_000 }),
  casa("reservada", { precio: 185_000_000, moneda: "CRC", estado: "reservada" }),
  casa("apto", { precio: 2_800, operacion: "alquiler" }),
];

export const cliente = (id: string, campos: Partial<FilaCliente> = {}): FilaCliente => ({
  id,
  nombre: id,
  telefono: "+50688000001",
  etapa: "interesado",
  etapa_at: "2026-12-01T15:00:00Z",
  created_at: "2026-12-01T15:00:00Z",
  busca: { operacion: "venta" },
  origen: "whatsapp",
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: null,
  oferta_monto: null,
  oferta_moneda: "USD",
  propiedad_interes_id: null,
  cierre_propiedad_id: null,
  cierre_precio: null,
  cierre_comision: null,
  cierre_moneda: "USD",
  cierre_at: null,
  ...campos,
});
const cerro = (id: string, cierre_at: string, campos: Partial<FilaCliente>) => cliente(id, { etapa: "cerrado", etapa_at: cierre_at, cierre_at, ...campos });

export const CLIENTES = [
  // Diciembre: un alquiler. Llegó el 5 y cerró el 21.
  cerro("Valeria", "2026-12-21T18:00:00Z", { created_at: "2026-12-05T18:00:00Z", origen: "anuncio", busca: {}, cierre_propiedad_id: "alquilada", cierre_precio: 3_400, cierre_comision: 3_400 }),
  // 30 de noviembre a las 9 p. m. en Costa Rica: en UTC ya es diciembre.
  cerro("Esteban", "2026-12-01T03:00:00Z", { created_at: "2026-10-30T18:00:00Z", origen: "referido", cierre_propiedad_id: "vendida-2", cierre_precio: 248_000, cierre_comision: 12_400 }),
  cerro("Paola", "2026-10-15T18:00:00Z", { created_at: "2026-09-07T18:00:00Z", cierre_propiedad_id: "vendida-crc", cierre_precio: 96_000_000, cierre_comision: 4_800_000, cierre_moneda: "CRC" }),
  cerro("Carlos", "2026-08-10T18:00:00Z", { created_at: "2026-07-07T18:00:00Z", origen: "referido", cierre_propiedad_id: "vendida", cierre_precio: 372_000, cierre_comision: 18_600 }),
  cliente("Lucía", { etapa: "perdido", etapa_at: "2026-11-10T18:00:00Z", created_at: "2026-10-01T18:00:00Z", motivo_perdida: "No le alcanzó el dinero" }),
  cliente("Mario", { etapa: "perdido", etapa_at: "2026-12-10T18:00:00Z", created_at: "2026-12-02T18:00:00Z", motivo_perdida: "Ya no contesta", origen: "anuncio" }),
  cliente("Nadia", { etapa: "perdido", etapa_at: "2026-12-12T18:00:00Z", created_at: "2026-12-03T18:00:00Z" }),
  cliente("Robert", { etapa: "negociando", origen: "anuncio", propiedad_interes_id: "grande", oferta_monto: 1_100_000 }),
  cliente("Marco", { etapa: "negociando", propiedad_interes_id: "grande", oferta_monto: 1_000_000 }),
  cliente("Andrea", { etapa: "negociando", propiedad_interes_id: "reservada", oferta_monto: 172_000_000, oferta_moneda: "CRC" }),
  cliente("Sofía", { etapa: "negociando", busca: { operacion: "alquiler" }, propiedad_interes_id: "apto" }),
  cliente("Nuevo", { nombre: null, etapa: "nuevo", busca: {}, origen: null, created_at: "2026-12-22T18:00:00Z", etapa_at: "2026-12-22T18:00:00Z" }),
];

const visita = (id: string, contacto_id: string, inicio: string, estado = "realizada", propiedad_id: string | null = null): FilaVisita => ({ id, contacto_id, propiedad_id, inicio, estado });
/** De la más nueva a la más vieja, como llegan de `carteraDe`. */
export const VISITAS = [
  visita("v1", "Valeria", "2026-12-15T16:00:00Z", "realizada", "alquilada"),
  visita("v2", "Mario", "2026-12-08T16:00:00Z", "no_asistio", "grande"),
  visita("v3", "Mario", "2026-12-06T16:00:00Z"),
  visita("v4", "Esteban", "2026-11-20T16:00:00Z"),
  visita("v5", "Esteban", "2026-11-12T16:00:00Z"),
  visita("v6", "Carlos", "2026-07-20T16:00:00Z"),
];
/** De qué anuncio llegó cada uno; el de Mario ya no existe. */
export const ANUNCIO_DE = new Map([["Valeria", "a1"], ["Robert", "a2"], ["Mario", "borrado"]]);
export const ANUNCIOS = [
  { id: "a1", titulo: "Alquiler en Escazú", referencia: "R1", propiedad_id: "alquilada" },
  { id: "a2", titulo: "Casa grande con vista", referencia: "R2", propiedad_id: null },
  { id: "a3", titulo: "Nadie escribió", referencia: "R3", propiedad_id: "grande" },
];

export const cartera = (clientes = CLIENTES) => armarCartera({ clientes, casas: CASAS, visitas: VISITAS, chats: [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA });

export function base(periodo: Periodo, tipo: Tipo = "todos", clientes = CLIENTES): Base {
  const casas = new Map(CASAS.map((c) => [c.id, c]));
  const suyos = cartera(clientes);
  return {
    r: armarResultados({ clientes: suyos, casas, visitas: VISITAS, ofertas: [{ contacto_id: "Lucía" }], periodo, tipo, ahora: AHORA, zona: ZONA }),
    clientes: suyos,
    casas,
    visitas: VISITAS,
    tipo,
    ahora: AHORA,
    zona: ZONA,
    primero: loMasViejo(suyos),
  };
}

// --- El mismo negocio, como filas de la base ------------------------------------------------------------------------

export type Fila = Record<string, unknown>;
export const YO = "corredor-1";
export const corredor = { id: YO, nombre: "Deluxe Properties", nombre_contacto: "Patricia", zona_horaria: ZONA, comision_pct: 5 } as Corredor;
export const contacto = (c: FilaCliente, x: Fila = {}): Fila => ({ corredor_id: YO, es_corredor: false, anuncio_id: ANUNCIO_DE.get(c.id) ?? null, ...c, ...x });
export const tablas = (mas: Record<string, Fila[]> = {}): Record<string, Fila[]> => ({
  contactos: CLIENTES.map((c) => contacto(c)),
  propiedades: CASAS.map((c) => ({ corredor_id: YO, ...c })),
  citas: VISITAS.map((v) => ({ corredor_id: YO, fin: v.inicio, ...v })),
  conversaciones: [],
  mensajes: [],
  actividades: [{ id: "h1", corredor_id: YO, contacto_id: "Lucía", tipo: "oferta", texto: "Ofreció $300.000", created_at: "2026-10-20T18:00:00Z" }],
  anuncios_e24: ANUNCIOS.map((a) => ({ corredor_id: YO, ...a })),
  ...mas,
});
/** Lo mismo, y al lado otro corredor con los mismos nombres terminados en «Ajeno». */
export function tablasConAjeno(): Record<string, Fila[]> {
  const juntas = tablas();
  for (const [tabla, filas] of Object.entries(tablas())) {
    const suyas = filas.map((f) => ({ ...f, id: `ajeno-${String(f.id)}`, corredor_id: "otro", ...("nombre" in f && { nombre: `${String(f.nombre)} Ajeno` }), ...("titulo" in f && { titulo: `${String(f.titulo)} Ajena` }) }));
    juntas[tabla] = [...filas, ...suyas];
  }
  return juntas;
}
