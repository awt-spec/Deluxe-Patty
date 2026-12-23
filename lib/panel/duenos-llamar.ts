import { sinTildes, zonaPorNombre, type Zona } from "../agenda/zonas";
import { esActivo } from "../crm/cartera";
import type { Busca } from "../crm/perfil";
import { resolverZona } from "../sitio/ubicacion";
import { diasQuieto, enlaceParaDueno, esEtapaDueno, haceCuanto, mensajeSegunEtapa, type AccionDueno } from "./duenos";

// "A quién llamar hoy" en Dueños directos: hasta cinco, en un orden fijo que da el código (nunca la IA) y con el motivo en palabras.
// Aparte de duenos.ts porque trae la lista de zonas de la agenda, que las tarjetas del navegador no necesitan. Puro.

export interface LugarDueno {
  /** Con el nombre que usa la agenda: "San Rafael de Escazú". */
  zona: string | null;
  provincia: string | null;
  canton: string | null;
  distrito: string | null;
}

/** Encuentra24 escribe "San José provincia, Escazú, San Rafael"; si trae otra cosa, se lee como un lugar suelto. */
export function lugarDeAnuncio(zona: string | null, titulo: string | null): LugarDueno {
  const partes = (zona ?? "").split(",").map((p) => p.trim());
  const provincia = partes[0]?.match(/^(.+?)\s+provincia$/i)?.[1] ?? null;
  const [canton, distrito] = provincia ? [partes[1] || null, partes[2] || null] : [null, null];
  return { zona: resolverZona({ provincia, canton, distrito, ubicacion: provincia ? null : zona, titulo }).zona, provincia, canton, distrito };
}

/** La categoría va en la dirección: /costa-rica-es/bienes-raices-alquiler-casas/… (el título también, y ahí puede decir cualquier cosa). */
export const operacionDeAnuncio = (url: string): "venta" | "alquiler" => (/alquiler/i.test(url.split("/")[4] ?? "") ? "alquiler" : "venta");

export interface DuenoParaLlamar {
  id: string;
  estado_contacto: string;
  estado_at: string;
  created_at: string;
  url: string;
  titulo: string | null;
  zona: string | null;
  nombre_anunciante: string | null;
  telefono: string | null;
  puntaje: number | null;
  propiedad_id: string | null;
}
/** Un cliente: su etapa y lo que busca (contactos.etapa, contactos.busca). */
export interface ClienteQueBusca {
  etapa: string;
  busca: Busca | null;
}
export interface DuenoALlamar<T extends DuenoParaLlamar = DuenoParaLlamar> {
  dueno: T;
  tipo: "respondio" | "visitada" | "captado" | "nuevo" | "contactado";
  motivo: string;
  accion: Exclude<AccionDueno, null>;
}

/** ¿La casa queda donde busca el cliente? Quien busca en Escazú busca también en Guachipelín; al revés no se supone. */
function quedaEn(casa: Zona | null, nombreCasa: string, buscada: string): boolean {
  const b = zonaPorNombre(buscada);
  if (!casa || !b) return !!nombreCasa && sinTildes(buscada) === sinTildes(nombreCasa);
  if (casa === b) return true;
  if (casa.canton !== b.canton || casa.provincia !== b.provincia) return false;
  return b.nivel === "canton" || (b.nivel === "distrito" && casa.nivel === "barrio" && casa.distritos.some((d) => b.distritos.includes(d)));
}

/** Los clientes abiertos que buscan donde queda la casa, en la misma operación, y con qué nombre pidieron ese lugar. `lugar`: el de `lugarDeAnuncio`. */
export function quienesBuscan<C extends ClienteQueBusca>(casa: { lugar: string | null; url: string }, clientes: readonly C[]): { cliente: C; donde: string }[] {
  const nombre = casa.lugar ?? "";
  const zona = zonaPorNombre(nombre);
  const operacion = operacionDeAnuncio(casa.url);
  return clientes.flatMap((cliente) => {
    const { etapa, busca } = cliente;
    if (!busca || !esActivo(etapa) || (busca.operacion && busca.operacion !== operacion)) return [];
    const z = busca.zonas?.find((x) => quedaEn(zona, nombre, x));
    return z ? [{ cliente, donde: zonaPorNombre(z)?.nombre ?? nombre }] : [];
  });
}

/** Cuántos la buscan y cómo se llama ese lugar para todos ellos. */
function demanda(d: DuenoParaLlamar, clientes: readonly ClienteQueBusca[]): { cuantos: number; donde: string } {
  const { zona: lugar } = lugarDeAnuncio(d.zona, d.titulo);
  const lugares = quienesBuscan({ lugar, url: d.url }, clientes).map((x) => x.donde);
  const comun = new Set(lugares).size === 1 ? lugares[0]! : (zonaPorNombre(lugar)?.canton ?? lugar ?? "");
  return { cuantos: lugares.length, donde: comun };
}

function seguridad(puntaje: number | null): string {
  if (puntaje === null || !Number.isFinite(puntaje)) return "Sin revisar";
  if (puntaje >= 80) return "Muy probable que sea el dueño";
  return puntaje >= 60 ? "Probable que sea el dueño" : "Puede que sea el dueño";
}

/**
 * La lista del día, en este orden: 1) contestaron, 2) ya les vio la casa hace 3 días o más, 3) firmaron y no están en Mis casas,
 * 4) nuevos, los que más convienen primero, 5) no contestan hace 5 días o más. Dentro de cada grupo, primero el que más espera.
 */
export function aQuienLlamar<T extends DuenoParaLlamar>(
  duenos: readonly T[],
  clientes: readonly ClienteQueBusca[],
  ahora: Date,
  o: { zona?: string; corredor?: { nombre: string; nombre_contacto: string | null }; tope?: number } = {},
): DuenoALlamar<T>[] {
  const ms = ahora.getTime();
  const dias = (iso: string) => diasQuieto(iso, ms, o.zona) ?? 0;
  const hace = (iso: string) => haceCuanto(iso, ms, o.zona);
  const quienes = (tipo: DuenoALlamar["tipo"], minimo = 0) =>
    duenos
      .filter((d) => d.estado_contacto === tipo && dias(d.estado_at) >= minimo)
      .sort((a, b) => Date.parse(a.estado_at) - Date.parse(b.estado_at) || a.id.localeCompare(b.id));

  const escribirle = (d: T): DuenoALlamar["accion"] => {
    const etapa = esEtapaDueno(d.estado_contacto) ? d.estado_contacto : "nuevo";
    const href = enlaceParaDueno(d.telefono, mensajeSegunEtapa(etapa, d, o.corredor ?? { nombre: "", nombre_contacto: null }));
    return href ? { tipo: "whatsapp", texto: "Escribirle por WhatsApp", href } : { tipo: "anuncio", texto: "Escribirle desde el anuncio", href: d.url };
  };
  const conMotivo = (tipo: DuenoALlamar["tipo"], lista: T[], motivo: (d: T) => string): DuenoALlamar<T>[] =>
    lista.map((d) => ({ dueno: d, tipo, motivo: motivo(d), accion: tipo === "captado" ? { tipo: "mis_casas", texto: "Pasarla a Mis casas" } : escribirle(d) }));

  const nuevos = quienes("nuevo")
    .map((d) => {
      const { cuantos, donde } = demanda(d, clientes);
      const reciente = dias(d.created_at) <= 2;
      const sinDatos = !d.telefono && !d.nombre_anunciante?.trim();
      const razones = [
        seguridad(d.puntaje),
        cuantos === 0 ? "" : cuantos === 1 ? `1 cliente tuyo busca en ${donde}` : `${cuantos} clientes tuyos buscan en ${donde}`,
        reciente ? `encontrado ${hace(d.created_at)}` : "",
        sinDatos ? "sin teléfono ni nombre: escríbele desde el anuncio" : "",
      ];
      return { d, motivo: razones.filter(Boolean).join(" · "), prioridad: (d.puntaje ?? 0) + (cuantos ? 15 : 0) + (reciente ? 10 : 0) - (sinDatos ? 15 : 0) };
    })
    .sort((a, b) => b.prioridad - a.prioridad || Date.parse(b.d.created_at) - Date.parse(a.d.created_at) || a.d.id.localeCompare(b.d.id));
  const motivoDe = new Map(nuevos.map((n) => [n.d.id, n.motivo]));

  return [
    ...conMotivo("respondio", quienes("respondio"), (d) => (dias(d.estado_at) === 0 ? "Contestó hoy: acuerden cuándo vas a ver la casa" : `Contestó ${hace(d.estado_at)} y no has ido a ver la casa`)),
    ...conMotivo("visitada", quienes("visitada", 3), (d) => `La visitaste ${hace(d.estado_at)}: proponle firmar`),
    ...conMotivo("captado", quienes("captado").filter((d) => !d.propiedad_id), () => "Firmó: pásala a Mis casas"),
    ...conMotivo("nuevo", nuevos.map((n) => n.d), (d) => motivoDe.get(d.id)!),
    ...conMotivo("contactado", quienes("contactado", 5), (d) => `Le escribiste ${hace(d.estado_at)}: escríbele otra vez`),
  ].slice(0, o.tope ?? 5);
}
