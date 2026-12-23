import { normalizarZona, sinTildes, zonaPorNombre } from "../agenda/zonas";
import { esActivo } from "../crm/cartera";
import { monedaDe, montoExacto, type Moneda } from "../crm/dinero";
import { buscaVacia, encaja } from "../crm/perfil";
import { quienesBuscan, type ClienteQueBusca } from "./duenos-llamar";

// "Lo que piden y no tienes": lo que buscan los clientes activos y ninguna casa activa cumple, para saber en qué zona conviene
// conseguir un dueño. Trae la lista de zonas de la agenda: solo para el servidor. Puro.

export interface ClientePide extends ClienteQueBusca {
  id: string;
  nombre: string | null;
}
export type CasaActiva = Parameters<typeof encaja>[1];
export interface DuenoConLugar {
  lugar: string | null;
  url: string;
  estado_contacto: string;
}

export interface Pedido {
  clave: string;
  /** Con el nombre de la lista de zonas; null si no dijeron dónde. */
  zona: string | null;
  /** "casa", "lote"…; null si les da igual o no lo dijeron. */
  tipo: string | null;
  operacion: "venta" | "alquiler" | null;
  clientes: { id: string; nombre: string | null }[];
  /** Cada moneda por su lado: del que menos tiene al que más. */
  presupuesto: Partial<Record<Moneda, { desde: number; hasta: number }>>;
  sinPresupuesto: number;
  /** Dueños que todavía no firman con una casa así. */
  duenos: number;
}

/** El tipo va en la dirección del anuncio: /costa-rica-es/bienes-raices-venta-de-propiedades-casas/… */
export function tipoDeAnuncio(url: string): string | null {
  const categoria = url.split("/")[4] ?? "";
  if (/apartamento/i.test(categoria)) return "apartamento";
  if (/lote|terreno/i.test(categoria)) return "lote";
  return /casa/i.test(categoria) ? "casa" : null;
}

const mismoTipo = (a: string | null, b: string | null) => !a || !b || sinTildes(a).includes(sinTildes(b)) || sinTildes(b).includes(sinTildes(a));

/** ¿La casa de ese dueño queda en esa zona? Quien dice Escazú abarca sus barrios. */
const quedaAhi = (d: Pick<DuenoConLugar, "lugar" | "url">, zona: string) => quienesBuscan({ lugar: d.lugar, url: d.url }, [{ etapa: "nuevo", busca: { zonas: [zona] } }]).length > 0;

/** Con qué nombres de zona se encuentra a un dueño: el de su casa, el de su cantón y los que piden los clientes y lo abarcan. */
export function zonasDe(d: Pick<DuenoConLugar, "lugar" | "url">, pedidas: readonly string[]): string[] {
  if (!d.lugar) return [];
  const canton = zonaPorNombre(zonaPorNombre(d.lugar)?.canton)?.nombre;
  return [...new Set([d.lugar, ...(canton ? [canton] : []), ...pedidas.filter((z) => quedaAhi(d, z))])];
}

/** Un cliente con dos zonas sale en las dos; `clientes` los cuenta una sola vez. */
export function loQuePiden({ clientes, casas, duenos }: { clientes: readonly ClientePide[]; casas: readonly CasaActiva[]; duenos: readonly DuenoConLugar[] }): { pedidos: Pedido[]; clientes: number } {
  const sinCasa = clientes.filter((c) => c.busca && esActivo(c.etapa) && !buscaVacia(c.busca) && !casas.some((casa) => encaja(c.busca!, casa)));
  const grupos = new Map<string, Pedido>();
  for (const c of sinCasa) {
    const b = c.busca!;
    const zonas = [...new Set((b.zonas ?? []).map(normalizarZona).filter(Boolean))];
    const tipo = b.tipo?.trim().toLowerCase() || null;
    const operacion = b.operacion ?? null;
    for (const zona of zonas.length ? zonas : [null]) {
      const clave = [zona ? sinTildes(zona) : "", tipo ? sinTildes(tipo) : "", operacion ?? ""].join("|");
      const p: Pedido = grupos.get(clave) ?? { clave, zona, tipo, operacion, clientes: [], presupuesto: {}, sinPresupuesto: 0, duenos: 0 };
      p.clientes.push({ id: c.id, nombre: c.nombre });
      if (b.presupuesto_max) {
        const moneda = monedaDe(b.moneda);
        const van = p.presupuesto[moneda];
        p.presupuesto[moneda] = { desde: Math.min(van?.desde ?? b.presupuesto_max, b.presupuesto_max), hasta: Math.max(van?.hasta ?? 0, b.presupuesto_max) };
      } else p.sinPresupuesto++;
      grupos.set(clave, p);
    }
  }
  const abiertos = duenos.filter((d) => ["nuevo", "contactado", "respondio", "visitada"].includes(d.estado_contacto));
  const pedidos = [...grupos.values()].map((p) => ({
    ...p,
    duenos: p.zona
      ? abiertos.filter(
          (d) => mismoTipo(p.tipo, tipoDeAnuncio(d.url)) && quienesBuscan({ lugar: d.lugar, url: d.url }, [{ etapa: "nuevo", busca: { zonas: [p.zona!], ...(p.operacion ? { operacion: p.operacion } : {}) } }]).length > 0,
        ).length
      : 0,
  }));
  return {
    pedidos: pedidos.sort((a, b) => b.clientes.length - a.clientes.length || b.duenos - a.duenos || Number(!a.zona) - Number(!b.zona) || a.clave.localeCompare(b.clave, "es")),
    clientes: sinCasa.length,
  };
}

/** "Casa en Escazú", "Escazú", "Casa, sin decir dónde". */
export function tituloPedido(p: Pick<Pedido, "zona" | "tipo">): string {
  const tipo = p.tipo ? p.tipo.charAt(0).toUpperCase() + p.tipo.slice(1) : null;
  if (tipo && p.zona) return `${tipo} en ${p.zona}`;
  return p.zona ?? (tipo ? `${tipo}, sin decir dónde` : "Sin decir dónde");
}

/** "Comprar · hasta $450.000", "Alquilar · de $900 a $1.500 al mes · 1 no dijo cuánto". Dólares y colones van aparte. */
export function detallePedido(p: Pick<Pedido, "operacion" | "presupuesto" | "sinPresupuesto" | "clientes">): string {
  const alMes = p.operacion === "alquiler" ? " al mes" : "";
  const montos = (["USD", "CRC"] as const).flatMap((m) => {
    const x = p.presupuesto[m];
    if (!x) return [];
    return [`${x.desde === x.hasta ? `hasta ${montoExacto(x.hasta, m)}` : `de ${montoExacto(x.desde, m)} a ${montoExacto(x.hasta, m)}`}${alMes}`];
  });
  const faltan = p.sinPresupuesto === p.clientes.length ? "no dijeron cuánto" : `${p.sinPresupuesto} no ${p.sinPresupuesto === 1 ? "dijo" : "dijeron"} cuánto`;
  return [
    p.operacion === "venta" ? "Comprar" : p.operacion === "alquiler" ? "Alquilar" : "Comprar o alquilar",
    ...montos,
    p.sinPresupuesto > 0 ? (p.clientes.length === 1 ? "no dijo cuánto" : faltan) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
