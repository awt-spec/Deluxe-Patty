import { fechaLocal } from "../agenda/tiempo";
import { montoClaro } from "../crm/contable";
import { hayMonto, monedaDe, sumar, type Moneda, type Montos } from "../crm/dinero";
import { comisiones, delMes, ultimosMeses } from "../crm/ganado";
import { NOMBRE_ETAPA, type Busca, type Etapa } from "../crm/perfil";
import type { EstadoEnergia } from "../ia/energia";

// Sección "Negocio" del contexto de Patty: cifras del negocio armadas por el código (sin IA), cortas, para que conteste
// «¿cómo va el mes?», «¿cuánto he ganado?» o «¿cuántos clientes negocian?» con números reales. Dólares y colones nunca
// se suman. Lo que está en cero no se escribe (salvo lo ganado, que siempre va) y la sección lo dice al final.
// Funciones puras: las filas las lee lib/panel/patty.ts filtradas por corredor_id.

export interface FilaClienteNegocio {
  etapa: string;
  /** Si compra o alquila, y por cuál casa: sin esto una renta se sumaba con las ventas. */
  busca?: Busca | null;
  propiedad_interes_id?: string | null;
  oferta_monto: number | string | null;
  oferta_moneda: string | null;
  cierre_at: string | null;
  /** Cuándo pasó a su etapa: la fecha de las ventas viejas, que no tienen `cierre_at`. */
  etapa_at?: string | null;
  cierre_comision: number | string | null;
  cierre_moneda: string | null;
}

/** Lo que hace falta saber de un cliente para contar su oferta. */
export type ClienteQueOfrece = Pick<FilaClienteNegocio, "etapa" | "busca" | "propiedad_interes_id" | "oferta_monto" | "oferta_moneda">;

export interface EntradaNegocio {
  clientes: FilaClienteNegocio[];
  /** Estado de cada casa del corredor (activa, reservada, inactiva, vendida, alquilada). */
  casas: { id?: string; estado: string; operacion?: string }[];
  /** Visitas agendadas o confirmadas en los próximos 7 días. */
  visitasProximas: number;
  /** Visitas que se hicieron en los últimos 7 días. */
  visitasHechas: number;
  /** Dueños directos encontrados en los últimos 7 días. */
  duenosNuevos: number;
  /** Mensajes que llegaron por WhatsApp este mes (null si no se sabe). */
  mensajesMes: number | null;
  energia: EstadoEnergia | null;
}

/** `sinComision`: cierres a los que falta anotársela. Una de 0 es que no cobró, no que falte. */
interface GanadoEnElMes {
  nombre: string;
  ganado: Montos;
  cierres: number;
  sinComision: number;
}

export interface ResumenNegocio {
  mes: GanadoEnElMes;
  mesPasado: GanadoEnElMes;
  embudo: { etapa: Etapa; n: number }[];
  /** Cuántas, y cuánto suman: cada casa una vez, sin las que ya se vendieron o alquilaron. Una renta es lo de un mes: va aparte. */
  ofertas: { n: number; cuentan: number; ventas: Montos; rentas: Montos };
  casas: { activas: number; reservadas: number; pausadas: number; vendidas: number; alquiladas: number };
  visitasProximas: number;
  visitasHechas: number;
  duenosNuevos: number;
  mensajesMes: number | null;
  energia: EstadoEnergia | null;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ETAPAS: Etapa[] = ["nuevo", "interesado", "visita", "negociando", "cerrado", "perdido"];
const nombreMes = (clave: string) => MESES[Number(clave.slice(5, 7)) - 1] ?? clave;

export function resumirNegocio(e: EntradaNegocio, ahora: Date, zona: string): ResumenNegocio {
  const [pasado, actual] = ultimosMeses(ahora, zona, 2);
  const cerrados = e.clientes.filter((c) => c.etapa === "cerrado");
  const delMesDe = (clave: string) => {
    const lista = delMes(cerrados, clave, zona, (c) => c.cierre_at ?? c.etapa_at);
    return { nombre: nombreMes(clave), ganado: comisiones(lista), cierres: lista.length, sinComision: lista.filter((c) => c.cierre_comision === null).length };
  };
  const cuenta = (estado: string) => e.casas.filter((c) => c.estado === estado).length;
  return {
    mes: delMesDe(actual),
    mesPasado: delMesDe(pasado),
    embudo: ETAPAS.map((etapa) => ({ etapa, n: e.clientes.filter((c) => c.etapa === etapa).length })),
    ofertas: ofertasEnPie(e),
    casas: { activas: cuenta("activa"), reservadas: cuenta("reservada"), pausadas: cuenta("inactiva"), vendidas: cuenta("vendida"), alquiladas: cuenta("alquilada") },
    visitasProximas: e.visitasProximas,
    visitasHechas: e.visitasHechas,
    duenosNuevos: e.duenosNuevos,
    mensajesMes: e.mensajesMes,
    energia: e.energia,
  };
}

/** Lo mismo que suma Negociando en Inicio y en Clientes, pero solo con lo que ofrecieron. También la usa el plan de la mañana. */
export function ofertasEnPie({ clientes, casas }: { clientes: ClienteQueOfrece[]; casas: EntradaNegocio["casas"] }): ResumenNegocio["ofertas"] {
  const deId = new Map(casas.map((c) => [c.id, c]));
  const ofrecen = clientes.filter((c) => c.etapa === "negociando" && Number(c.oferta_monto ?? 0) > 0);
  const porCasa = new Map<unknown, ClienteQueOfrece>();
  for (const c of ofrecen) {
    const casa = deId.get(c.propiedad_interes_id ?? "");
    if (casa?.estado === "vendida" || casa?.estado === "alquilada") continue;
    const otra = porCasa.get(c.propiedad_interes_id ?? c);
    if (!otra || Number(c.oferta_monto) > Number(otra.oferta_monto)) porCasa.set(c.propiedad_interes_id ?? c, c);
  }
  const cuentan = [...porCasa.values()];
  const suman = (renta: boolean) =>
    sumar(
      cuentan
        .filter((c) => ((c.busca?.operacion ?? deId.get(c.propiedad_interes_id ?? "")?.operacion) === "alquiler") === renta)
        .map((c) => ({ monto: Number(c.oferta_monto), moneda: monedaDe(c.oferta_moneda) })),
    );
  return { n: ofrecen.length, cuentan: cuentan.length, ventas: suman(false), rentas: suman(true) };
}

function lineaOfertas({ n, cuentan, ventas, rentas }: ResumenNegocio["ofertas"]): string | null {
  if (!n) return null;
  if (!cuentan) return `- Ofertas en negociación: ${n}, por casas que ya se vendieron o se alquilaron.`;
  const [deVentas, deRentas] = [montos(ventas), montos(rentas)];
  const suma = deRentas ? [deVentas && `${deVentas} en ventas`, `${deRentas} al mes en alquileres`].filter(Boolean).join(" y ") : `${deVentas} en total`;
  return `- Ofertas en negociación: ${n}, por ${suma}${cuentan < n ? " (cada casa una vez, sin las que ya se vendieron o se alquilaron)" : ""}.`;
}

/** "$12.500 y ₡850.000" (cada moneda por su lado, exacta) o null si no hay nada. */
function montos(m: Montos): string | null {
  if (!hayMonto(m)) return null;
  return (["USD", "CRC"] as Moneda[])
    .filter((k) => m[k] > 0)
    .map((k) => montoClaro(m[k], k))
    .join(" y ");
}

const veces = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function lineaGanado(etiqueta: string, { nombre, ganado, cierres, sinComision }: GanadoEnElMes): string {
  const que = `- ${etiqueta} (${nombre}):`;
  if (!cierres) return `${que} sin cierres.`;
  if (sinComision === cierres) return `${que} ${veces(cierres, "cierre", "cierres")}, sin la comisión anotada.`;
  return `${que} ${montos(ganado) ?? "$0"} en comisiones, ${veces(cierres, "cierre", "cierres")}${sinComision ? ` (${sinComision} sin la comisión anotada)` : ""}.`;
}

/** El texto de la sección, corto. */
export function seccionNegocio(r: ResumenNegocio): string {
  const embudo = r.embudo.filter((x) => x.n > 0).map((x) => `${NOMBRE_ETAPA[x.etapa]} ${x.n}`);
  const c = r.casas;
  const casas = [
    c.activas ? veces(c.activas, "activa", "activas") : null,
    c.reservadas ? veces(c.reservadas, "reservada", "reservadas") : null,
    c.pausadas ? veces(c.pausadas, "pausada", "pausadas") : null,
    c.vendidas ? veces(c.vendidas, "vendida", "vendidas") : null,
    c.alquiladas ? veces(c.alquiladas, "alquilada", "alquiladas") : null,
  ].filter(Boolean);
  const lineas = [
    "Negocio (cifras exactas del sistema; dólares y colones van por separado y nunca se suman):",
    lineaGanado("Ganado este mes", r.mes),
    lineaGanado("Ganado el mes pasado", r.mesPasado),
    embudo.length ? `- Clientes por etapa: ${embudo.join(", ")}.` : null,
    lineaOfertas(r.ofertas),
    r.visitasProximas || r.visitasHechas
      ? `- Visitas: ${[r.visitasProximas ? `${r.visitasProximas} en los próximos 7 días` : null, r.visitasHechas ? `${veces(r.visitasHechas, "hecha", "hechas")} en los últimos 7 días` : null].filter(Boolean).join(", ")}.`
      : null,
    casas.length ? `- Casas: ${casas.join(", ")}.` : null,
    r.duenosNuevos ? `- Dueños directos nuevos en los últimos 7 días: ${r.duenosNuevos}.` : null,
    r.mensajesMes ? `- Mensajes de WhatsApp que llegaron este mes: ${r.mensajesMes}.` : null,
    r.energia && r.energia.nivel !== "sin_tope" ? `- Energía de la asistente este mes: le queda ${r.energia.restante} %.` : null,
    "- Lo que no aparece en esta lista está en cero.",
  ];
  return lineas.filter(Boolean).join("\n");
}

/** Mes local de `ahora` como "2026-11-01" (como lo guarda uso_mensual.mes). */
export function inicioDeMes(ahora: Date, zona: string): string {
  const h = fechaLocal(ahora, zona);
  return `${h.anio}-${String(h.mes).padStart(2, "0")}-01`;
}
