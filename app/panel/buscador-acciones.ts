"use server";

import { horaCorta } from "@/lib/agenda/formato";
import { montoExacto, monedaDe } from "@/lib/crm/dinero";
import { NOMBRE_ETAPA, resumenBusca, telefonoBonito, type Busca, type Etapa } from "@/lib/crm/perfil";
import type { Entrada } from "@/lib/panel/buscador";
import { paraBuscar } from "@/lib/panel/formato-panel";
import { errorSeguro } from "@/lib/monitoreo/errores";
import { sesionConCorredor } from "@/lib/panel/sesion";

/** Tope por tipo: con más que esto se traen los de movimiento más reciente. */
const MAX_CLIENTES = 1500;
const MAX_OTROS = 400;

const ESTADO_CASA: Record<string, string> = { activa: "Activa", reservada: "Reservada", vendida: "Vendida", alquilada: "Alquilada", inactiva: "Pausada" };

/**
 * Lo que se puede encontrar con el buscador del panel: clientes, casas, visitas que vienen y dueños del corredor de la
 * sesión (RLS y `corredor_id`). Se pide una vez al abrirlo; la búsqueda corre en el navegador.
 */
export async function indiceDelPanel(): Promise<{ ok: true; entradas: Entrada[] } | { ok: false }> {
  const { supabase, corredor } = await sesionConCorredor();
  const zona = corredor.zona_horaria || "America/Costa_Rica";
  const ahora = new Date();
  const [clientes, casas, visitas, duenos] = await Promise.all([
    supabase
      .from("contactos")
      .select("id, nombre, telefono, email, etapa, busca, es_corredor")
      .eq("corredor_id", corredor.id)
      .order("ultima_actividad_at", { ascending: false, nullsFirst: false })
      .limit(MAX_CLIENTES),
    supabase
      .from("propiedades")
      .select("id, codigo, titulo, tipo, operacion, precio, moneda, zona, canton, estado")
      .eq("corredor_id", corredor.id)
      .order("created_at", { ascending: false })
      .limit(MAX_OTROS),
    supabase
      .from("citas")
      .select("id, inicio, contactos(nombre, telefono), propiedades(titulo, codigo, zona)")
      .eq("corredor_id", corredor.id)
      .in("estado", ["agendada", "confirmada"])
      .gte("inicio", new Date(ahora.getTime() - 12 * 3600_000).toISOString())
      .order("inicio")
      .limit(100),
    supabase
      .from("leads_duenos")
      .select("id, titulo, zona, nombre_anunciante, telefono, precio, moneda")
      .eq("corredor_id", corredor.id)
      .neq("estado_contacto", "descartado")
      .order("created_at", { ascending: false })
      .limit(MAX_OTROS),
  ]);
  const error = clientes.error ?? casas.error ?? visitas.error ?? duenos.error;
  if (error) {
    console.error("buscador_panel", errorSeguro(error));
    return { ok: false };
  }

  const entradas: Entrada[] = [];
  for (const c of clientes.data ?? []) {
    if (c.es_corredor) continue;
    const telefono = telefonoBonito(c.telefono as string);
    const busca = resumenBusca((c.busca ?? {}) as Busca);
    const nombre = (c.nombre as string | null) ?? telefono;
    entradas.push({
      tipo: "cliente",
      id: c.id as string,
      titulo: nombre,
      detalle: [NOMBRE_ETAPA[c.etapa as Etapa] ?? null, busca || telefono].filter(Boolean).join(" · "),
      href: `/panel/clientes/${c.id as string}`,
      texto: paraBuscar(`${nombre} ${c.telefono as string} ${telefono} ${(c.email as string | null) ?? ""} ${busca}`),
    });
  }
  for (const p of casas.data ?? []) {
    const precio = p.precio ? montoExacto(Number(p.precio), monedaDe(p.moneda)) : null;
    const estado = ESTADO_CASA[p.estado as string] ?? null;
    entradas.push({
      tipo: "casa",
      id: p.id as string,
      titulo: p.titulo as string,
      detalle: [p.codigo, p.zona, precio, p.estado === "activa" ? null : estado].filter(Boolean).join(" · "),
      href: `/panel/propiedades/${p.id as string}`,
      texto: paraBuscar([p.titulo, p.codigo, p.zona, p.canton, p.tipo, p.operacion, precio, p.precio, estado].filter(Boolean).join(" ")),
    });
  }
  type ConCliente = { nombre: string | null; telefono: string } | null;
  type ConCasa = { titulo: string; codigo: string; zona: string | null } | null;
  for (const v of visitas.data ?? []) {
    const cliente = v.contactos as unknown as ConCliente;
    const casa = v.propiedades as unknown as ConCasa;
    const inicio = new Date(v.inicio as string);
    const dia = new Intl.DateTimeFormat("es-CR", { timeZone: zona, weekday: "short", day: "numeric", month: "short" }).format(inicio);
    const quien = cliente?.nombre ?? (cliente ? telefonoBonito(cliente.telefono) : "Visita");
    entradas.push({
      tipo: "visita",
      id: v.id as string,
      titulo: `${quien}, ${dia} ${horaCorta(inicio, zona)}`,
      detalle: casa ? [casa.titulo, casa.zona].filter(Boolean).join(" · ") : "Sin casa",
      href: `/panel/agenda/visita/${v.id as string}`,
      texto: paraBuscar(`visita ${quien} ${dia} ${casa?.titulo ?? ""} ${casa?.codigo ?? ""} ${casa?.zona ?? ""}`),
    });
  }
  for (const d of duenos.data ?? []) {
    const titulo = (d.titulo as string | null) ?? "Casa de un dueño";
    const precio = d.precio ? montoExacto(Number(d.precio), monedaDe(d.moneda)) : null;
    entradas.push({
      tipo: "dueno",
      id: d.id as string,
      titulo,
      detalle: [d.nombre_anunciante, d.zona, precio].filter(Boolean).join(" · "),
      href: `/panel/duenos#dueno-${d.id as string}`,
      texto: paraBuscar([titulo, d.nombre_anunciante, d.zona, d.telefono, precio, "dueno"].filter(Boolean).join(" ")),
    });
  }
  return { ok: true, entradas };
}
