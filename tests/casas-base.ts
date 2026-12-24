import { armarCartera, type FilaCliente, type FilaUltimo, type FilaVisita } from "../lib/crm/cartera";
import { armarCasas, type Casa, type DatosCasas, type FilaActividad, type FilaAnuncio, type FilaCasaCompleta, type FilaDueno } from "../lib/crm/casas";
import { detalleDeCasa, type DetalleCasa } from "../lib/crm/casas-detalle";

// Moldes para las pruebas de las casas: filas como las de la base y los clientes armados con la cartera de verdad.

// Mediodía del miércoles 23 de diciembre en Costa Rica.
export const AHORA = new Date("2026-12-23T18:00:00Z");
export const ZONA = "America/Costa_Rica";
export const hace = (dias: number, horas = 0) => new Date(AHORA.getTime() - dias * 86_400_000 - horas * 3_600_000).toISOString();
export const dia = (dias: number) => hace(dias).slice(0, 10);

export const casa = (x: Partial<FilaCasaCompleta> = {}): FilaCasaCompleta => ({
  id: "k1",
  codigo: "P-001",
  titulo: "Casa en Escazú",
  tipo: "casa",
  operacion: "venta",
  estado: "activa",
  zona: "Escazú",
  canton: "Escazú",
  precio: 500_000,
  moneda: "USD",
  habitaciones: 3,
  banos: 2.5,
  m2_construccion: 250,
  m2_terreno: 400,
  descripcion: "Casa amplia con jardín, terraza techada, cocina equipada y dos parqueos bajo techo, cerca de todo.",
  url_e24: null,
  created_at: hace(100),
  updated_at: hace(1),
  fotos: 8,
  mejoradas: 2,
  portada: "https://ejemplo.test/1.jpg",
  ...x,
});
export const cliente = (id: string, x: Partial<FilaCliente> & { anuncio_id?: string | null } = {}): FilaCliente & { anuncio_id?: string | null } => ({
  id,
  nombre: `Cliente ${id}`,
  telefono: "+50688880001",
  etapa: "interesado",
  etapa_at: hace(20),
  created_at: hace(40),
  busca: null,
  origen: "whatsapp",
  seguimiento_fecha: null,
  seguimiento_nota: null,
  motivo_perdida: null,
  ultima_actividad_at: hace(1),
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
export const visita = (id: string, contacto_id: string, dias: number, estado: string, propiedad_id = "k1"): FilaVisita => ({
  id,
  contacto_id,
  propiedad_id,
  inicio: hace(dias),
  fin: hace(dias, -1),
  estado,
});
export const anuncio = (x: Partial<FilaAnuncio> = {}): FilaAnuncio => ({
  id: "a1",
  propiedad_id: "k1",
  estado: "activo",
  url: "https://www.encuentra24.com/costa-rica-es/1",
  referencia: "REF-1",
  publicado_en: dia(20),
  vence_en: dia(-10),
  ...x,
});

export type Entrada = {
  casas?: FilaCasaCompleta[];
  clientes?: ReturnType<typeof cliente>[];
  visitas?: FilaVisita[];
  chats?: FilaUltimo[];
  anuncios?: FilaAnuncio[];
  duenos?: FilaDueno[];
  actividades?: FilaActividad[];
} & Pick<Partial<DatosCasas>, "propuestas" | "marcas" | "conSitio">;

/** Lo que se lee de la base, con los clientes ya armados. */
export function datos(e: Entrada = {}): DatosCasas {
  const casas = e.casas ?? [casa()];
  // Como en la base: de la más nueva a la más vieja.
  const visitas = [...(e.visitas ?? [])].sort((a, b) => Date.parse(b.inicio) - Date.parse(a.inicio));
  const clientes = armarCartera({ clientes: e.clientes ?? [], casas, visitas, chats: e.chats ?? [], comisionPct: 5, zona: "America/Costa_Rica", ahora: AHORA });
  return {
    casas,
    clientes: clientes.map((c) => ({ ...c, anuncio_id: e.clientes?.find((x) => x.id === c.id)?.anuncio_id ?? null })),
    visitas,
    anuncios: e.anuncios ?? [],
    duenos: e.duenos ?? [],
    actividades: e.actividades ?? [],
    propuestas: e.propuestas,
    marcas: e.marcas,
    conSitio: e.conSitio,
    comisionPct: 5,
    ahora: AHORA,
    zona: ZONA,
  };
}
export const armar = (e: Entrada = {}): Casa[] => armarCasas(datos(e));
export const una = (e: Entrada = {}) => armar(e)[0]!;

/** La casa "k1" con todo lo suyo. */
export function detalle(e: Entrada = {}, cuando: ReadonlyMap<string, string> = new Map()): DetalleCasa {
  const d = datos(e);
  return detalleDeCasa("k1", { ...d, armadas: armarCasas(d), cuando })!;
}
