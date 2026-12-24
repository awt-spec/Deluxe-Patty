import type { SupabaseClient } from "@supabase/supabase-js";
import { telefonoBonito } from "../crm/perfil";
import { lugarDeAnuncio, operacionDeAnuncio } from "./duenos-llamar";

// Del dueño que firmó a la casa en Mis casas, y de vuelta: con qué datos nace la casa y qué dueño se muestra en su ficha.

const TIPOS = [
  { tipo: "casa", palabras: /\b(casa|residencia|vivienda|townhouse)s?\b/i },
  { tipo: "apartamento", palabras: /\b(apartamento|apto|penthouse|condominio vertical)s?\b/i },
  { tipo: "lote", palabras: /\b(lote|terreno)s?\b/i },
  { tipo: "local", palabras: /\b(local|locales|bodega)\b/i },
  { tipo: "oficina", palabras: /\b(oficina)s?\b/i },
  { tipo: "finca", palabras: /\b(finca|quinta)s?\b/i },
] as const;

/** Lo primero que nombra el título: "casa con lote de 600 m²" es una casa. */
function tipoDeTitulo(titulo: string): string {
  const nombrados = TIPOS.map((t) => ({ tipo: t.tipo, donde: titulo.search(t.palabras) })).filter((t) => t.donde >= 0);
  return nombrados.sort((a, b) => a.donde - b.donde)[0]?.tipo ?? "casa";
}

export interface AnuncioDeDueno {
  url: string;
  titulo: string | null;
  zona: string | null;
  precio: number | string | null;
  moneda: string | null;
  habitaciones: number | null;
  m2_construccion: number | string | null;
}

/**
 * La ficha con que nace la casa: pausada, porque al firmar todavía faltan sus fotos y su texto. No lleva la descripción del anuncio
 * (la escribió el dueño: "trato directo, sin corredores") y un precio sin moneda queda vacío en vez de pasar por dólares.
 */
export function casaDesdeDueno(d: AnuncioDeDueno) {
  const titulo = (d.titulo?.trim() || "Casa de dueño directo").slice(0, 120).trimEnd();
  const moneda = d.moneda === "USD" || d.moneda === "CRC" ? d.moneda : null;
  const positivo = (v: number | string | null) => (Number(v) > 0 ? Number(v) : null);
  return {
    titulo,
    tipo: tipoDeTitulo(titulo),
    operacion: operacionDeAnuncio(d.url),
    precio: moneda ? positivo(d.precio) : null,
    moneda: moneda ?? "USD",
    ...lugarDeAnuncio(d.zona, d.titulo),
    habitaciones: d.habitaciones,
    m2_construccion: positivo(d.m2_construccion),
    estado: "inactiva",
  };
}

export interface DuenoDeCasa {
  id: string;
  nombre: string | null;
  telefono: string | null;
  notas: string | null;
  /** Su anuncio en Encuentra24. */
  url: string;
  /** Lo que escribió el dueño en su anuncio: para leerlo, no para publicarlo. */
  descripcion: string | null;
  /** "Dueño: Ana Mora · +506 8888 1234 · Prefiere llamadas". */
  texto: string;
  /** Su tarjeta en Dueños directos. */
  href: string;
}

/** El dueño que firmó esta casa, o null si no llegó por Dueños directos. */
export async function duenoDeCasa(supabase: SupabaseClient, corredorId: string, casaId: string): Promise<DuenoDeCasa | null> {
  const { data, error } = await supabase
    .from("leads_duenos")
    .select("id, estado_contacto, nombre_anunciante, telefono, notas, url, descripcion")
    .eq("corredor_id", corredorId)
    .eq("propiedad_id", casaId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const d = data?.[0];
  if (!d) return null;
  const partes = [d.nombre_anunciante?.trim(), d.telefono && telefonoBonito(d.telefono), d.notas?.replace(/\s+/g, " ").trim()].filter(Boolean);
  return {
    id: d.id,
    nombre: d.nombre_anunciante,
    telefono: d.telefono,
    notas: d.notas,
    url: d.url,
    descripcion: d.descripcion,
    texto: `Dueño: ${partes.join(" · ") || "sin nombre ni teléfono"}`,
    href: `/panel/duenos?etapa=${d.estado_contacto}#dueno-${d.id}`,
  };
}
