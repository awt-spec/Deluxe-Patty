"use server";

import { horaCorta } from "@/lib/agenda/formato";
import { montoExacto, monedaDe } from "@/lib/crm/dinero";
import { NOMBRE_ETAPA, resumenBusca, telefonoBonito, type Busca, type Etapa } from "@/lib/crm/perfil";
import { todas } from "@/lib/datos/todas";
import { lugarDe } from "@/lib/panel/atencion-reglas";
import type { Entrada } from "@/lib/panel/buscador";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { sesionConCorredor } from "@/lib/panel/sesion";

const ESTADO_CASA: Record<string, string> = { activa: "Activa", reservada: "Reservada", vendida: "Vendida", alquilada: "Alquilada", inactiva: "Pausada" };

type Cliente = { id: string; nombre: string | null; telefono: string; email: string | null; etapa: string; busca: Busca | null; es_corredor: boolean; ultima_actividad_at: string | null };
type Casa = { id: string; codigo: string; titulo: string; tipo: string | null; operacion: string | null; precio: number | null; moneda: string | null; zona: string | null; canton: string | null; estado: string; created_at: string };
type Visita = { id: string; inicio: string; contactos: { nombre: string | null; telefono: string } | null; propiedades: { titulo: string; codigo: string; zona: string | null } | null };
type Dueno = { id: string; titulo: string | null; zona: string | null; nombre_anunciante: string | null; telefono: string | null; precio: number | null; moneda: string | null; created_at: string };

/** Lo más reciente primero: a igual coincidencia, el buscador respeta este orden. */
const recientes = <T,>(filas: T[], cuando: (f: T) => string | null) => filas.sort((a, b) => (cuando(b) ?? "").localeCompare(cuando(a) ?? ""));

/**
 * Lo que se puede encontrar con el buscador del panel: clientes, casas, visitas que vienen y dueños del corredor de la
 * sesión (RLS y `corredor_id`). Van todos: uno que no saliera parecería borrado. Se pide una vez al abrirlo; la búsqueda corre
 * en el navegador.
 */
export async function indiceDelPanel(): Promise<{ ok: true; entradas: Entrada[] } | { ok: false }> {
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const desde12h = new Date(Date.now() - 12 * 3600_000).toISOString();
  let clientes: Cliente[], casas: Casa[], visitas: Visita[], duenos: Dueno[];
  try {
    [clientes, casas, visitas, duenos] = await Promise.all([
      todas<Cliente>("buscador_clientes", (desde, hasta) =>
        supabase
          .from("contactos")
          .select("id, nombre, telefono, email, etapa, busca, es_corredor, ultima_actividad_at")
          .eq("corredor_id", corredor.id)
          .order("id")
          .range(desde, hasta),
      ),
      todas<Casa>("buscador_casas", (desde, hasta) =>
        supabase
          .from("propiedades")
          .select("id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, estado, created_at")
          .eq("corredor_id", corredor.id)
          .order("id")
          .range(desde, hasta),
      ),
      todas<Visita>("buscador_visitas", (desde, hasta) =>
        supabase
          .from("citas")
          .select("id, inicio, contactos(nombre, telefono), propiedades(titulo, codigo, zona)")
          .eq("corredor_id", corredor.id)
          .in("estado", ["agendada", "confirmada"])
          .gte("inicio", desde12h)
          .order("inicio")
          .order("id")
          .range(desde, hasta),
      ),
      todas<Dueno>("buscador_duenos", (desde, hasta) =>
        supabase
          .from("leads_duenos")
          .select("id, titulo, zona, nombre_anunciante, telefono, precio, moneda, created_at")
          .eq("corredor_id", corredor.id)
          .neq("estado_contacto", "descartado")
          .order("id")
          .range(desde, hasta),
      ),
    ]);
  } catch (e) {
    console.error("buscador_panel", errorSeguro(e));
    return { ok: false };
  }

  const entradas: Entrada[] = [];
  for (const c of recientes(clientes, (x) => x.ultima_actividad_at)) {
    if (c.es_corredor) continue;
    const telefono = telefonoBonito(c.telefono);
    const busca = resumenBusca(c.busca ?? {});
    const nombre = c.nombre ?? telefono;
    entradas.push({
      tipo: "cliente",
      id: c.id,
      titulo: nombre,
      detalle: [NOMBRE_ETAPA[c.etapa as Etapa] ?? null, busca || telefono].filter(Boolean).join(" · "),
      href: `/panel/clientes/${c.id}`,
      texto: paraBuscar(`${nombre} ${c.telefono} ${telefono} ${c.email ?? ""} ${busca}`),
    });
  }
  for (const p of recientes(casas, (x) => x.created_at)) {
    const precio = p.precio ? montoExacto(Number(p.precio), monedaDe(p.moneda)) : null;
    const estado = ESTADO_CASA[p.estado] ?? null;
    entradas.push({
      tipo: "casa",
      id: p.id,
      titulo: p.titulo,
      detalle: [p.codigo, p.zona, precio, p.estado === "activa" ? null : estado].filter(Boolean).join(" · "),
      href: `/panel/propiedades/${p.id}`,
      texto: paraBuscar([p.titulo, p.codigo, p.zona, p.canton, p.tipo, p.operacion, precio, p.precio, estado].filter(Boolean).join(" ")),
    });
  }
  for (const v of visitas) {
    const { contactos: cliente, propiedades: casa } = v;
    const inicio = new Date(v.inicio);
    const dia = new Intl.DateTimeFormat("es-CR", { timeZone: zona, weekday: "short", day: "numeric", month: "short" }).format(inicio);
    const quien = cliente?.nombre ?? (cliente ? telefonoBonito(cliente.telefono) : "Visita");
    entradas.push({
      tipo: "visita",
      id: v.id,
      titulo: `${quien}, ${dia} ${horaCorta(inicio, zona)}`,
      detalle: lugarDe(casa) ?? "Sin casa",
      href: `/panel/agenda/visita/${v.id}`,
      texto: paraBuscar(`visita ${quien} ${dia} ${casa?.titulo ?? ""} ${casa?.codigo ?? ""} ${casa?.zona ?? ""}`),
    });
  }
  for (const d of recientes(duenos, (x) => x.created_at)) {
    const titulo = d.titulo ?? "Casa de un dueño";
    const precio = d.precio ? montoExacto(Number(d.precio), monedaDe(d.moneda)) : null;
    entradas.push({
      tipo: "dueno",
      id: d.id,
      titulo,
      detalle: [d.nombre_anunciante, d.zona, precio].filter(Boolean).join(" · "),
      href: `/panel/duenos#dueno-${d.id}`,
      texto: paraBuscar([titulo, d.nombre_anunciante, d.zona, d.telefono, precio, "dueno"].filter(Boolean).join(" ")),
    });
  }
  return { ok: true, entradas };
}
